-- One row holds the whole party as JSON. `version` stops two open tabs overwriting each other.
CREATE TABLE IF NOT EXISTS party (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL,
  data TEXT NOT NULL,
  updated INTEGER NOT NULL
);
