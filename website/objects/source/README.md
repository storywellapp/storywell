# The objects on the website

The box, the cassette, the church fan and the rest are modeled in Blender by these scripts, so any label or color can be changed and drawn again.

1. Put the photographs listed in `photographs.json` in `work/big` (they are free of copyright, from the U.S. National Archives) and the handwriting fonts in `work/hand`.
2. `node labels.mjs` draws the labels, tape, tickets and the sign in `labels.html`.
3. `blender -b -P box.py -- open closed front lid mama museum talks now artist` and `blender -b -P things.py -- cassette fan key letter ...` draw the objects. Set `SAMP=20` for a quick look.
4. `python3 export.py ..` trims them and saves the pictures the site uses.

`work/` stays out of the repository. The prints (`p-*.png`) are the photographs with a white border and a date added.
