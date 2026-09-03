import { createPool, sendJson, getTrimmedString, isKeyAuthorized } from './_shared.js';

const pool = createPool();

const DIMENSION_LABELS = [
	['expression', '表达'],
	['skill', '技能'],
	['attitude', '态度'],
	['potential', '潜力'],
];

function escapeCsvField(value) {
	const text = value === null || value === undefined ? '' : String(value);

	if (/[",\r\n]/.test(text)) {
		return `"${text.replace(/"/g, '""')}"`;
	}

	return text;
}

function formatScoreDetail(score) {
	const { dimensionScores } = score;
	const dimensions = DIMENSION_LABELS
		.map(([key, label]) => `${label}${dimensionScores[key]}`)
		.join('/');

	let detail = `${score.interviewerName}:${score.totalScore}(${dimensions})`;

	if (score.comment) {
		detail += ` 评语：${score.comment}`;
	}

	return detail;
}

function buildSummaryRows(registrationRows) {
	const grouped = new Map();

	for (const row of registrationRows) {
		let entry = grouped.get(row.id);

		if (!entry) {
			entry = {
				registrationId: row.id,
				name: row.name,
				college: row.college,
				gradeMajorClass: row.grade_major_class,
				firstChoiceDepartment: row.first_choice_department,
				secondChoiceDepartment: row.second_choice_department,
				decisionStatus: row.decision_status,
				decisionDepartment: row.decision_department,
				scores: [],
			};
			grouped.set(row.id, entry);
		}

		if (row.interviewer_name !== null) {
			entry.scores.push({
				interviewerName: row.interviewer_name,
				totalScore: row.total_score,
				dimensionScores: row.dimension_scores,
				comment: row.comment,
				updatedAt: row.updated_at,
			});
		}
	}

	return Array.from(grouped.values()).map((entry) => {
		const scoreCount = entry.scores.length;
		const totalSum = entry.scores.reduce((sum, score) => sum + score.totalScore, 0);
		const avgTotalScore = scoreCount > 0
			? Math.round((totalSum / scoreCount) * 100) / 100
			: null;

		return {
			...entry,
			avgTotalScore,
			scoreCount,
		};
	});
}

function sortSummaryRows(rows) {
	rows.sort((a, b) => {
		if (a.avgTotalScore === null && b.avgTotalScore === null) {
			return b.scoreCount - a.scoreCount;
		}

		if (a.avgTotalScore === null) {
			return 1;
		}

		if (b.avgTotalScore === null) {
			return -1;
		}

		if (a.avgTotalScore !== b.avgTotalScore) {
			return b.avgTotalScore - a.avgTotalScore;
		}

		return b.scoreCount - a.scoreCount;
	});
}

function buildCsv(rows) {
	const header = [
		'姓名',
		'学院',
		'年级专业班级',
		'第一志愿',
		'第二志愿',
		'平均分',
		'评分人数',
		'各面试官评分明细',
	];

	const lines = [header.map(escapeCsvField).join(',')];

	for (const row of rows) {
		const detail = row.scores.map(formatScoreDetail).join('；');

		lines.push([
			row.name,
			row.college,
			row.gradeMajorClass,
			row.firstChoiceDepartment,
			row.secondChoiceDepartment,
			row.avgTotalScore === null ? '' : String(row.avgTotalScore),
			String(row.scoreCount),
			detail,
		].map(escapeCsvField).join(','));
	}

	return lines.join('\r\n');
}

function buildKeptCsv(rows) {
	const header = [
		'姓名',
		'学院',
		'年级专业班级',
		'第一志愿',
		'第二志愿',
		'最终部门',
		'平均分',
		'评分人数',
	];

	const lines = [header.map(escapeCsvField).join(',')];

	for (const row of rows) {
		lines.push([
			row.name,
			row.college,
			row.gradeMajorClass,
			row.firstChoiceDepartment,
			row.secondChoiceDepartment,
			row.decisionDepartment,
			row.avgTotalScore === null ? '' : String(row.avgTotalScore),
			String(row.scoreCount),
		].map(escapeCsvField).join(','));
	}

	return lines.join('\r\n');
}

export default async function handler(req, res) {
	if (req.method !== 'GET') {
		res.setHeader('Allow', 'GET');
		return sendJson(res, 405, { success: false, message: 'Method Not Allowed' });
	}

	if (!isKeyAuthorized(req, process.env.ADMIN_KEY)) {
		return sendJson(res, 401, { success: false, message: '管理口令不正确' });
	}

	if (!pool) {
		console.error('summary handler error: DATABASE_URL is missing');
		return sendJson(res, 500, {
			success: false,
			message: '数据库连接串未配置，请在 Vercel 环境变量中设置 DATABASE_URL',
		});
	}

	const department = getTrimmedString(req.query.department);
	const isCsvExport = getTrimmedString(req.query.export) === 'csv';
	const isKeptList = getTrimmedString(req.query.list) === 'kept';

	const params = [];
	const conditions = [];

	if (isKeptList) {
		conditions.push(`d.status = 'kept'`);
	}

	if (department) {
		params.push(department);
		conditions.push(
			isKeptList
				? `d.department = $${params.length}`
				: `r.first_choice_department = $${params.length}`,
		);
	}

	const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

	try {
		const result = await pool.query(
			`
				SELECT
					r.id,
					r.name,
					r.college,
					r.grade_major_class,
					r.first_choice_department,
					r.second_choice_department,
					s.interviewer_name,
					s.total_score,
					s.dimension_scores,
					s.comment,
					s.updated_at,
					d.status AS decision_status,
					d.department AS decision_department
				FROM registrations r
				LEFT JOIN scores s ON s.registration_id = r.id
				LEFT JOIN decisions d ON d.registration_id = r.id
				${whereClause}
				ORDER BY r.id ASC, s.updated_at ASC
			`,
			params,
		);

		const rows = buildSummaryRows(result.rows);
		sortSummaryRows(rows);

		if (isCsvExport) {
			const csv = isKeptList ? buildKeptCsv(rows) : buildCsv(rows);
			res.setHeader('Content-Type', 'text/csv; charset=utf-8');
			res.setHeader(
				'Content-Disposition',
				`attachment; filename="${isKeptList ? 'kept-members' : 'interview-scores'}.csv"`,
			);
			return res.status(200).send('\uFEFF' + csv);
		}

		return sendJson(res, 200, {
			success: true,
			data: {
				list: rows,
			},
		});
	} catch (error) {
		console.error('summary query error:', error);
		return sendJson(res, 500, { success: false, message: '服务器内部错误' });
	}
}
