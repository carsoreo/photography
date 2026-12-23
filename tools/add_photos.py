"""Adds photos to the gallery: a web copy of up to 2400px and a 900px thumbnail, both without metadata, plus a
photos.js entry whose camera details are read from the original before they are stripped.

Run from the repo root:  python tools/add_photos.py picks.json
picks.json is a list of {"file": original, "collection": one of the four, "shop": Redbubble work id or "",
"place": caption place or "", "title": optional}. A pick that is already in the gallery is skipped, by shop id or by
comparing the pictures, so it is safe to rerun. Then make_sheet.py rebuilds the sheet of miniatures, the 480px copies
and each photo's tone. Needs Pillow only.
"""
import io, json, os, re, subprocess, sys
from datetime import datetime
from PIL import Image, ImageChops, ImageCms, ImageOps, ImageStat

HEAD = "// Generated from the Darktable exports. Metadata already stripped from the images.\nwindow.PHOTOS = "
CAMERAS = {"Canon EOS REBEL SL1": "Canon Rebel SL1", "E-500": "Olympus E-500"}  # EXIF name -> name on the site

js = io.open("photos.js", encoding="utf-8").read()
photos = json.loads(js[js.index("["):js.rindex("]") + 1])
linked = {p["shop"] for p in photos if p.get("shop")}


def same_picture(a, b):
    """True for two web copies of one photo. Frames from one burst differ by far more than this."""
    a, b = (im.convert("L").resize((96, 64)) for im in (a, b))
    return ImageStat.Stat(ImageChops.difference(a, b)).mean[0] < 2


for pick in json.load(io.open(sys.argv[1], encoding="utf-8")):
    if pick.get("shop") and pick["shop"] in linked:
        continue
    kind = pick["collection"]
    # One more than the highest number in use. A count would reuse the numbers of photos that have moved away.
    n = max(int(re.search(r"(\d+)\.jpg$", p["src"])[1]) for p in photos if p["collection"] == kind) + 1
    src, thumb = f"photos/{kind}/{kind}-{n:02d}.jpg", f"photos/{kind}/{kind}-{n:02d}-sm.jpg"
    assert not os.path.exists(src), src

    im = Image.open(pick["file"])
    exif = im.getexif()
    shot = exif.get_ifd(0x8769)  # the camera-settings block
    assert shot[0x829A] < 1, f"{pick['file']}: exposures of a second or longer need a new settings format"
    settings = f"{round(shot[0x920A])}mm · f/{float(shot[0x829D]):g} · 1/{round(1 / shot[0x829A])}s · ISO {shot[0x8827]}"
    model = exif[0x0110].strip()
    # Read everything from the original before any file is written, so a photo that fails leaves nothing behind.
    # The Olympus leaves the "taken" date empty; its file date is the next best.
    date = datetime.strptime(shot.get(0x9003) or exif[0x0132], "%Y:%m:%d %H:%M:%S").strftime("%b %Y")

    # Dropping the colour profile is only safe once the pixels are sRGB.
    icc = im.info.get("icc_profile")
    im = ImageOps.exif_transpose(im).convert("RGB")
    if icc:
        im = ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(icc)), ImageCms.createProfile("sRGB"))
    # Without a shop id there is nothing to match on but the picture. The settings narrow it to a few to compare.
    if not pick.get("shop") and any(p["settings"] == settings and p["date"] == date and same_picture(im, Image.open(p["thumb"])) for p in photos):
        print(pick["file"], "is already in the gallery")
        continue
    im.thumbnail((2400, 2400), Image.LANCZOS)  # never enlarges
    im.save(src, quality=84, progressive=True, optimize=True)  # a fresh save writes no metadata
    im.thumbnail((900, 900), Image.LANCZOS)
    im.save(thumb, quality=80, progressive=True, optimize=True)

    entry = {
        "src": src, "title": pick.get("title", ""), "shop": pick.get("shop", ""), "thumb": thumb, "collection": kind, "w": im.width, "h": im.height,
        "place": pick.get("place", ""), "date": date,
        "camera": CAMERAS.get(model, model), "lens": shot.get(0xA434, ""), "settings": settings,
    }
    entry = {k: v for k, v in entry.items() if v or k not in ("title", "shop")}
    # After the last photo of its collection. The grid and the viewer follow the order of photos.js: move it from there.
    last = max(i for i, p in enumerate(photos) if p["collection"] == kind)
    photos.insert(last + 1, entry)
    print(src, im.size, entry["date"], entry["camera"], settings)

io.open("photos.js", "w", encoding="utf-8", newline="\n").write(HEAD + json.dumps(photos, indent=1) + ";\n")
print(len(photos), "photos")
subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "make_sheet.py")], check=True)
