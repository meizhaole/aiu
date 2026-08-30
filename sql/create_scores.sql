-- 面试打分表
-- 在 Neon 控制台 SQL Editor 中执行一次即可
CREATE TABLE IF NOT EXISTS scores (
	id SERIAL PRIMARY KEY,
	registration_id INT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
	interviewer_name VARCHAR(50) NOT NULL,
	dimension_scores JSONB NOT NULL,
	total_score INT NOT NULL,
	comment TEXT,
	created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
	updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
	UNIQUE (registration_id, interviewer_name)
);

CREATE INDEX IF NOT EXISTS idx_scores_registration_id ON scores (registration_id);
