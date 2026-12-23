# photography

[![tests](https://github.com/carsoreo/photography/actions/workflows/test.yml/badge.svg)](https://github.com/carsoreo/photography/actions/workflows/test.yml)
[![Live gallery](https://img.shields.io/badge/live-carsoreo.github.io%2Fphotography-007190?style=flat-square)](https://carsoreo.github.io/photography/)
[![Instagram](https://img.shields.io/badge/@car__sore-0D2B33?style=flat-square&logo=instagram&logoColor=96D1AA)](https://www.instagram.com/car_sore/)
![Photos](https://img.shields.io/badge/photos-101-00978D?style=flat-square)

Wildlife, landscape and street photography by Carson Orejola. A static site in plain HTML, CSS and JavaScript, with no framework, no build step and nothing loaded from another server.

**[carsoreo.github.io/photography](https://carsoreo.github.io/photography/)**

## Features

- **Layered hero.** The sky, the lettering and the eagle are three layers, so the bird can fly in across the name, follow the pointer slightly and climb away as the page scrolls. [`tools/make_hero.py`](tools/make_hero.py) cuts the bird out of the photo and paints the sky back in behind it.
- **Four collection openers.** Each opens with the scroll in a way that suits its picture: outward, up and down from the horizon, in from the side, and as an iris. They use CSS scroll-driven animations; browsers without them show the pictures already open.
- **Justified grid.** The row breaks are worked out so every row is full and as close as possible to one height. Photos pull from soft to sharp once, over a placeholder in their own dominant color.
- **How they were shot.** All the photos stack into a histogram by focal length, aperture, shutter speed, ISO, year or color, and fly to their new columns when the setting changes. The arrow keys move through it, and it takes one tab stop.
- **Slideshow.** One link on the first screen plays the whole gallery, five seconds a photo, with a pause button.
- **Viewer.** Keyboard and swipe navigation, zoom to the file's own pixels with panning, a filmstrip, and a link for every photo (`#wildlife-30`). The photo grows out of its thumbnail and shrinks back into it, as a view transition, and Back closes it.
- **Motion switch.** Motion follows the system's reduced-motion setting until the visitor chooses. The choice is saved and shared with [my resume site](https://carsoreo.github.io/).
- **Privacy.** Images are resized and stripped of metadata, including GPS, before they are committed. Captions come from a separate data file.

## How it works

```
index.html              markup, icons and the script that sets the motion preference before first paint
style.css, app.js       everything visual, and the grids, histogram and viewer
photos.js               title, caption, camera settings and dominant color of every photo
photos/<collection>/    each photo at up to 2400px, with 900px (-sm) and 480px (-xs) copies for the grid
sheet.webp              one miniature of every photo, for the histogram and the filmstrip
covers/                 the four opening pictures, at two widths
hero-sky.webp, hero-eagle.webp   the hero's layers
fonts/                  the three typefaces and their licenses
tools/                  the scripts that make the files above (Python with Pillow)
```

To add photos, list the originals in a JSON file and run [`tools/add_photos.py`](tools/add_photos.py). It makes both sizes, strips the metadata, adds the entries to `photos.js`, and rebuilds the sheet and the 480px copies. Photos already in the gallery are skipped. The page follows the order of `photos.js`, so move an entry up to lead its collection. `"hide": true` leaves a photo out of the page without deleting it; its own link still opens it. The four covers are named at the top of `app.js`.

Each entry in `photos.js` looks like:

```js
{
  src: "photos/wildlife/wildlife-01.jpg",
  title: "Hawk in the Canopy",     // optional; from the photo's Redbubble listing
  shop: "185370533",               // optional; Redbubble work number
  thumb: "photos/wildlife/wildlife-01-sm.jpg",
  collection: "wildlife",
  w: 900, h: 600,        // aspect ratio of the grid tile
  place: "Chattanooga, TN",
  date: "Aug 2026",
  camera: "Canon EOS R7",
  lens: "RF100-400mm F5.6-8 IS USM",
  settings: "400mm · f/8 · 1/500s · ISO 4000",
  hide: true,            // optional; keeps the photo off the page
  was: "details-04",     // optional; the old name of a photo that moved, so its link still works
  tone: "#6b7a3f"        // written by tools/make_sheet.py
}
```

## Tests

```sh
node --test
```

The tests check that every listed photo and thumbnail exists, has the listed shape and contains no EXIF or XMP metadata; that no image is published without being listed; that the sheet, covers and hero layers match the photos and the page; that nothing is loaded from another site; and that the photo count in this README matches the photos shown. They run on every push.

## Gear

Canon EOS R7 with the RF 100-400mm, and the Canon Rebel SL1 for older work. Edited in Darktable.

## License

The code is free to reuse. The photographs are © Carson Orejola, all rights reserved. Please ask before using them.
