-- A street or an address that somebody typed into a photograph now counts like the
-- map coordinates a phone writes: the original stays with the stewards until one
-- of them opens it. Every file that was said to carry no place is looked at again.
UPDATE file SET location = NULL WHERE location = 0;

-- The names of the pictures that belong to each row of an import. They were kept
-- together in import_batch, and the names of a very long list do not fit there.
CREATE TABLE import_names (
	item_id TEXT PRIMARY KEY REFERENCES item(id) ON DELETE CASCADE,
	import_id TEXT NOT NULL REFERENCES import_batch(id) ON DELETE CASCADE,
	names TEXT NOT NULL
);
CREATE INDEX import_names_import ON import_names(import_id);
INSERT INTO import_names (item_id, import_id, names)
	SELECT item.id, item.import_id, one.value FROM import_batch, json_each(import_batch.mapping, '$.files') AS one
	JOIN item ON item.id = one.key AND item.import_id = import_batch.id;
UPDATE import_batch SET mapping = json_remove(mapping, '$.files');
