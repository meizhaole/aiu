import { createPool, sendJson, getTrimmedString, isKeyAuthorized } from './_shared.js';

const pool = createPool();

const STATUSES = new Set(['kept', 'eliminated']);

export default async function handler(req, res) {
	if (req.method !== 'POST') {
		res.setHeader('Allow', 'POST');
		return sendJson(res, 405, { success: false, message: 'Method Not Allowed' });
	}

	if (!isKeyAuthorized(req, process.env.ADMIN_KEY)) {
		return sendJson(res, 401, { success: false, message: '管理口令不正确' });
	}

	if (!pool) {
		console.error('decision handler error: DATABASE_URL is missing');
		return sendJson(res, 500, {
			success: false,
			message: '数据库连接串未配置，请在 Vercel 环境变量中设置 DATABASE_URL',
		});
	}

	const registrationId = Number(req.body?.registrationId);
	const status = getTrimmedString(req.body?.status);
	const department = getTrimmedString(req.body?.department);

	if (!Number.isInteger(registrationId) || registrationId <= 0) {
		return sendJson(res, 400, { success: false, message: '参数 registrationId 无效' });
	}

	if (!STATUSES.has(status)) {
		return sendJson(res, 400, { success: false, message: '参数 status 仅支持 kept / eliminated' });
	}

	if (status === 'kept' && !department) {
		return sendJson(res, 400, { success: false, message: '留下时请选择最终部门' });
	}

	try {
		await pool.query(
			`
				INSERT INTO decisions (registration_id, status, department)
				VALUES ($1, $2, $3)
				ON CONFLICT (registration_id)
				DO UPDATE SET
					status = EXCLUDED.status,
					department = EXCLUDED.department,
					updated_at = now()
			`,
			[registrationId, status, status === 'kept' ? department : null],
		);

		return sendJson(res, 200, { success: true });
	} catch (error) {
		console.error('decision upsert error:', error);
		return sendJson(res, 500, { success: false, message: '服务器内部错误' });
	}
}
