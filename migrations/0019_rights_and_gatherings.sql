-- Material that belongs to somebody else, people who want to use what is here,
-- and work that is happening now.

-- ---------------------------------------------------------------------------
-- What an owner said. One letter can cover many items.
CREATE TABLE permission (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  owner         TEXT NOT NULL,
  -- How to reach them. Stewards only, like everything in this table.
  contact       TEXT NOT NULL DEFAULT '',
  -- What they said yes to, in their words where possible.
  covers        TEXT NOT NULL DEFAULT '',
  -- 'silent' is an owner who was asked, or looked for, without an answer.
  state         TEXT NOT NULL DEFAULT 'asked' CHECK (state IN ('asked', 'given', 'refused', 'silent')),
  asked_on      TEXT NOT NULL DEFAULT '',
  answered_on   TEXT NOT NULL DEFAULT '',
  ends_at       INTEGER,
  credit_line   TEXT NOT NULL DEFAULT '',
  notes         TEXT NOT NULL DEFAULT '',
  letter_sha256 TEXT REFERENCES blob(sha256),
  letter_name   TEXT NOT NULL DEFAULT '',
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX permission_collection ON permission(collection_id, state);
CREATE INDEX permission_letter ON permission(letter_sha256);

-- Why the archive may show this. Empty means nobody has written it down yet.
ALTER TABLE item ADD COLUMN basis TEXT NOT NULL DEFAULT ''
  CHECK (basis IN ('', 'ours', 'permission', 'free', 'exception', 'unknown', 'elsewhere'));
-- The reasons, for stewards. Visitors never see them.
ALTER TABLE item ADD COLUMN basis_note TEXT NOT NULL DEFAULT '';
-- The credit the owner asked for, word for word.
ALTER TABLE item ADD COLUMN credit_line TEXT NOT NULL DEFAULT '';
ALTER TABLE item ADD COLUMN permission_id TEXT REFERENCES permission(id) ON DELETE SET NULL;
-- Shown with permission: files close to visitors at this moment, and 0 is closed.
-- Empty when no permission is needed. Only the triggers below write it.
ALTER TABLE item ADD COLUMN open_until INTEGER;
-- Visitors get a small copy of a picture and never the original.
ALTER TABLE item ADD COLUMN small_only INTEGER NOT NULL DEFAULT 0;
-- Files stay on this archive's own pages, and off other websites.
ALTER TABLE item ADD COLUMN here_only INTEGER NOT NULL DEFAULT 0;
-- When somebody last looked at the address where the original is kept.
ALTER TABLE item ADD COLUMN source_seen_at INTEGER;
CREATE INDEX item_permission ON item(permission_id);

-- The database keeps the two in step, so code that changes a permission, now or
-- later, cannot leave files open that should have closed. No permission written
-- down is the same as none given.
CREATE TRIGGER item_basis_added AFTER INSERT ON item WHEN NEW.basis = 'permission'
BEGIN
  UPDATE item SET open_until = CASE NEW.basis WHEN 'permission' THEN
    COALESCE((SELECT CASE state WHEN 'given' THEN COALESCE(ends_at, 253402300799000) ELSE 0 END FROM permission WHERE id = NEW.permission_id), 0) END WHERE id = NEW.id;
END;
CREATE TRIGGER item_basis_changed AFTER UPDATE OF basis, permission_id ON item
  WHEN NEW.basis IS NOT OLD.basis OR NEW.permission_id IS NOT OLD.permission_id
BEGIN
  UPDATE item SET open_until = CASE NEW.basis WHEN 'permission' THEN
    COALESCE((SELECT CASE state WHEN 'given' THEN COALESCE(ends_at, 253402300799000) ELSE 0 END FROM permission WHERE id = NEW.permission_id), 0) END WHERE id = NEW.id;
END;
CREATE TRIGGER permission_changed AFTER UPDATE OF state, ends_at ON permission
BEGIN
  UPDATE item SET open_until = CASE NEW.state WHEN 'given' THEN COALESCE(NEW.ends_at, 253402300799000) ELSE 0 END
    WHERE permission_id = NEW.id AND basis = 'permission';
END;

-- ---------------------------------------------------------------------------
-- What the stewards want people to read before they use anything.
ALTER TABLE collection ADD COLUMN use_words TEXT NOT NULL DEFAULT '';
-- The name and address for formal notices about rights, if there is one.
ALTER TABLE collection ADD COLUMN legal_contact TEXT NOT NULL DEFAULT '';
-- Hidden details are taken out of pictures and films before they are kept.
ALTER TABLE collection ADD COLUMN clean_files INTEGER NOT NULL DEFAULT 0;

-- Two more kinds of request: to use something, and to say that it is yours.
CREATE TABLE request_next (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  item_id       TEXT REFERENCES item(id) ON DELETE SET NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('access', 'correction', 'removal', 'note', 'use', 'rights')),
  name          TEXT NOT NULL DEFAULT '',
  contact       TEXT,
  relation      TEXT NOT NULL DEFAULT '',
  body          TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'declined')),
  decision      TEXT NOT NULL DEFAULT '',
  decided_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  decided_at    INTEGER,
  purge_contact_at INTEGER,
  created_at    INTEGER NOT NULL,
  about_me      INTEGER NOT NULL DEFAULT 0,
  shown_in      TEXT NOT NULL DEFAULT 'en',
  -- Whoever asked to use something keeps an address where the answer appears.
  answer_hash   TEXT UNIQUE,
  -- For what, where and when, as JSON.
  details       TEXT NOT NULL DEFAULT '{}'
);
INSERT INTO request_next (id, collection_id, item_id, kind, name, contact, relation, body, status, decision, decided_by, decided_at, purge_contact_at, created_at, about_me, shown_in)
  SELECT id, collection_id, item_id, kind, name, contact, relation, body, status, decision, decided_by, decided_at, purge_contact_at, created_at, about_me, shown_in FROM request;
DROP TABLE request;
ALTER TABLE request_next RENAME TO request;
CREATE INDEX request_collection ON request(collection_id, status);

-- What the stewards answered to somebody who asked to use something.
CREATE TABLE permit (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  item_id       TEXT REFERENCES item(id) ON DELETE SET NULL,
  request_id    TEXT REFERENCES request(id) ON DELETE SET NULL,
  answer        TEXT NOT NULL CHECK (answer IN ('yes', 'no')),
  who           TEXT NOT NULL DEFAULT '',
  purpose       TEXT NOT NULL DEFAULT '',
  words         TEXT NOT NULL DEFAULT '',
  credit_line   TEXT NOT NULL DEFAULT '',
  -- Whether the answer page offers the original files.
  original      INTEGER NOT NULL DEFAULT 0,
  ends_at       INTEGER,
  taken_back_at INTEGER,
  given_by      TEXT REFERENCES member(id) ON DELETE SET NULL,
  given_at      INTEGER NOT NULL
);
CREATE INDEX permit_collection ON permit(collection_id, given_at);
CREATE UNIQUE INDEX permit_request ON permit(request_id);

-- Books, films, exhibitions and websites that used something from here.
CREATE TABLE used_in (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  item_id       TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  by_whom       TEXT NOT NULL DEFAULT '',
  year          TEXT NOT NULL DEFAULT '',
  url           TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'review' CHECK (status IN ('review', 'published')),
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL
);
CREATE INDEX used_in_item ON used_in(item_id);

-- ---------------------------------------------------------------------------
-- A meeting, an action, a study session, a workshop: what people do together now.
CREATE TABLE gathering (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  slug          TEXT NOT NULL,
  title         TEXT NOT NULL,
  kind          TEXT NOT NULL DEFAULT 'meeting',
  date_text     TEXT NOT NULL DEFAULT '',
  date_sort     INTEGER,
  place         TEXT NOT NULL DEFAULT '',
  -- A program, a study circle, a campaign: gatherings with the same words here belong together.
  series        TEXT NOT NULL DEFAULT '',
  people_count  INTEGER CHECK (people_count BETWEEN 0 AND 10000000),
  summary       TEXT NOT NULL DEFAULT '',
  body          TEXT NOT NULL DEFAULT '',
  cover_item_id TEXT REFERENCES item(id) ON DELETE SET NULL,
  access        TEXT NOT NULL DEFAULT 'stewards' CHECK (access IN ('public', 'circle', 'stewards')),
  -- The group. It is kept when anyone may see the page, because some notes on it can still be for the group alone.
  circle_id     TEXT REFERENCES circle(id) ON DELETE SET NULL,
  -- Neither the page nor anything on it can be opened to the public before this
  -- day. Nothing opens by itself when the day comes: a steward does it.
  wait_until    INTEGER,
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published')),
  submitted_by  TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  published_at  INTEGER,
  revision      INTEGER NOT NULL DEFAULT 0,
  UNIQUE (collection_id, slug)
);
CREATE INDEX gathering_dates ON gathering(collection_id, status, date_sort);

-- A page people open from a code on the wall, to add what they saw and thought.
CREATE TABLE gathering_link (
  id            TEXT PRIMARY KEY,
  gathering_id  TEXT NOT NULL REFERENCES gathering(id) ON DELETE CASCADE,
  token_hash    TEXT NOT NULL UNIQUE,
  words         TEXT NOT NULL DEFAULT '',
  allow_files   INTEGER NOT NULL DEFAULT 1,
  max_uses      INTEGER NOT NULL DEFAULT 300,
  uses          INTEGER NOT NULL DEFAULT 0,
  bytes_received INTEGER NOT NULL DEFAULT 0,
  ends_at       INTEGER NOT NULL,
  revoked_at    INTEGER,
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL
);
CREATE INDEX gathering_link_of ON gathering_link(gathering_id);

-- One person pressing Send on that page. The name may be empty.
CREATE TABLE contribution (
  id            TEXT PRIMARY KEY,
  gathering_id  TEXT NOT NULL REFERENCES gathering(id) ON DELETE CASCADE,
  link_id       TEXT REFERENCES gathering_link(id) ON DELETE SET NULL,
  name          TEXT NOT NULL DEFAULT '',
  -- The widest they said it may go. Stewards can choose less, and never more.
  widest        TEXT NOT NULL CHECK (widest IN ('stewards', 'group', 'open')),
  shown_in      TEXT NOT NULL DEFAULT 'en',
  -- They keep an address where they can take it back.
  receipt_hash  TEXT UNIQUE,
  -- When a steward decided what happens with it.
  read_at       INTEGER,
  taken_back_at INTEGER,
  created_at    INTEGER NOT NULL
);
CREATE INDEX contribution_gathering ON contribution(gathering_id);

CREATE TABLE gathering_item (
  gathering_id    TEXT NOT NULL REFERENCES gathering(id) ON DELETE CASCADE,
  item_id         TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  contribution_id TEXT REFERENCES contribution(id) ON DELETE SET NULL,
  sort            INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (gathering_id, item_id)
);
CREATE INDEX gathering_item_item ON gathering_item(item_id);

-- One thing learned, hoped for, asked, or to be done. Short, so that it can be
-- found again years later beside the others like it.
CREATE TABLE gathering_note (
  id              TEXT PRIMARY KEY,
  gathering_id    TEXT NOT NULL REFERENCES gathering(id) ON DELETE CASCADE,
  kind            TEXT NOT NULL CHECK (kind IN ('learned', 'hope', 'question', 'next', 'plan')),
  body            TEXT NOT NULL,
  topic           TEXT NOT NULL DEFAULT '',
  said_by         TEXT NOT NULL DEFAULT '',
  -- 'open' is everyone who can see the gathering.
  access          TEXT NOT NULL DEFAULT 'stewards' CHECK (access IN ('open', 'group', 'stewards')),
  -- 'waiting' came in from the page above. 'review' waits for a second steward.
  status          TEXT NOT NULL DEFAULT 'kept' CHECK (status IN ('waiting', 'review', 'kept')),
  submitted_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  -- For a next step: who does it and by when. Never shown outside the group.
  who             TEXT NOT NULL DEFAULT '',
  due_on          TEXT NOT NULL DEFAULT '',
  -- When a question was answered or a step was done, and what came of it.
  settled_at      INTEGER,
  outcome         TEXT NOT NULL DEFAULT '',
  contribution_id TEXT REFERENCES contribution(id) ON DELETE SET NULL,
  sort            INTEGER NOT NULL DEFAULT 0,
  created_by      TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX gathering_note_of ON gathering_note(gathering_id, kind);

CREATE TRIGGER gathering_revised AFTER UPDATE ON gathering WHEN NEW.revision = OLD.revision AND 'review' IN (OLD.status, NEW.status)
BEGIN
  UPDATE gathering SET revision = revision + 1 WHERE id = NEW.id;
END;
CREATE TRIGGER gathering_note_added AFTER INSERT ON gathering_note
BEGIN
  UPDATE gathering SET revision = revision + 1 WHERE id = NEW.gathering_id AND status = 'review';
END;
CREATE TRIGGER gathering_note_changed AFTER UPDATE ON gathering_note
BEGIN
  UPDATE gathering SET revision = revision + 1 WHERE id = NEW.gathering_id AND status = 'review';
END;
CREATE TRIGGER gathering_note_removed AFTER DELETE ON gathering_note
BEGIN
  UPDATE gathering SET revision = revision + 1 WHERE id = OLD.gathering_id AND status = 'review';
END;
CREATE TRIGGER gathering_item_added AFTER INSERT ON gathering_item
BEGIN
  UPDATE gathering SET revision = revision + 1 WHERE id = NEW.gathering_id AND status = 'review';
END;
CREATE TRIGGER gathering_item_changed AFTER UPDATE ON gathering_item
BEGIN
  UPDATE gathering SET revision = revision + 1 WHERE id = NEW.gathering_id AND status = 'review';
END;
CREATE TRIGGER gathering_item_removed AFTER DELETE ON gathering_item
BEGIN
  UPDATE gathering SET revision = revision + 1 WHERE id = OLD.gathering_id AND status = 'review';
END;

-- Collections that exist already go on as they were until a steward turns this on.
UPDATE collection SET features = json_set(CASE WHEN json_valid(features) THEN features ELSE '{}' END, '$.gatherings', json('false'));

-- ---------------------------------------------------------------------------
-- A way in for another organization, without accounts. Whoever opens the link
-- sees what one circle sees, until a day the stewards choose.
CREATE TABLE guest_link (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  circle_id     TEXT NOT NULL REFERENCES circle(id) ON DELETE CASCADE,
  label         TEXT NOT NULL,
  token_hash    TEXT NOT NULL UNIQUE,
  ends_at       INTEGER NOT NULL,
  revoked_at    INTEGER,
  opened        INTEGER NOT NULL DEFAULT 0,
  last_opened_at INTEGER,
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL
);
CREATE INDEX guest_link_collection ON guest_link(collection_id);
