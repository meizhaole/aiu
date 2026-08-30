import { createPool, sendJson, getTrimmedString, isKeyAuthorized } from './_shared.js';

const pool = createPool();

const DIMENSION_KEYS = ['expression', 'skill', 'attitude', 'potential'];

function isValidDimensionScore(value) {
	return Number.isInteger(value) && value >= 1 && value <= 5;
}

export default async function handler(req, res) {
	if (req.method !== 'POST') {
		res.setHeader('Allow', 'POST');
		return sendJson(res, 405, { success: false, message: 'Method Not Allowed' });
	}

	if (!isKeyAuthorized(req, process.env.INTERVIEW_KEY)) {
		return sendJson(res, 401, { success: false, message: '口令不正确' });
	}

	if (!pool) {
		console.error('score handler error: DATABASE_URL is missing');
		return sendJson(res, 500, {
			success: false,
			message: '数据库连接串未配置，请在 Vercel 环境变量中设置 DATABASE_URL',
		});
	}

	const contentType = req.headers['content-type'] || '';

	if (!contentType.includes('application/json') && typeof req.body !== 'object') {
		return sendJson(res, 400, { success: false, message: '请求体必须是 JSON 格式' });
	}

	let body = req.body;

	if (typeof body === 'string') {
		try {
			body = JSON.parse(body);
		} catch {
			return sendJson(res, 400, { success: false, message: 'JSON 解析失败' });
		}
	}

	if (!body || typeof body !== 'object') {
		return sendJson(res, 400, { success: false, message: '请求体无效' });
	}

	const registrationId = body.registrationId;

	if (!Number.isInteger(registrationId) || registrationId <= 0) {
		return sendJson(res, 400, { success: false, message: 'registrationId 必须为正整数' });
	}

	const interviewerName = getTrimmedString(body.interviewerName);

	if (interviewerName.length < 1 || interviewerName.length > 50) {
		return sendJson(res, 400, { success: false, message: 'interviewerName 必须为 1-50 个字符' });
	}

	const dimensionScoresInput = body.dimensionScores;

	if (!dimensionScoresInput || typeof dimensionScoresInput !== 'object') {
		return sendJson(res, 400, { success: false, message: 'dimensionScores 不能为空' });
	}

	const dimensionScores = {};

	for (const key of DIMENSION_KEYS) {
		const value = dimensionScoresInput[key];

		if (!isValidDimensionScore(value)) {
			return sendJson(res, 400, {
				success: false,
				message: `dimensionScores.${key} 必须为 1-5 的整数`,
			});
		}

		dimensionScores[key] = value;
	}

	const comment = getTrimmedString(body.comment);

	if (comment.length > 2000) {
		return sendJson(res, 400, { success: false, message: 'comment 最长为 2000 个字符' });
	}

	const totalScore = DIMENSION_KEYS.reduce((sum, key) => sum + dimensionScores[key], 0);

	try {
		const registrationResult = await pool.query(
			'SELECT id FROM registrations WHERE id = $1',
			[registrationId],
		);

		if (registrationResult.rows.length === 0) {
			return sendJson(res, 404, { success: false, message: '报名记录不存在' });
		}

		const result = await pool.query(
			`
				INSERT INTO scores (
					registration_id,
					interviewer_name,
					dimension_scores,
					total_score,
					comment
				) VALUES ($1, $2, $3::jsonb, $4, $5)
				ON CONFLICT (registration_id, interviewer_name)
				DO UPDATE SET
					dimension_scores = EXCLUDED.dimension_scores,
					total_score = EXCLUDED.total_score,
					comment = EXCLUDED.comment,
					updated_at = now()
				RETURNING id, updated_at
			`,
			[
				registrationId,
				interviewerName,
				JSON.stringify(dimensionScores),
				totalScore,
				comment || null,
			],
		);

		const [savedRow] = result.rows;

		return sendJson(res, 200, {
			success: true,
			message: '打分已提交',
			data: {
				id: savedRow.id,
				totalScore,
				updatedAt: savedRow.updated_at,
			},
		});
	} catch (error) {
		console.error('score upsert error:', error);
		return sendJson(res, 500, { success: false, message: '服务器内部错误' });
	}
}
