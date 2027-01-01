-- Fresh database. Keep this full schema in sync with versioned upgrades.
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE login_challenges (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER NOT NULL
);
CREATE TABLE post_metrics (
  category_id TEXT NOT NULL,
  post_id TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  shares INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (category_id, post_id)
);
CREATE TABLE post_index (
  category_id TEXT NOT NULL,
  post_id TEXT NOT NULL,
  title TEXT NOT NULL,
  published_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  author TEXT NOT NULL,
  summary TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '',
  metric_category_id TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (category_id, post_id)
);
CREATE INDEX idx_post_index_published_at ON post_index (published_at DESC);
CREATE INDEX idx_post_index_category_published_at ON post_index (category_id, published_at DESC);
CREATE TABLE resume_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  name TEXT NOT NULL DEFAULT '',
  englishName TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  experience TEXT NOT NULL DEFAULT '',
  availability TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  showName INTEGER NOT NULL DEFAULT 0 CHECK (showName IN (0,1)),
  showEmail INTEGER NOT NULL DEFAULT 0 CHECK (showEmail IN (0,1)),
  showPhone INTEGER NOT NULL DEFAULT 0 CHECK (showPhone IN (0,1)),
  showLocation INTEGER NOT NULL DEFAULT 0 CHECK (showLocation IN (0,1))
);
CREATE TABLE resume_entries (
  category TEXT NOT NULL CHECK (category IN ('education','work','skills','projects','engineering')),
  position INTEGER NOT NULL CHECK (position >= 0),
  title TEXT NOT NULL DEFAULT '',
  subtitle TEXT NOT NULL DEFAULT '',
  period TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  result TEXT NOT NULL DEFAULT '',
  PRIMARY KEY(category, position)
);

-- Only same-day pseudonymous claims are retained; no IP or device attributes.
CREATE TABLE IF NOT EXISTS resume_visit_notifications (
  day TEXT NOT NULL,
  browser_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
  PRIMARY KEY (day, browser_hash)
);

PRAGMA user_version = 2;
