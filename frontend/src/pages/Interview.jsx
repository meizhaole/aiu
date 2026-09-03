import { useCallback, useEffect, useMemo, useState } from 'react'
import '../interview.css'

const AUTH_STORAGE_KEY = 'interview_auth'

const DEPARTMENT_FILTERS = ['全部', '创智部', '运营部', '宣传部', '外联部']

const DIMENSIONS = [
	{ key: 'expression', label: '表达沟通' },
	{ key: 'skill', label: '专业技能' },
	{ key: 'attitude', label: '态度意向' },
	{ key: 'potential', label: '综合潜力' },
]

const BLANK_SCORES = { expression: 0, skill: 0, attitude: 0, potential: 0 }

function readStoredAuth() {
	try {
		const raw = sessionStorage.getItem(AUTH_STORAGE_KEY)
		if (!raw) {
			return null
		}
		const parsed = JSON.parse(raw)
		if (parsed && parsed.key && parsed.name) {
			return parsed
		}
		sessionStorage.removeItem(AUTH_STORAGE_KEY)
	} catch (error) {
		console.warn('读取面试官登录状态失败', error)
	}
	return null
}

function authHeaders(auth) {
	return {
		'x-api-key': auth.key,
		'Content-Type': 'application/json',
	}
}

function InfoItem({ label, value, spanAll }) {
	return (
		<div className={`itv-info-item ${spanAll ? 'span-all' : ''}`}>
			<span>{label}</span>
			<p>{value}</p>
		</div>
	)
}

export default function Interview() {
	const [auth, setAuth] = useState(null)
	const [step, setStep] = useState('login')
	const [loginKey, setLoginKey] = useState('')
	const [loginName, setLoginName] = useState('')
	const [loginError, setLoginError] = useState('')
	const [loggingIn, setLoggingIn] = useState(false)

	const [candidates, setCandidates] = useState([])
	const [listLoading, setListLoading] = useState(false)
	const [listError, setListError] = useState('')
	const [deptFilter, setDeptFilter] = useState('全部')
	const [keyword, setKeyword] = useState('')

	const [selected, setSelected] = useState(null)
	const [scores, setScores] = useState(BLANK_SCORES)
	const [comment, setComment] = useState('')
	const [submitting, setSubmitting] = useState(false)
	const [submitError, setSubmitError] = useState('')
	const [toast, setToast] = useState('')

	const resetSession = useCallback((message) => {
		sessionStorage.removeItem(AUTH_STORAGE_KEY)
		setAuth(null)
		setStep('login')
		setSelected(null)
		setLoginError(message)
	}, [])

	const loadList = useCallback(
		async (currentAuth) => {
			setListLoading(true)
			setListError('')
			try {
				const response = await fetch('/api/candidates', {
				method: 'POST',
				headers: authHeaders(currentAuth),
				body: JSON.stringify({ interviewerName: currentAuth.name }),
			})
				if (response.status === 401) {
					resetSession('登录信息已失效，请重新登录')
					return
				}
				const result = await response.json().catch(() => null)
				if (!response.ok || !result?.success) {
					throw new Error(result?.message || '加载候选人列表失败，请稍后重试')
				}
				setCandidates(result.data?.list ?? [])
			} catch (error) {
				console.warn('加载候选人列表失败', error)
				setListError('网络异常或服务不可用，请稍后重试')
			} finally {
				setListLoading(false)
			}
		},
		[resetSession],
	)

	// 已有登录状态时直接进入列表
	useEffect(() => {
		const stored = readStoredAuth()
		if (stored) {
			setAuth(stored)
			setStep('list')
			loadList(stored)
		}
	}, [loadList])

	// toast 自动消失
	useEffect(() => {
		if (!toast) {
			return undefined
		}
		const timer = window.setTimeout(() => setToast(''), 2400)
		return () => window.clearTimeout(timer)
	}, [toast])

	const handleLogin = async (event) => {
		event.preventDefault()
		const key = loginKey.trim()
		const name = loginName.trim()
		if (!key || !name) {
			setLoginError('请输入口令和面试官姓名')
			return
		}
		setLoggingIn(true)
		setLoginError('')
		const nextAuth = { key, name }
		try {
			const response = await fetch('/api/candidates', {
				method: 'POST',
				headers: authHeaders(nextAuth),
				body: JSON.stringify({ interviewerName: nextAuth.name }),
			})
			if (response.status === 401) {
				setLoginError('口令不正确')
				return
			}
			const result = await response.json().catch(() => null)
			if (!response.ok || !result?.success) {
				throw new Error(result?.message || '登录失败，请稍后重试')
			}
			sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(nextAuth))
			setAuth(nextAuth)
			setCandidates(result.data?.list ?? [])
			setStep('list')
		} catch (error) {
			console.warn('面试官登录失败', error)
			setLoginError('网络异常或服务不可用，请稍后重试')
		} finally {
			setLoggingIn(false)
		}
	}

	const handleExit = () => {
		sessionStorage.removeItem(AUTH_STORAGE_KEY)
		setAuth(null)
		setStep('login')
		setLoginKey('')
		setLoginName('')
		setLoginError('')
		setSelected(null)
		setKeyword('')
		setDeptFilter('全部')
	}

	const filteredCandidates = useMemo(() => {
		const kw = keyword.trim().toLowerCase()
		return candidates.filter((item) => {
			const matchDept = deptFilter === '全部' || item.firstChoiceDepartment === deptFilter
			const matchKeyword =
				!kw || item.name?.toLowerCase().includes(kw) || item.phone?.toLowerCase().includes(kw)
			return matchDept && matchKeyword
		})
	}, [candidates, deptFilter, keyword])

	const openCandidate = (candidate) => {
		setSelected(candidate)
		const previous = candidate.myScore?.dimensionScores
		const nextScores = {}
		DIMENSIONS.forEach((dim) => {
			nextScores[dim.key] = previous?.[dim.key] || 0
		})
		setScores(nextScores)
		setComment(candidate.myScore?.comment ?? '')
		setSubmitError('')
		setStep('score')
	}

	const totalScore = DIMENSIONS.reduce((sum, dim) => sum + (scores[dim.key] || 0), 0)
	const allScored = DIMENSIONS.every((dim) => scores[dim.key] > 0)
	const isUpdate = Boolean(selected?.myScore)

	const handleSubmitScore = async () => {
		if (!allScored) {
			setSubmitError('请完成全部四个维度的打分')
			return
		}
		setSubmitting(true)
		setSubmitError('')
		try {
			const response = await fetch('/api/score', {
				method: 'POST',
				headers: authHeaders(auth),
				body: JSON.stringify({
					registrationId: selected.id,
					interviewerName: auth.name,
					dimensionScores: scores,
					comment: comment.trim(),
				}),
			})
			if (response.status === 401) {
				resetSession('登录信息已失效，请重新登录')
				return
			}
			const result = await response.json().catch(() => null)
			if (!response.ok || !result?.success) {
				throw new Error(result?.message || '提交失败，请稍后重试')
			}
			setToast(isUpdate ? '打分已更新' : '打分已提交')
			setSelected(null)
			setStep('list')
			loadList(auth)
		} catch (error) {
			console.warn('提交打分失败', error)
			setSubmitError(error instanceof Error ? error.message : '网络异常或服务不可用，请稍后重试')
		} finally {
			setSubmitting(false)
		}
	}

	// —— 步骤1：登录 ——
	if (step === 'login') {
		return (
			<div className="page">
				<section className="form-card itv-login-card">
					<form className="form" onSubmit={handleLogin} noValidate>
						<div className="section-title">
							<h2>面试官登录</h2>
							<p>请输入招新工作组下发的口令，进入面试打分系统。</p>
						</div>
						<label className="field" htmlFor="itv-key">
							<div className="field-label">
								<span className="label-text">口令</span>
								<span className="label-tags">
									<span className="badge badge-required">必填</span>
								</span>
							</div>
							<input
								id="itv-key"
								className="input"
								type="password"
								autoComplete="off"
								value={loginKey}
								onChange={(event) => setLoginKey(event.target.value)}
								placeholder="请输入口令"
							/>
						</label>
						<label className="field" htmlFor="itv-name">
							<div className="field-label">
								<span className="label-text">面试官姓名</span>
								<span className="label-tags">
									<span className="badge badge-required">必填</span>
								</span>
							</div>
							<input
								id="itv-name"
								className="input"
								type="text"
								autoComplete="off"
								value={loginName}
								onChange={(event) => setLoginName(event.target.value)}
								placeholder="请输入姓名"
							/>
						</label>
						{loginError ? <div className="submit-error">{loginError}</div> : null}
						<div className="actions">
							<button type="submit" className="primary-btn" disabled={loggingIn}>
								{loggingIn ? '验证中...' : '进入系统'}
							</button>
						</div>
					</form>
				</section>
			</div>
		)
	}

	// —— 步骤2：候选人列表 ——
	if (step === 'list') {
		return (
			<div className="page">
				<div className="itv">
					<div className="itv-session">
						<span className="itv-session-name">
							面试官：<b>{auth.name}</b>
						</span>
						<button type="button" className="itv-mini-btn" onClick={handleExit}>
							退出登录
						</button>
					</div>

					<div className="itv-toolbar">
						<div className="itv-filters">
							{DEPARTMENT_FILTERS.map((dept) => (
								<button
									key={dept}
									type="button"
									className={`itv-filter-btn ${deptFilter === dept ? 'active' : ''}`}
									onClick={() => setDeptFilter(dept)}
								>
									{dept}
								</button>
							))}
						</div>
						<input
							className="input itv-search"
							type="text"
							autoComplete="off"
							value={keyword}
							onChange={(event) => setKeyword(event.target.value)}
							placeholder="搜索姓名 / 手机号"
						/>
					</div>

					{listError ? <div className="submit-error">{listError}</div> : null}

					{listLoading ? (
						<div className="itv-status">加载中…</div>
					) : (
						<div className="itv-list">
							{filteredCandidates.map((candidate) => (
								<button
									key={candidate.id}
									type="button"
									className="itv-card"
									onClick={() => openCandidate(candidate)}
								>
									<div className="itv-card-head">
										<span className="itv-card-name">{candidate.name}</span>
										{candidate.myScore ? (
											<span className="itv-score-badge scored">
												{candidate.myScore.totalScore}/20
											</span>
										) : (
											<span className="itv-score-badge unscored">未评分</span>
										)}
									</div>
									<span className="itv-card-grade">{candidate.gradeMajorClass}</span>
									<div className="itv-card-chips">
										<span className="itv-dept-chip">{candidate.firstChoiceDepartment}</span>
										{candidate.secondChoiceDepartment ? (
											<span className="itv-dept-chip second">{candidate.secondChoiceDepartment}</span>
										) : null}
									</div>
								</button>
							))}
						</div>
					)}

					{!listLoading && !listError ? (
						candidates.length === 0 ? (
							<div className="itv-status">暂无候选人数据</div>
						) : filteredCandidates.length === 0 ? (
							<div className="itv-status">没有符合筛选条件的候选人</div>
						) : null
					) : null}
				</div>
				{toast ? <div className="itv-toast">{toast}</div> : null}
			</div>
		)
	}

	// —— 步骤3：打分 ——
	return (
		<div className="page">
			<div className="itv itv-score-layout">
				<section className="form-card">
					<button type="button" className="back-link" onClick={() => setStep('list')}>
						← 返回列表
					</button>
					<div className="section-title">
						<h2>报名信息</h2>
						<p>信息只读展示，供面试参考。</p>
					</div>
					<div className="itv-info-grid">
						<InfoItem label="姓名" value={selected.name} />
						<InfoItem label="学院" value={selected.college} />
						<InfoItem label="年级 / 专业 / 班级" value={selected.gradeMajorClass} />
						<InfoItem label="手机" value={selected.phone} />
						<InfoItem label="第一志愿" value={selected.firstChoiceDepartment} />
						<InfoItem label="第二志愿" value={selected.secondChoiceDepartment || '未填写'} />
						<InfoItem label="是否服从调剂" value={selected.isOpenToAdjustment ? '服从' : '不服从'} />
						<InfoItem label="技能特长" value={selected.skills || '未填写'} />
						<InfoItem label="加入原因" value={selected.motivation || '未填写'} spanAll />
						<InfoItem label="自我介绍" value={selected.selfIntro || '未填写'} spanAll />
						<InfoItem
							label="科创经历"
							value={
								selected.hasTechExperience ? selected.techExperienceDetails || '有（未填写详情）' : '无'
							}
							spanAll
						/>
					</div>
				</section>

				<section className="form-card">
					<div className="itv-score-title">
						<h2>{selected.name} · 面试打分</h2>
						{isUpdate ? <span className="badge badge-optional">已评分，可更新</span> : null}
					</div>

					{DIMENSIONS.map((dim) => (
						<div className="itv-dim" key={dim.key}>
							<span className="itv-dim-label">{dim.label}</span>
							<div className="itv-dim-blocks" role="group" aria-label={dim.label}>
								{[1, 2, 3, 4, 5].map((value) => (
									<button
										key={value}
										type="button"
										className={`itv-score-block ${scores[dim.key] === value ? 'active' : ''}`}
										aria-pressed={scores[dim.key] === value}
										onClick={() => setScores((current) => ({ ...current, [dim.key]: value }))}
									>
										{value}
									</button>
								))}
							</div>
						</div>
					))}

					<div className="itv-total-bar">
						<span>合计总分（每维度 1-5 分）</span>
						<strong>{totalScore}/20</strong>
					</div>

					<label className="field itv-comment-field" htmlFor="itv-comment">
						<div className="field-label">
							<span className="label-text">评语 / 备注</span>
							<span className="label-tags">
								<span className="badge badge-optional">选填</span>
							</span>
						</div>
						<div className="textarea-wrap">
							<textarea
								id="itv-comment"
								className="textarea"
								value={comment}
								onChange={(event) => setComment(event.target.value)}
								placeholder="记录面试现场情况"
								rows={4}
								maxLength={2000}
							/>
							<span className={`char-count ${comment.length >= 2000 ? 'is-full' : ''}`}>
								{comment.length} / 2000
							</span>
						</div>
					</label>

					{submitError ? <div className="submit-error">{submitError}</div> : null}

					<div className="actions itv-score-actions">
						<button type="button" className="secondary-btn" onClick={() => setStep('list')} disabled={submitting}>
							返回列表
						</button>
						<button type="button" className="primary-btn" onClick={handleSubmitScore} disabled={submitting}>
							{submitting ? '提交中...' : isUpdate ? '更新打分' : '提交打分'}
						</button>
					</div>
				</section>
			</div>
			{toast ? <div className="itv-toast">{toast}</div> : null}
		</div>
	)
}
