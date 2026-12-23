-- Help from software that picks an answer: where a column of a spreadsheet goes,
-- and which sentences may give away something private. Off until a steward turns
-- it on. What it marks is shown once and kept nowhere, so there is no table for it.

ALTER TABLE helper ADD COLUMN decide_by TEXT NOT NULL DEFAULT '' CHECK (decide_by IN ('', 'cloudflare', 'own'));
-- Where the program on the organization's own computer answers, such as http://localhost:8081.
ALTER TABLE helper ADD COLUMN decide_address TEXT NOT NULL DEFAULT '';
-- 1 when private details are looked for as soon as a steward opens an item that waits for approval.
ALTER TABLE helper ADD COLUMN decide_on_review INTEGER NOT NULL DEFAULT 0 CHECK (decide_on_review IN (0, 1));
