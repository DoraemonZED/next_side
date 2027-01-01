-- One-time bridge for databases already upgraded before schema versioning.
-- Fail on older/incomplete databases instead of marking them current.
SELECT id, username, password, created_at FROM users LIMIT 0;
SELECT user_id, code_hash, expires_at, attempts, sent_at FROM login_challenges LIMIT 0;
SELECT category_id, post_id, views, likes, updated_at, shares FROM post_metrics LIMIT 0;
SELECT category_id, post_id, title, published_at, updated_at, author, summary, tags, metric_category_id FROM post_index LIMIT 0;
SELECT id, revision, name, englishName, title, email, phone, location, experience, availability, summary, showName, showEmail, showPhone, showLocation FROM resume_profile LIMIT 0;
SELECT category, position, title, subtitle, period, description, details, tags, result FROM resume_entries LIMIT 0;
