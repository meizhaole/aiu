-- 录取决定表（淘汰 / 留下 + 最终部门）
-- 在 Neon 控制台 SQL Editor 中执行一次即可
CREATE TABLE IF NOT EXISTS decisions (
	registration_id INT PRIMARY KEY REFERENCES registrations(id) ON DELETE CASCADE,
	status VARCHAR(10) NOT NULL CHECK (status IN ('kept', 'eliminated')),
	department VARCHAR(50),
	updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
