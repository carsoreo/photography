"""Makes the page's large images from the gallery photos:

  hero-sky.webp      the eagle photo's sky with the bird painted out
  hero-eagle.webp    the bird alone on a transparent background, cropped to the bird
  covers/*.webp      the photo that opens each collection, at two widths

Run from the repo root:
  python tools/make_hero.py                        the covers only
  python tools/make_hero.py <original eagle photo>  the covers and the hero layers
The hero layers need the full-size original. Cut from the 2400px web copy the bird would be soft on a dense screen, so
the script refuses anything narrower than 4000px instead of replacing the good layer.
Needs Pillow only. No output carries metadata (Pillow writes none unless asked).
"""
import os, sys
from PIL import Image, ImageChops, ImageFilter, ImageMath

COVERS = ["wildlife-09", "landscapes-06", "street-09", "details-11"]  # one per collection; index.html names them too

os.makedirs("covers", exist_ok=True)
for name in COVERS:
    photo = Image.open(f"photos/{name.split('-')[0]}/{name}.jpg").convert("RGB")
    for width in (2000, 1200):
        out = f"covers/{name}-{width}.webp"
        photo.resize((width, round(photo.height * width / photo.width)), Image.LANCZOS).save(out, quality=68, method=6)
        print(out, os.path.getsize(out) // 1024, "KB")

if len(sys.argv) < 2:
    sys.exit("Covers done. The hero layers were left alone: give the full-size original of the eagle photo to rebuild them.")
if not os.path.exists(sys.argv[1]):
    sys.exit(f"{sys.argv[1]} does not exist. The hero layers were left alone.")
img = Image.open(sys.argv[1]).convert("RGB")
if img.width < 4000:
    sys.exit(f"{sys.argv[1]} is only {img.width}px wide. The hero layers were left alone.")
k = img.width / 2400  # every distance below was tuned on the 2400px copy


def distance(a, b):
    """Largest per-channel difference between two images, as one greyscale image."""
    r, g, b_ = ImageChops.difference(a, b).split()
    return ImageChops.lighter(ImageChops.lighter(r, g), b_)


# 1. Rough mask: anything far from a heavily blurred copy is bird, then grown so it covers the soft edges.
#    Done at a quarter of the size, where growing the mask takes a moment instead of minutes.
quarter = img.reduce(4)
rough = distance(quarter, quarter.filter(ImageFilter.GaussianBlur(30 * k))).point(lambda v: 255 if v > 30 else 0)
rough = rough.filter(ImageFilter.MedianFilter(3)).filter(ImageFilter.MaxFilter(max(1, round(5 * k)) * 2 + 1))
rough = rough.resize(img.size, Image.BILINEAR).point(lambda v: 255 if v > 127 else 0)

# 2. Sky under the bird, worked out at 1/8 size (there is no detail there to lose). Each pass fills the rim of
#    the hole from the known sky around it (blurred colour / blurred coverage), then counts that rim as known,
#    until the hole is closed. One big blur instead would divide by almost nothing in the middle of the hole.
small = img.reduce(8)
hole = rough.reduce(8).point(lambda v: 255 if v else 0)
while hole.getbbox():
    known = ImageChops.invert(hole)
    weight = known.filter(ImageFilter.GaussianBlur(6))
    held = Image.composite(small, Image.new("RGB", small.size), known).filter(ImageFilter.GaussianBlur(6))
    guess = Image.merge("RGB", [
        ImageMath.lambda_eval(lambda _: _["c"] * 255.0 / _["max"](_["w"], 1), c=band, w=weight).convert("L")
        for band in held.split()
    ])
    rim = ImageChops.multiply(hole, weight.point(lambda v: 255 if v >= 48 else 0))
    small = Image.composite(guess, small, rim)
    hole = ImageChops.subtract(hole, rim)

# 3. The sky is nothing but a soft gradient, so it is smoothed: the sensor noise was most of the old file's size.
sky = Image.composite(small.resize(img.size, Image.BICUBIC), img, rough.filter(ImageFilter.GaussianBlur(8 * k)))
sky = sky.filter(ImageFilter.GaussianBlur(40 * k))

# 4. Matte: how far each pixel is from the bird-free sky, ramped from clear (grain level) to solid.
LOW, HIGH = 16, 44
alpha = distance(img, sky).point(lambda v: max(0, min(255, (v - LOW) * 255 // (HIGH - LOW))))
alpha = ImageChops.multiply(alpha.filter(ImageFilter.MedianFilter(3)), rough)
# Keep only what touches the solid body of the bird; stray specks of sensor noise in the sky go.
solid = alpha.point(lambda v: 255 if v > 200 else 0).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(17))
alpha = ImageChops.multiply(alpha, solid)
# Edge pixels are part sky. Take that share back out, or the bird wears a pale outline over any other background.
eagle = Image.merge("RGB", [
    ImageMath.lambda_eval(lambda _: _["max"](_["min"](_["s"] + (_["c"] - _["s"]) * 255 / _["max"](_["a"], 1), 255), 0), c=c, s=s, a=alpha).convert("L")
    for c, s in zip(img.split(), sky.split())
])
eagle.putalpha(alpha)
box = alpha.point(lambda v: 255 if v > 60 else 0).filter(ImageFilter.MedianFilter(5)).getbbox()
eagle = eagle.crop((box[0] - 8, box[1] - 8, box[2] + 8, box[3] + 8))

# Small and lossless: there is no detail to lose, and compression at full size left visible blotches.
sky.resize((600, 400), Image.LANCZOS).save("hero-sky.webp", lossless=True, method=6)
eagle.save("hero-eagle.webp", quality=88, method=6)
print("eagle layer", eagle.size, os.path.getsize("hero-eagle.webp") // 1024, "KB; sky", os.path.getsize("hero-sky.webp") // 1024, "KB")
