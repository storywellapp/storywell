-- Email alerts for stewards. Nothing is sent until the owner has said how the
-- archive sends mail, and each person has confirmed an address of their own.

-- How this installation sends mail. The password is locked with the setup key.
CREATE TABLE mail_service (
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  way          TEXT NOT NULL CHECK (way IN ('cloudflare', 'smtp')),
  sender       TEXT NOT NULL,
  host         TEXT NOT NULL DEFAULT '',
  port         INTEGER NOT NULL DEFAULT 465,
  username     TEXT NOT NULL DEFAULT '',
  password_box TEXT NOT NULL DEFAULT '',
  -- The archive's own address, for the links in an email.
  address      TEXT NOT NULL,
  created_by   TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at   INTEGER NOT NULL,
  worked_at    INTEGER,
  -- Why the last email could not be sent, in plain words. Empty when it was.
  trouble      TEXT NOT NULL DEFAULT '',
  trouble_at   INTEGER
);

-- What one person asked for. The address is theirs alone: no page shows it to anyone else.
CREATE TABLE alert_choice (
  member_id    TEXT PRIMARY KEY REFERENCES member(id) ON DELETE CASCADE,
  -- Empty until a code sent there has been typed in.
  address      TEXT NOT NULL DEFAULT '',
  urgent       INTEGER NOT NULL DEFAULT 0,
  daily        INTEGER NOT NULL DEFAULT 0,
  -- A summary is owed: set once a day, and cleared when it is sent or there is nothing new.
  owed         INTEGER NOT NULL DEFAULT 0,
  new_address  TEXT NOT NULL DEFAULT '',
  code_hash    TEXT,
  code_until   INTEGER,
  code_tries   INTEGER NOT NULL DEFAULT 0,
  code_sent_at INTEGER,
  trouble      TEXT NOT NULL DEFAULT '',
  trouble_at   INTEGER
);

-- What each person has been told about, so that nobody is told twice. A row is
-- made before the email goes, and taken away again if it could not be sent.
CREATE TABLE alert_sent (
  member_id  TEXT NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  thing      TEXT NOT NULL,
  claimed_at INTEGER NOT NULL,
  sent_at    INTEGER,
  PRIMARY KEY (member_id, thing)
);

-- Set by whoever asks for a correction, when it is about them or their family.
ALTER TABLE request ADD COLUMN about_me INTEGER NOT NULL DEFAULT 0;
