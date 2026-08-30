import { Pool } from '@neondatabase/serverless';

export function createPool() {
	const databaseUrl = process.env.DATABASE_URL?.trim();

	return databaseUrl
		? new Pool({
				connectionString: databaseUrl,
			})
		: null;
}

export function sendJson(res, statusCode, payload) {
	res.status(statusCode).json(payload);
}

export function getTrimmedString(value) {
	if (typeof value !== 'string') {
		return '';
	}

	return value.trim();
}

export function isKeyAuthorized(req, expectedKey) {
	if (typeof expectedKey !== 'string' || expectedKey.length === 0) {
		return false;
	}

	return req.headers['x-api-key'] === expectedKey;
}
