-- Visitor pages in other languages. The translations are files in the program. This
-- holds the sentences an owner has put in their place, keyed by the English. A
-- sentence that changes with a number is kept as JSON, one entry for each form.
CREATE TABLE wording (
  lang       TEXT NOT NULL,
  english    TEXT NOT NULL,
  words      TEXT NOT NULL,
  changed_by TEXT REFERENCES member(id) ON DELETE SET NULL,
  changed_at INTEGER NOT NULL,
  PRIMARY KEY (lang, english)
);

-- The language of the page on which somebody agreed, answered or asked. What they
-- agreed to is kept in English, in the agreement and in the history.
ALTER TABLE deposit ADD COLUMN shown_in TEXT NOT NULL DEFAULT 'en';
ALTER TABLE interview ADD COLUMN shown_in TEXT NOT NULL DEFAULT 'en';
ALTER TABLE request ADD COLUMN shown_in TEXT NOT NULL DEFAULT 'en';
