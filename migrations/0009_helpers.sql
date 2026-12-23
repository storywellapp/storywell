-- Help from software: reading handwriting, describing pictures, suggesting names.
-- Everything is off until a steward turns it on. What software writes waits in
-- tables of its own, apart from the record, until a person has checked it.

CREATE TABLE helper (
  collection_id TEXT PRIMARY KEY REFERENCES collection(id) ON DELETE CASCADE,
  -- Who does each job. Empty means nobody.
  read_by       TEXT NOT NULL DEFAULT '' CHECK (read_by IN ('', 'browser', 'cloudflare', 'service')),
  describe_by   TEXT NOT NULL DEFAULT '' CHECK (describe_by IN ('', 'cloudflare', 'service')),
  suggest_by    TEXT NOT NULL DEFAULT '' CHECK (suggest_by IN ('', 'cloudflare', 'service')),
  monthly_pages INTEGER NOT NULL DEFAULT 300 CHECK (monthly_pages BETWEEN 0 AND 100000)
);

-- A service the organization has its own key for. The key is locked with the setup key.
CREATE TABLE helper_service (
  collection_id TEXT PRIMARY KEY REFERENCES collection(id) ON DELETE CASCADE,
  company       TEXT NOT NULL,
  address       TEXT NOT NULL,
  model         TEXT NOT NULL,
  second_model  TEXT NOT NULL DEFAULT '',
  key_box       TEXT NOT NULL,
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL
);

-- Pages sent in each month, written as 2026-12.
CREATE TABLE helper_use (
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  month         TEXT NOT NULL,
  pages         INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (collection_id, month)
);

CREATE TABLE helper_draft (
  file_id      TEXT NOT NULL REFERENCES file(id) ON DELETE CASCADE,
  page         INTEGER NOT NULL,
  job          TEXT NOT NULL CHECK (job IN ('read', 'describe')),
  body         TEXT NOT NULL,
  -- Words to look at first, as [start, end] pairs. Null when only one model read the page.
  marks        TEXT,
  engine       TEXT NOT NULL,
  model        TEXT NOT NULL,
  created_by   TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at   INTEGER NOT NULL,
  PRIMARY KEY (file_id, page, job)
);

CREATE TABLE helper_suggestion (
  id         TEXT PRIMARY KEY,
  item_id    TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('person', 'place', 'organization', 'date', 'subject')),
  words      TEXT NOT NULL,
  iso        TEXT NOT NULL DEFAULT '',
  -- The words around it in the text, and the page they are on.
  quote      TEXT NOT NULL,
  page       INTEGER,
  state      TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new', 'accepted', 'ignored')),
  created_at INTEGER NOT NULL
);
CREATE INDEX helper_suggestion_item ON helper_suggestion(item_id, state);
