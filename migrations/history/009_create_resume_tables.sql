-- Legacy resume_content is kept intact as a migration archive.
CREATE TABLE IF NOT EXISTS resume_profile (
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
CREATE TABLE IF NOT EXISTS resume_entries (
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
