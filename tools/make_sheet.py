"""Rebuilds what the page derives from photos.js: sheet.webp, one square miniature of every photo that is not hidden, in list order; a
480px copy of each photo (-xs.webp) for grids on ordinary screens; and two fields in photos.js: "tone", the photo's
dominant colour, and "crop", the picture inside a border that is part of the file (left, top, right, bottom, 0 to 1).

The page uses the sheet for the photo histogram and the viewer's filmstrip, so
115 miniatures cost one request, and the tone as the placeholder behind a loading photo.

Run from the repo root after photos.js changes:  python tools/make_sheet.py   (add_photos.py runs it for you)
Needs Pillow only.
"""
import io, json, os
from colorsys import rgb_to_hsv
from PIL import Image, ImageFilter, ImageOps

CELL, COLS = 96, 12  # app.js and the tests use the same two numbers

js = io.open("photos.js", encoding="utf-8").read()
start, end = js.index("["), js.rindex("]") + 1
photos = json.loads(js[start:end])


def tone(im):
    """The colour a person would name: the biggest colour group, with vivid groups counting for more than grey ones."""
    small = im.resize((80, 80)).quantize(8)
    palette = small.getpalette()
    groups = [(count, palette[i * 3:i * 3 + 3]) for count, i in small.getcolors()]

    def weight(group):
        _, sat, val = rgb_to_hsv(*(c / 255 for c in group[1]))
        return group[0] * (.12 + sat * val)
    return "#%02x%02x%02x" % tuple(max(groups, key=weight)[1])


def crop(im):
    """The part inside a plain white border on all four sides, or None. The photo file itself is left alone."""
    grey, (w, h) = im.convert("L"), im.size
    if min(grey.getpixel(xy) for xy in ((3, 3), (w - 4, 3), (3, h - 4), (w - 4, h - 4))) < 252:
        return None
    left, top, right, bottom = grey.point(lambda v: 255 if v < 245 else 0).filter(ImageFilter.MinFilter(3)).getbbox()
    box = (left + 4) / w, (top + 4) / h, (right - 4) / w, (bottom - 4) / h  # a little further in, clear of the soft edge
    return [round(n, 4) for n in box] if min(box[0], box[1], 1 - box[2], 1 - box[3]) > .04 else None


shown = [p for p in photos if not p.get("hide")]
sheet = Image.new("RGB", (COLS * CELL, -(-len(shown) // COLS) * CELL))
for p in photos:
    im = Image.open(p["thumb"]).convert("RGB")
    p.pop("crop", None)
    if inner := crop(im):
        p["crop"] = inner
        im_shown = im.crop(tuple(round(n * side) for n, side in zip(inner, im.size * 2)))
    else:
        im_shown = im
    if p in shown:
        i = shown.index(p)
        sheet.paste(ImageOps.fit(im_shown, (CELL, CELL), Image.LANCZOS), (i % COLS * CELL, i // COLS * CELL))
    p["tone"] = tone(im_shown)
    small = p["thumb"].replace("-sm.jpg", "-xs.webp")
    if not os.path.exists(small):
        im.thumbnail((480, 480), Image.LANCZOS)
        im.save(small, quality=74, method=6)
sheet.save("sheet.webp", quality=76, method=6)
io.open("photos.js", "w", encoding="utf-8", newline="\n").write(js[:start] + json.dumps(photos, indent=1) + js[end:])
print("sheet.webp", sheet.size, len(shown), "shown of", len(photos))
