-- A city or an address that somebody typed into a photograph now counts like the
-- map coordinates a phone writes: the original stays with the stewards until one
-- of them opens it. Every file that was said to carry no place is looked at again.
UPDATE file SET location = NULL WHERE location = 0;
