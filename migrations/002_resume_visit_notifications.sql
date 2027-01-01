-- Only same-day pseudonymous claims are retained; no IP or device attributes.
CREATE TABLE IF NOT EXISTS resume_visit_notifications (
  day TEXT NOT NULL,
  browser_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
  PRIMARY KEY (day, browser_hash)
);
