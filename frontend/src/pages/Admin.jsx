import { useEffect, useMemo, useState } from 'react'
import '../admin.css'

const AUTH_STORAGE_KEY = 'admin_auth'

const DEPARTMENT_FILTERS = ['全部', '创智部', '运营部', '宣传部', '外联部']

const DIMENSIONS = [
  { key: 'expression', label: '表达沟通' },
  { key: 'skill', label: '专业技能' },
  { key: 'attitude', label: '态度意向' },
  { key: 'potential', label: '综合潜力' },
]

function readStoredKey() {
  try {
    const raw = sessionStorage.getItem(AUTH_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    return parsed && typeof parsed.key === 'string' ? parsed.key : ''
  } catch {
    return ''
  }
}

async function fetchSummary(apiKey) {
  const response = await fetch('/api/summary', {
    headers: { 'x-api-key': apiKey },
  })
  if (response.status === 401) {
    return { status: 401 }
  }
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.success) {
    return { status: response.status || 500, message: result?.message || `请求失败（${response.status}）` }
  }
  return { status: 200, list: Array.isArray(result.data?.list) ? result.data.list : [] }
}

function formatTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('zh-CN')
}

function ScoreCard({ score }) {
  const dimensions = score.dimensionScores || {}
  return (
    <div className="score-card">
      <div className="score-card-head">
        <span className="score-card-name">{score.interviewerName}</span>
        <strong className="score-card-total">{score.totalScore ?? '—'}</strong>
      </div>
      <div className="score-card-dims">
        {DIMENSIONS.map((dim) => (
          <span className="score-dim" key={dim.key}>
            <i>{dim.label}</i>
            <b>{dimensions[dim.key] ?? '—'}</b>
          </span>
        ))}
      </div>
      {score.comment ? <p className="score-card-comment">{score.comment}</p> : null}
      <span className="score-card-time">更新于 {formatTime(score.updatedAt)}</span>
    </div>
  )
}

export default function Admin() {
  const [apiKey, setApiKey] = useState('')
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [loggingIn, setLoggingIn] = useState(false)
  const [list, setList] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [filter, setFilter] = useState('全部')
  const [expandedId, setExpandedId] = useState(null)
  const [exporting, setExporting] = useState(false)
  const [exportingKept, setExportingKept] = useState(false)
  const [decisionBusyId, setDecisionBusyId] = useState(null)
  const [deptDrafts, setDeptDrafts] = useState({})

  useEffect(() => {
    const stored = readStoredKey()
    if (!stored) return
    let active = true
    fetchSummary(stored)
      .then((result) => {
        if (!active) return
        if (result.status === 401) {
          sessionStorage.removeItem(AUTH_STORAGE_KEY)
          return
        }
        if (result.status !== 200) {
          setLoadError(result.message)
          return
        }
        setApiKey(stored)
        setList(result.list)
      })
      .catch(() => {
        if (active) setLoadError('网络异常，无法连接服务器')
      })
    return () => {
      active = false
    }
  }, [])

  const handleLogin = async (event) => {
    event.preventDefault()
    const key = password.trim()
    if (!key) {
      setLoginError('请输入管理口令')
      return
    }
    setLoggingIn(true)
    setLoginError('')
    try {
      const result = await fetchSummary(key)
      if (result.status === 401) {
        setLoginError('管理口令不正确')
        return
      }
      if (result.status !== 200) {
        setLoginError(result.message)
        return
      }
      sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ key }))
      setApiKey(key)
      setList(result.list)
      setPassword('')
    } catch {
      setLoginError('网络异常，无法连接服务器')
    } finally {
      setLoggingIn(false)
    }
  }

  const handleLogout = () => {
    sessionStorage.removeItem(AUTH_STORAGE_KEY)
    setApiKey('')
    setList(null)
    setFilter('全部')
    setExpandedId(null)
    setLoadError('')
  }

  const downloadCsv = async (query, filename, setStatus) => {
    setStatus(true)
    setLoadError('')
    try {
      const response = await fetch(`/api/summary?export=csv&${query}`, {
        headers: { 'x-api-key': apiKey },
      })
      if (!response.ok) {
        setLoadError(response.status === 401 ? '登录状态已失效，请重新登录' : `导出失败（${response.status}）`)
        if (response.status === 401) handleLogout()
        return
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch {
      setLoadError('导出失败，请稍后重试')
    } finally {
      setStatus(false)
    }
  }

  const handleExport = () => downloadCsv('', 'interview-scores.csv', setExporting)

  const handleExportKept = () => {
    const query = filter === '全部' ? 'list=kept' : `list=kept&department=${encodeURIComponent(filter)}`
    downloadCsv(query, 'kept-members.csv', setExportingKept)
  }

  const deptOptions = DEPARTMENT_FILTERS.filter((dept) => dept !== '全部')

  const deptOf = (item) =>
    deptDrafts[item.registrationId] ??
    item.decisionDepartment ??
    item.firstChoiceDepartment ??
    deptOptions[0]

  const handleDeptChange = (item, department) => {
    setDeptDrafts((current) => ({ ...current, [item.registrationId]: department }))
    // 已通过的成员改选部门时立即更新决定
    if (item.decisionStatus === 'kept') {
      submitDecision(item, 'kept', department)
    }
  }

  async function submitDecision(item, status, department) {
    setDecisionBusyId(item.registrationId)
    setLoadError('')
    try {
      const response = await fetch('/api/decision', {
        method: 'POST',
        headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          registrationId: item.registrationId,
          status,
          department: status === 'kept' ? department || deptOf(item) : '',
        }),
      })
      if (response.status === 401) {
        setLoadError('登录状态已失效，请重新登录')
        handleLogout()
        return
      }
      const result = await response.json().catch(() => null)
      if (!response.ok || !result?.success) {
        throw new Error(result?.message || '操作失败，请稍后重试')
      }
      setList((current) =>
        current.map((row) =>
          row.registrationId === item.registrationId
            ? {
                ...row,
                decisionStatus: status,
                decisionDepartment: status === 'kept' ? department || deptOf(item) : null,
              }
            : row,
        ),
      )
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : '操作失败，请稍后重试')
    } finally {
      setDecisionBusyId(null)
    }
  }

  const rankMap = useMemo(() => {
    const map = new Map()
    ;(list || []).forEach((item, index) => map.set(item.registrationId, index + 1))
    return map
  }, [list])

  const filteredList = useMemo(() => {
    if (!list) return []
    if (filter === '全部') return list
    return list.filter((item) => item.firstChoiceDepartment === filter)
  }, [list, filter])

  const keptCount = useMemo(() => (list || []).filter((item) => item.decisionStatus === 'kept').length, [list])
  const eliminatedCount = useMemo(
    () => (list || []).filter((item) => item.decisionStatus === 'eliminated').length,
    [list],
  )

  // —— 步骤1：登录 ——
  if (!apiKey) {
    return (
      <main className="admin-login-wrap">
        <section className="admin-panel admin-login">
          <p className="eyebrow">Admin Access</p>
          <h1>管理端登录</h1>
          <p className="admin-login-copy">输入管理口令以进入面试评分汇总看板，口令仅主席团/管理员持有。</p>
          <form className="admin-login-form" onSubmit={handleLogin}>
            <input
              className="input"
              type="password"
              value={password}
              autoComplete="current-password"
              placeholder="请输入管理口令"
              onChange={(event) => setPassword(event.target.value)}
            />
            {loginError ? <div className="submit-error">{loginError}</div> : null}
            <div className="actions">
              <button type="submit" className="primary-btn" disabled={loggingIn}>
                {loggingIn ? '验证中...' : '进入看板'}
              </button>
            </div>
          </form>
        </section>
      </main>
    )
  }

  // —— 步骤2：汇总看板 ——
  return (
    <main className="admin">
      <header className="admin-topbar">
        <div className="admin-title">
          <span className="hud-dot" />
          <div className="admin-title-text">
            <h1>面试评分汇总</h1>
            <span className="admin-title-sub">RECRUITMENT · SCORE DECK</span>
          </div>
        </div>
        <div className="admin-actions">
          <button type="button" className="primary-btn admin-btn" onClick={handleExport} disabled={exporting}>
            {exporting ? '导出中...' : '导出评分 CSV'}
          </button>
          <button type="button" className="primary-btn admin-btn" onClick={handleExportKept} disabled={exportingKept}>
            {exportingKept ? '导出中...' : filter === '全部' ? '导出通过名单' : `导出${filter}通过名单`}
          </button>
          <button type="button" className="secondary-btn admin-btn" onClick={handleLogout}>
            退出
          </button>
        </div>
      </header>

      <div className="admin-toolbar">
        <div className="admin-filter" role="group" aria-label="部门筛选">
          {DEPARTMENT_FILTERS.map((dept) => (
            <button
              type="button"
              key={dept}
              className={`seg-btn ${filter === dept ? 'active' : ''}`}
              aria-pressed={filter === dept}
              onClick={() => setFilter(dept)}
            >
              {dept}
            </button>
          ))}
        </div>
        <span className="admin-counts">
          报名 <b>{list?.length ?? 0}</b> · 通过 <b className="is-kept">{keptCount}</b> · 淘汰{' '}
          <b className="is-elim">{eliminatedCount}</b>
        </span>
      </div>

      <section className="admin-panel admin-board">
        {loadError ? <div className="submit-error admin-error">{loadError}</div> : null}
        {list === null ? (
          <p className="admin-status">{loadError ? '数据加载失败' : '加载中…'}</p>
        ) : filteredList.length === 0 ? (
          <p className="admin-status">{list.length === 0 ? '暂无汇总数据' : '该部门暂无报名记录'}</p>
        ) : (
          <div className="rank-table">
            <div className="rank-head">
              <span>名次</span>
              <span>姓名</span>
              <span>平均分</span>
              <span>评分人数</span>
              <span>第一志愿</span>
              <span>第二志愿</span>
            </div>
            {filteredList.map((item) => {
              const avg = item.avgTotalScore
              const expanded = expandedId === item.registrationId
              const rankNo = rankMap.get(item.registrationId) ?? 0
              return (
                <div className={`rank-item ${expanded ? 'is-expanded' : ''}`} key={item.registrationId}>
                  <button
                    type="button"
                    className="rank-row"
                    aria-expanded={expanded}
                    onClick={() => setExpandedId(expanded ? null : item.registrationId)}
                  >
                    <span className={`rank-no ${rankNo === 1 ? 'top1' : rankNo === 2 ? 'top2' : rankNo === 3 ? 'top3' : ''}`}>
                      {rankNo || '—'}
                    </span>
                    <span className="rank-name">
                      <span className="rank-name-line">
                        {item.name}
                        {item.decisionStatus ? (
                          <span className={`rank-decision-badge ${item.decisionStatus}`}>
                            {item.decisionStatus === 'kept'
                              ? `通过 · ${item.decisionDepartment || '未分部门'}`
                              : '淘汰'}
                          </span>
                        ) : null}
                      </span>
                      <small className="rank-name-meta">
                        {item.college || '—'} · {item.gradeMajorClass || '—'}
                      </small>
                    </span>
                    <span className="rank-score">
                      <strong>{avg === null || avg === undefined ? '—' : Number(avg).toFixed(2)}</strong>
                      <span className="rank-bar">
                        <i style={{ width: `${avg ? Math.min((avg / 20) * 100, 100) : 0}%` }} />
                      </span>
                    </span>
                    <span className="rank-count">{item.scoreCount ?? 0}</span>
                    <span className="rank-dept rank-dept-first">{item.firstChoiceDepartment || '—'}</span>
                    <span className="rank-dept rank-dept-second">{item.secondChoiceDepartment || '—'}</span>
                  </button>
                  {expanded ? (
                    <div className="rank-detail">
                      <div className="decision-bar">
                        <div className="decision-btns">
                          <button
                            type="button"
                            className={`decision-btn keep ${item.decisionStatus === 'kept' ? 'active' : ''}`}
                            disabled={decisionBusyId === item.registrationId}
                            onClick={() => submitDecision(item, 'kept')}
                          >
                            通过
                          </button>
                          <button
                            type="button"
                            className={`decision-btn elim ${item.decisionStatus === 'eliminated' ? 'active' : ''}`}
                            disabled={decisionBusyId === item.registrationId}
                            onClick={() => submitDecision(item, 'eliminated')}
                          >
                            淘汰
                          </button>
                        </div>
                        <label className="decision-dept-label">
                          最终部门
                          <select
                            className="decision-dept"
                            value={deptOf(item)}
                            disabled={decisionBusyId === item.registrationId}
                            onChange={(event) => handleDeptChange(item, event.target.value)}
                          >
                            {deptOptions.map((dept) => (
                              <option key={dept} value={dept}>
                                {dept}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      {(!item.scores || item.scores.length === 0) ? (
                        <p className="admin-status">暂无面试官评分</p>
                      ) : (
                        <div className="score-cards">
                          {item.scores.map((score, index) => (
                            <ScoreCard score={score} key={`${item.registrationId}-${index}`} />
                          ))}
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        )}
      </section>
    </main>
  )
}
