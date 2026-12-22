# Draws Storywell's lettering, and saves it as two web fonts in website/fonts.
#
#   uv run --with fonttools --with brotli --with shapely website/lettering/draw.py
#
# The letters follow the hand-drawn titles of the charts that W. E. B. Du Bois
# and Atlanta University students made for the 1900 Paris Exposition: even
# strokes, clipped corners, capitals only. Each letter is a set of pen lines, so
# one drawing gives both weights. Small letters show as capitals, which keeps
# ordinary sentences in the page for anyone who is listening to it.
from pathlib import Path

from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

OUT = Path(__file__).resolve().parent.parent / 'fonts'
H = 700  # height of a capital


def draw(s, clip, side, wide):
	"""s: stroke, clip: how much of a corner is cut off, side: room at each side, wide: width of an ordinary letter."""
	h = s / 2
	B, T, M = h, H - h, H * 0.51

	def pen(*points, closed=False):
		"""A line through the points. A point with a third value has its corner clipped."""
		out = []
		n = len(points)
		for i, p in enumerate(points):
			x, y = p[0], p[1]
			if len(p) == 2 or (not closed and i in (0, n - 1)):
				out.append((x, y))
				continue
			for q in (points[i - 1], points[(i + 1) % n]):
				dx, dy = q[0] - x, q[1] - y
				d = max(1, (dx * dx + dy * dy) ** 0.5)
				k = min(clip * p[2], d * 0.5)
				out.append((x + dx / d * k, y + dy / d * k))
		if closed:
			out += out[:2]
		return LineString(out).buffer(h, cap_style='flat', join_style='mitre', mitre_limit=8)

	def slant(x1, y1, x2, y2, grow=1.0):
		"""A slanted stroke, cut level at the top and bottom of the letter."""
		dx, dy = x2 - x1, y2 - y1
		return LineString([(x1 - dx, y1 - dy), (x2 + dx, y2 + dy)]).buffer(h * grow, cap_style='flat')

	def level(shape, low=0, high=H):
		return shape.intersection(box(-2000, low, 4000, high))

	def bar(x1, y1, x2, y2):
		return box(x1, y1, x2, y2)

	g = {}

	def put(name, w, *shapes):
		g[name] = (w, unary_union(shapes))

	w = wide
	L, R = h, w - h
	end = H * 0.30  # how far a hook comes back
	up, down = T - (end - h), B + (end - h)

	put('O', w, pen((L, T, 1), (R, T, 1), (R, B, 1), (L, B, 1), closed=True))
	put('Q', w, g['O'][1], level(slant(w * 0.60, H * 0.30, w * 0.98, -H * 0.04), -H * 0.09, H * 0.32))
	put('C', w * 0.97, pen((R * 0.97, up), (R * 0.97, T, 1), (L, T, 1), (L, B, 1), (R * 0.97, B, 1), (R * 0.97, down)))
	put('G', w, pen((R, up), (R, T, 1), (L, T, 1), (L, B, 1), (R, B), (R, M - h * 0.6), (w * 0.50, M - h * 0.6)))
	put('D', w, pen((L, B), (L, T), (R, T, 1), (R, B, 1), (L, B), (L, T)))
	put('S', w * 0.96, pen((R * 0.96, up), (R * 0.96, T, 1), (L, T, 1), (L, M, 1), (R * 0.96, M, 1), (R * 0.96, B, 1), (L, B, 1), (L, down)))
	put('U', w, pen((L, H), (L, B, 1), (R, B, 1), (R, H)))
	put('J', w * 0.86, pen((L, H * 0.36), (L, B, 1), (R * 0.84, B, 1), (R * 0.84, H)))
	put('E', w * 0.86, bar(0, 0, s, H), bar(0, H - s, w * 0.86, H), bar(0, 0, w * 0.86, s), bar(0, M - h, w * 0.76, M + h))
	put('F', w * 0.84, bar(0, 0, s, H), bar(0, H - s, w * 0.84, H), bar(0, M - h * 1.3, w * 0.74, M + h * 0.7))
	put('L', w * 0.82, bar(0, 0, s, H), bar(0, 0, w * 0.82, s))
	put('T', w * 0.94, bar(0, H - s, w * 0.94, H), bar(w * 0.47 - h, 0, w * 0.47 + h, H))
	put('H', w, bar(0, 0, s, H), bar(w - s, 0, w, H), bar(0, M - h, w, M + h))
	put('I', s, bar(0, 0, s, H))
	PM = H * 0.42
	put('P', w * 0.95, bar(0, 0, s, H), pen((L, T), (R * 0.945, T, 1), (R * 0.945, PM, 1), (L, PM)))
	put('R', w * 0.98, bar(0, 0, s, H), pen((L, T), (R * 0.975, T, 1), (R * 0.975, PM, 1), (L, PM)), pen((w * 0.45, PM), (R * 0.975, PM, 1), (R * 0.975, 0)))
	put('B', w * 0.98, bar(0, 0, s, H), pen((L, T), (R * 0.95, T, 1), (R * 0.95, M, 0.8), (L, M)), pen((L, M), (R * 0.975, M, 0.8), (R * 0.975, B, 1), (L, B)))
	a = w * 1.06
	put('A', a, level(unary_union([slant(h * 1.05, 0, a / 2 - h * 0.42, H), slant(a - h * 1.05, 0, a / 2 + h * 0.42, H)])).intersection(Polygon([(-5, 0), (a / 2 - s * 0.72, H), (a / 2 + s * 0.72, H), (a + 5, 0)]).buffer(1)), bar(a * 0.2, H * 0.17, a * 0.8, H * 0.17 + s * 0.88))
	g['A'] = (a, g['A'][1].intersection(Polygon([(-5, 0), (a / 2 - s * 0.72, H), (a / 2 + s * 0.72, H), (a + 5, 0)])))
	put('V', a, level(unary_union([slant(h * 1.05, H, a / 2 - h * 0.42, 0), slant(a - h * 1.05, H, a / 2 + h * 0.42, 0)])).intersection(Polygon([(-5, H), (a / 2 - s * 0.72, 0), (a / 2 + s * 0.72, 0), (a + 5, H)])))
	put('N', w * 1.02, bar(0, 0, s, H), bar(w * 1.02 - s, 0, w * 1.02, H), level(slant(h, H, w * 1.02 - h, 0)).intersection(box(0, 0, w * 1.02, H)))
	m = w * 1.24
	put('M', m, bar(0, 0, s, H), bar(m - s, 0, m, H), level(unary_union([slant(h, H, m / 2, H * 0.2), slant(m - h, H, m / 2, H * 0.2)]), H * 0.2 - h * 0.4, H).intersection(Polygon([(0, H), (m, H), (m, H * 0.62), (m / 2 + s * 0.5, H * 0.13), (m / 2 - s * 0.5, H * 0.13), (0, H * 0.62)])))
	v = w * 1.46
	legs = [slant(h, H, v * 0.27, 0), slant(v * 0.27, 0, v * 0.5, H), slant(v * 0.5, H, v * 0.73, 0), slant(v * 0.73, 0, v - h, H)]
	put('W', v, level(unary_union([leg.intersection(box(x1, 0, x2, H)) for leg, x1, x2 in zip(legs, (-20, v * 0.27 - s * 0.62, v * 0.5 - s * 0.62, v * 0.73 - s * 0.62), (v * 0.27 + s * 0.62, v * 0.5 + s * 0.62, v * 0.73 + s * 0.62, v + 20))])))
	x = w * 1.02
	put('X', x, level(unary_union([slant(h * 1.1, 0, x - h * 1.1, H), slant(h * 1.1, H, x - h * 1.1, 0)])))
	put('Y', x, level(unary_union([LineString([(x / 2, H * 0.38), (h * 0.9, H + 60)]).buffer(h, cap_style='flat'), LineString([(x / 2, H * 0.38), (x - h * 0.9, H + 60)]).buffer(h, cap_style='flat')])), bar(x / 2 - h, 0, x / 2 + h, H * 0.42), Polygon([(x / 2 - h, H * 0.34), (x / 2 + h, H * 0.34), (x / 2 + h, H * 0.44), (x / 2, H * 0.52), (x / 2 - h, H * 0.44)]))
	put('K', w, bar(0, 0, s, H), level(slant(s * 0.7, H * 0.33, w - h * 1.1, H)).intersection(box(s * 0.5, 0, w * 1.2, H)), level(slant(w * 0.42, H * 0.56, w - h * 1.1, 0)).intersection(box(w * 0.3, 0, w * 1.2, H * 0.6)))
	z = w * 0.92
	put('Z', z, bar(0, H - s, z, H), bar(0, 0, z, s), level(slant(h * 1.25, s * 0.4, z - h * 1.25, H - s * 0.4)).intersection(box(0, 0, z, H)))

	n = w * 0.92
	NR = n - h
	put('zero', n, pen((L, T, 1), (NR, T, 1), (NR, B, 1), (L, B, 1), closed=True))
	put('one', s * 1.75, bar(s * 0.75, 0, s * 1.75, H), Polygon([(0, H - s * 1.15), (0, H - s * 0.35), (s * 0.75, H), (s * 1.0, H), (s * 1.0, H - s * 1.15)]))
	put('two', n, pen((L, up), (L, T, 1), (NR, T, 1), (NR, M + h * 0.2, 1.2), (L, H * 0.24, 1.2), (L, 0)), bar(0, 0, n, s))
	put('three', n, pen((L, up), (L, T, 1), (NR, T, 1), (NR, M, 0.8), (n * 0.38, M)), pen((n * 0.38, M), (NR, M, 0.8), (NR, B, 1), (L, B, 1), (L, down)))
	put('four', n * 1.06, bar(n * 0.62, 0, n * 0.62 + s, H), bar(0, H * 0.18, n * 1.06, H * 0.18 + s), level(slant(h * 1.2, H * 0.24, n * 0.62 + h * 0.4, H), H * 0.18, H).intersection(box(0, 0, n * 0.62 + s, H)))
	put('five', n, pen((NR + h, T), (L, T), (L, H * 0.57), (NR, H * 0.57, 1), (NR, B, 1), (L, B, 1), (L, down)))
	put('six', n, pen((NR, up), (NR, T, 1), (L, T, 1), (L, B, 1), (NR, B, 1), (NR, H * 0.55, 1), (L, H * 0.55)))
	put('seven', n * 0.94, bar(0, H - s, n * 0.94, H), level(slant(n * 0.94 - h * 1.12, H - s * 0.5, n * 0.34, 0), 0, H - s * 0.3).intersection(box(0, 0, n * 0.94, H)))
	put('eight', n, pen((L, T, 1), (NR, T, 1), (NR, M, 0.8), (L, M, 0.8), closed=True), pen((L, M, 0.8), (NR, M, 0.8), (NR, B, 1), (L, B, 1), closed=True))
	put('nine', n, pen((L, down), (L, B, 1), (NR, B, 1), (NR, T, 1), (L, T, 1), (L, H * 0.45, 1), (NR, H * 0.45)))

	dot = s * 1.04
	put('period', dot, bar(0, 0, dot, dot))
	tail = Polygon([(0, 0), (0, dot), (dot, dot), (dot, 0), (dot * 0.45, -dot * 0.75), (0, -dot * 0.75), (dot * 0.35, 0)])
	put('comma', dot, tail)
	from shapely.affinity import rotate, scale, translate

	lift = lambda shape, dx=0, dy=0: translate(shape, dx, dy)
	right = lift(tail, 0, H - dot)
	left = rotate(right, 180, origin=(dot / 2, H - dot * 0.875))
	put('quoteright', dot, right)
	put('quoteleft', dot, left)
	put('quotedblright', dot * 2.5, right, lift(right, dot * 1.5))
	put('quotedblleft', dot * 2.5, left, lift(left, dot * 1.5))
	put('quotesingle', dot, bar(0, H - dot * 1.8, dot, H))
	put('colon', dot, bar(0, 0, dot, dot), bar(0, H * 0.46, dot, H * 0.46 + dot))
	put('semicolon', dot, tail, bar(0, H * 0.46, dot, H * 0.46 + dot))
	put('exclam', dot, bar(0, 0, dot, dot), bar(dot / 2 - h, dot * 1.6, dot / 2 + h, H))
	q = n * 0.94
	put('question', q, pen((L, up), (L, T, 1), (q - h, T, 1), (q - h, H * 0.48, 1), (q / 2, H * 0.48), (q / 2, H * 0.30)), bar(q / 2 - dot / 2, 0, q / 2 + dot / 2, dot))
	put('hyphen', w * 0.46, bar(0, H * 0.36, w * 0.46, H * 0.36 + s * 0.9))
	put('endash', w * 0.8, bar(0, H * 0.36, w * 0.8, H * 0.36 + s * 0.9))
	put('periodcentered', dot, bar(0, H * 0.5 - dot / 2, dot, H * 0.5 + dot / 2))
	put('slash', w * 0.7, level(slant(h * 1.1, 0, w * 0.7 - h * 1.1, H)))
	put('plus', w * 0.8, bar(0, H * 0.45 - h, w * 0.8, H * 0.45 + h), bar(w * 0.4 - h, H * 0.45 - w * 0.4, w * 0.4 + h, H * 0.45 + w * 0.4))
	put('dollar', w * 0.96, g['S'][1], bar(w * 0.48 - h * 0.7, -H * 0.1, w * 0.48 + h * 0.7, H * 1.1).difference(box(0, s, w, M - h)).difference(box(0, M + h, w, H - s)))
	put('ampersand', w * 1.1, pen((w * 1.1 - h, H * 0.40), (w * 1.1 - h, B, 1), (L, B, 1), (L, M, 0.9), (w * 0.2, M)), pen((w * 0.86, up), (w * 0.86, T, 1), (w * 0.12 + h, T, 1), (w * 0.12 + h, M, 0.9), (w * 1.1, M)))
	put('parenleft', w * 0.42, pen((w * 0.42, T + 20), (L, T + 20, 1.3), (L, B - 20, 1.3), (w * 0.42, B - 20)))
	put('parenright', w * 0.42, pen((0, T + 20), (w * 0.42 - h, T + 20, 1.3), (w * 0.42 - h, B - 20, 1.3), (0, B - 20)))
	ar = w * 1.1
	head = [LineString([(ar - h * 1.4, H * 0.45), (ar * 0.56, H * 0.45 + ar * 0.42)]), LineString([(ar - h * 1.4, H * 0.45), (ar * 0.56, H * 0.45 - ar * 0.42)])]
	put('arrowright', ar, bar(0, H * 0.45 - h, ar - s, H * 0.45 + h), *[line.buffer(h, cap_style='flat', join_style='mitre') for line in head], Polygon([(ar - h * 2.6, H * 0.45 + h * 1.2), (ar, H * 0.45), (ar - h * 2.6, H * 0.45 - h * 1.2)]))
	return g


PUNCTUATION = dict(period='.', comma=',', quoteright='’', quoteleft='‘', quotedblright='”', quotedblleft='“', quotesingle="'", colon=':', semicolon=';', exclam='!', question='?', hyphen='-', endash='–', periodcentered='·', slash='/', plus='+', dollar='$', ampersand='&', parenleft='(', parenright=')', arrowright='→')
DIGITS = 'zero one two three four five six seven eight nine'.split()
KERN = {('A', 'T'): 95, ('T', 'A'): 95, ('A', 'V'): 110, ('V', 'A'): 110, ('A', 'Y'): 105, ('Y', 'A'): 105, ('A', 'W'): 70, ('W', 'A'): 70, ('L', 'T'): 95, ('L', 'Y'): 105, ('L', 'V'): 90, ('P', 'A'): 80, ('F', 'A'): 80, ('T', 'O'): 20, ('T', 'Y'): -10, ('R', 'T'): 10, ('R', 'Y'): 25, ('Y', 'O'): 40, ('O', 'Y'): 40, ('Y', 'S'): 35, ('T', 'S'): 15, ('K', 'O'): 35, ('T', 'period'): 90, ('Y', 'period'): 110, ('Y', 'comma'): 110, ('V', 'period'): 110, ('W', 'period'): 70, ('P', 'period'): 110, ('F', 'period'): 90, ('L', 'quoteright'): 90, ('R', 'V'): 20, ('A', 'C'): 15, ('A', 'O'): 15, ('O', 'A'): 15, ('D', 'A'): 15, ('V', 'E'): 0, ('Y', 'E'): 10, ('T', 'E'): 0, ('X', 'O'): 25}


def save(name, style, weight, s, clip, side, wide, space):
	shapes = draw(s, clip, side, wide)
	order = ['.notdef', 'space'] + list(shapes)
	cmap = {32: 'space', 160: 'space'}
	for letter in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ':
		cmap[ord(letter)] = cmap[ord(letter.lower())] = letter
	for i, digit in enumerate(DIGITS):
		cmap[ord('0') + i] = digit
	for glyph, char in PUNCTUATION.items():
		cmap[ord(char)] = glyph
	tight = {'A', 'V', 'W', 'Y', 'X', 'T'}
	glyphs, metrics = {}, {}
	blank = TTGlyphPen(None).glyph()
	glyphs['.notdef'] = glyphs['space'] = blank
	metrics['.notdef'] = metrics['space'] = (space, 0)
	for glyph, (width, shape) in shapes.items():
		pad = round(side * (0.45 if glyph in tight else 1))
		pen = TTGlyphPen(None)
		parts = shape.simplify(0.6).geoms if isinstance(shape, MultiPolygon) else [shape.simplify(0.6)]
		for part in parts:
			if part.is_empty or part.geom_type != 'Polygon':
				continue
			part = orient(part, sign=-1)
			for ring in [part.exterior, *part.interiors]:
				points = [(round(x) + pad, round(y)) for x, y in ring.coords[:-1]]
				pen.moveTo(points[0])
				for point in points[1:]:
					pen.lineTo(point)
				pen.closePath()
		glyphs[glyph] = pen.glyph()
		metrics[glyph] = (round(width) + 2 * pad, 0)
	font = FontBuilder(1000, isTTF=True)
	font.setupGlyphOrder(order)
	font.setupCharacterMap(cmap)
	font.setupGlyf(glyphs)
	table = font.font['glyf']
	font.setupHorizontalMetrics({g: (metrics[g][0], getattr(table[g], 'xMin', 0) if table[g].numberOfContours else 0) for g in order})
	font.setupHorizontalHeader(ascent=860, descent=-190)
	font.setupNameTable({'familyName': name, 'styleName': style, 'fullName': f'{name} {style}', 'psName': f'{name.replace(" ", "")}-{style}', 'version': 'Version 1.0'})
	font.setupOS2(sTypoAscender=860, sTypoDescender=-190, sTypoLineGap=0, usWinAscent=900, usWinDescent=220, sCapHeight=H, sxHeight=H, usWeightClass=weight)
	font.setupPost()
	pairs = '\n'.join(f'  pos {a} {b} {-round(k * (1 if s > 100 else 0.8))};' for (a, b), k in KERN.items() if k)
	addOpenTypeFeaturesFromString(font.font, f'languagesystem DFLT dflt;\nlanguagesystem latn dflt;\nfeature kern {{\n{pairs}\n}} kern;')
	font.font.flavor = 'woff2'
	path = OUT / f'{name.lower().replace(" ", "-")}-{style.lower()}.woff2'
	font.font.save(path)
	print(path.name, path.stat().st_size)


if __name__ == '__main__':
	save('Storywell Letter', 'Block', 800, s=152, clip=74, side=46, wide=520, space=330)
	save('Storywell Letter', 'Line', 400, s=44, clip=92, side=62, wide=500, space=340)
