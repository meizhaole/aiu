import { createPool, sendJson, getTrimmedString, isKeyAuthorized } from './_shared.js';

const pool = createPool();

export default async function handler(req, res) {
	if (req.method !== 'POST') {
		res.setHeader('Allow', 'POST');
		return sendJson(res, 405, { success: false, message: 'Method Not Allowed' });
	}

	if (!isKeyAuthorized(req, process.env.INTERVIEW_KEY)) {
		return sendJson(res, 401, { success: false, message: '口令不正确' });
	}

	if (!pool) {
		console.error('candidates handler error: DATABASE_URL is missing');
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

	const department = getTrimmedString(req.query.department);
	const keyword = getTrimmedString(req.query.keyword);
	const interviewerName = getTrimmedString(body.interviewerName);

	const params = [];
	const conditions = [];

	if (department) {
		params.push(department);
		conditions.push(
			`(r.first_choice_department = $${params.length} OR r.second_choice_department = $${params.length})`,
		);
	}

	if (keyword) {
		params.push(`%${keyword}%`);
		conditions.push(
			`(r.name ILIKE $${params.length} OR r.phone ILIKE $${params.length})`,
		);
	}

	const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
	params.push(interviewerName);
	const interviewerParamIndex = `$${params.length}`;

	try {
		const result = await pool.query(
			`
				SELECT
					r.id,
					r.name,
					r.college,
					r.grade_major_class,
					r.phone,
					r.first_choice_department,
					r.second_choice_department,
					r.is_open_to_adjustment,
					r.hobbies_or_specialties,
					r.reason_to_join,
					r.self_introduction,
					r.has_tech_experience,
					r.tech_experience_details,
					r.created_at,
					s.dimension_scores AS my_dimension_scores,
					s.total_score AS my_total_score,
					s.comment AS my_comment,
					s.updated_at AS my_updated_at
				FROM registrations r
				LEFT JOIN scores s
					ON s.registration_id = r.id
					AND s.interviewer_name = ${interviewerParamIndex}
				${whereClause}
				ORDER BY r.created_at ASC
			`,
			params,
		);

		const list = result.rows.map((row) => ({
			id: row.id,
			name: row.name,
			college: row.college,
			gradeMajorClass: row.grade_major_class,
			phone: row.phone,
			firstChoiceDepartment: row.first_choice_department,
			secondChoiceDepartment: row.second_choice_department,
			isOpenToAdjustment: row.is_open_to_adjustment,
			skills: row.hobbies_or_specialties,
			motivation: row.reason_to_join,
			selfIntro: row.self_introduction,
			hasTechExperience: row.has_tech_experience,
			techExperienceDetails: row.tech_experience_details,
			createdAt: row.created_at,
			myScore: row.my_total_score === null
				? null
				: {
					dimensionScores: row.my_dimension_scores,
					totalScore: row.my_total_score,
					comment: row.my_comment,
					updatedAt: row.my_updated_at,
				},
		}));

		return sendJson(res, 200, {
			success: true,
			data: {
				list,
			},
		});
	} catch (error) {
		console.error('candidates query error:', error);
		return sendJson(res, 500, { success: false, message: '服务器内部错误' });
	}
}
