-- One row per component per minute. ~8.6k rows/day; pruned after 90 days.
CREATE TABLE IF NOT EXISTS checks (
  ts INTEGER NOT NULL,          -- unix seconds, minute-aligned
  component TEXT NOT NULL,
  state TEXT NOT NULL,          -- ok | degraded | down
  value REAL,                   -- latency ms, ratio, count: component-specific
  PRIMARY KEY (component, ts)
);
CREATE INDEX IF NOT EXISTS checks_ts ON checks (ts);

CREATE TABLE IF NOT EXISTS incidents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  impact TEXT NOT NULL,         -- degraded | down
  status TEXT NOT NULL,         -- investigating | identified | monitoring | resolved
  body TEXT NOT NULL DEFAULT '',
  started INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  resolved INTEGER
);

CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
