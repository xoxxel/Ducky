# The `.ducky` file

A `.ducky` file holds one or more designs (social posts, stories, covers…) that open in
[Ducky](https://ducky-olive.vercel.app) and stay fully editable. This page is written so that a
person **or an AI model** can make one from scratch. The exact shape is also in
[`ducky.schema.json`](../public/ducky.schema.json), and `npm run ducky:check -- file.ducky` checks a file
with the same rules the app uses.

> **Making a carousel or a post with several slides? Write a post file instead**
> ([posts.md](posts.md)): you give only the text and pictures, and Ducky lays every slide out with
> its templates, in one folder. Write a `.ducky` file by hand only for a design no template fits.

To open a file: **Import** on Ducky's home screen. A design with the same `id` as one already there
**updates** it instead of adding a copy; the copy it replaces is kept in the design's **Version
history** (its menu on the home screen), so a wrong file can be undone. To change a design you made
before, keep its `id`; give a new design a new one.

## Two kinds of file

| Kind | When | What it is |
|---|---|---|
| JSON | No pictures, or pictures given as links or SVG markup | The JSON below, saved as `name.ducky` |
| Package | Pictures as real files | A zip renamed to `name.ducky`, with `ducky.json` at the top and pictures in `assets/` |

```text
summer-sale.ducky   (a zip)
├── ducky.json
└── assets/
    ├── hero.jpg
    └── logo.svg
```

Ducky exports a package whenever a design has pictures. Zip tools may deflate the files or store
them; both are read.

## Pictures

Wherever a picture goes (`src` of an image layer, `background.image`) you can write any of these:

| Write | Example | Use it when |
|---|---|---|
| A path inside the package | `"assets/hero.jpg"` | You can create files (code tools, a script, a zip program). **Best for photos.** |
| An https link | `"https://example.com/hero.jpg"` | You can only write text. Ducky downloads it on import and keeps a copy. |
| SVG markup | `"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 100 100\">…</svg>"` | Icons, shapes, simple illustrations. Any model can write these. |
| A data URL | `"data:image/png;base64,iVBOR…"` | A program writes the file. Don't type one by hand: it must be the real bytes of a picture. |

- PNG, JPEG, WebP, GIF, AVIF and SVG are read, up to 10 MB each. Large photos are scaled to 1800 px
  on their longer side, like uploads.
- A link must point straight to the picture, not to a page that shows it.
- A picture that can't be read doesn't stop the import: its layer becomes a grey frame of the same
  size, and the app says how many were missing.
- An SVG from markup, a file or a link keeps its own colors. To paint it in one color, give the layer
  `"svgColors": "single"` and a `"tint"`.

## The file

```json
{
  "app": "ducky",
  "version": 1,
  "folders": [{ "id": "summer", "name": "Summer sale", "createdAt": 1765000000000 }],
  "projects": [
    {
      "version": 1,
      "id": "sale-1",
      "title": "Summer sale – cover",
      "width": 1080,
      "height": 1350,
      "folderId": "summer",
      "background": { "kind": "blend", "color": "#ff7a18", "color2": "#ffd166", "angle": 160 },
      "layers": [
        { "type": "image", "src": "assets/hero.jpg", "x": 540, "y": 860, "width": 960, "height": 760, "radius": 36 },
        { "type": "text", "text": "SUMMER SALE", "font": "Satoshi", "weight": 900, "size": 120, "color": "#1b1b1f", "x": 540, "y": 250 }
      ]
    }
  ]
}
```

A file may also be a single design on its own (the object inside `projects`). A design whose
`folderId` isn't in the file goes to the top level.

**One piece of work, one folder.** When a file has more than one design, put them all in one
folder named after the work: a 7-slide carousel is one folder with 7 designs, never 7 loose
designs. Name the designs `01 …`, `02 …` in slide order. Several separate pieces of work in one
file each get their own folder.

## Designs

| Field | Required | Meaning |
|---|---|---|
| `width`, `height` | yes | Size in pixels, 16 to 8192 |
| `layers` | yes | Bottom to top: the last layer is drawn on top |
| `id` | recommended | Any unique text. Without it a new one is made, so importing twice gives two copies |
| `version` | – | Always `1` |
| `title` | – | Shown on the home screen |
| `formatId` | – | One of the sizes below, or `"custom"` |
| `background` | – | See below. Default: dark grey |
| `folderId` | – | `id` of a folder in `folders` |
| `createdAt`, `updatedAt` | – | Milliseconds since 1970. Default: now |

Common sizes:

| `formatId` | Size | For |
|---|---|---|
| `ig-square` | 1080 × 1080 | Instagram post |
| `ig-portrait` | 1080 × 1350 | Instagram post (most space in the feed) |
| `ig-story` | 1080 × 1920 | Story, Reel cover |
| `ig-landscape` | 1080 × 566 | Instagram landscape |
| `li-square` / `li-link` | 1200 × 1200 / 1200 × 627 | LinkedIn |
| `x-post` | 1600 × 900 | X |
| `pin` | 1000 × 1500 | Pinterest |
| `yt-thumb` | 1280 × 720 | YouTube thumbnail |
| `fb-cover` | 1640 × 624 | Facebook cover |

### Background

| Field | Default | Meaning |
|---|---|---|
| `kind` | `"solid"` | `"solid"` uses `color`; `"blend"` is a linear gradient from `color` to `color2` |
| `color`, `color2` | `#141518`, `#0c0d10` | `#rrggbb` |
| `angle` | `180` | Gradient direction in degrees: 0 puts `color` at the top, 90 on the left, 180 at the bottom |
| `image` | `null` | A picture that covers the whole design (cropped to fill) |
| `dim` | `0.35` | 0–1, darkens the picture so text on it stays readable |

## Layers

**Positions:** `x` and `y` are the **center** of the layer, in pixels from the top-left corner of
the design. `rotation` is in **radians** (0.26 ≈ 15°). These apply to every layer:

| Field | Default | Meaning |
|---|---|---|
| `type` | – | `"text"`, `"image"`, `"shape"` or `"group"` |
| `id` | made up | Unique within the design |
| `name` | `"Layer"` | Shown in the layers list |
| `x`, `y` | center of the design | Center of the layer |
| `rotation` | `0` | Radians |
| `opacity` | `1` | 0–1 |
| `shadow` | `false` | A soft drop shadow |
| `hidden`, `locked` | `false` | |

### Text

| Field | Default | Meaning |
|---|---|---|
| `text` | `""` | `\n` starts a new line |
| `font` | `"IRANSans"` | A name from the font table |
| `weight` | `400` | 100–1000, within the font's range |
| `size` | 5% of the shorter side | Pixels |
| `lineHeight` | `1.2` | Times the size |
| `letterSpacing` | `0` | Pixels. Keep 0 for Persian and Arabic |
| `align` | `"center"` | `"left"`, `"center"`, `"right"` |
| `color` | `#202124` | |
| `fixedWidth` | `false` | `true` wraps lines at `maxWidth`. Use it for paragraphs |
| `maxWidth` | 78% of the width | Pixels |
| `bg` | `null` | A color makes a pill or label behind the text |
| `padX`, `padY`, `radius` | `0` | Space and rounded corners of that background |
| `strokeWidth`, `stroke` | `0`, `#111111` | Outline around the letters |
| `dir` | from the text | `"rtl"` or `"ltr"`. Each paragraph follows its first letter when missing |

| Font | Script | Weights | Good for |
|---|---|---|---|
| `IRANSans` | Persian + Latin | 100–1000 | Body text, UI |
| `Yekan Bakh` | Persian + Latin | 100–950 | Body text |
| `Lahzeh` | Persian + Latin | 100–900 | Body text, friendly |
| `Morabba` | Persian | 200–950 | Bold titles |
| `Abar Low`, `Abar Mid`, `Abar High` | Persian | 400–1000 | Display titles |
| `Mikhak` | Persian + Latin | 100–900 | Body text, titles |
| `Tanha` | Persian + Latin | 400 | Light display titles |
| `Digi Hilan` | Persian + Latin | 700 | Bold display titles |
| `Satoshi` | Latin | 300–900 | Latin titles and text |
| `Oddval` | Latin | 600 | Latin display titles |

Without `fixedWidth`, each line is as long as its text: break long titles yourself with `\n`.

### Image

| Field | Default | Meaning |
|---|---|---|
| `src` | – | The picture (see Pictures) |
| `width` | half the shorter side | Pixels |
| `height` | from the picture | With a height the layer is a frame: the picture fills it and is cropped |
| `radius` | `0` | Rounded corners |
| `svgColors` | – | `"original"` or `"single"` (with `tint`) for SVG pictures |
| `tint` | – | `#rrggbb` for `"single"` |

### Shape

| Field | Default | Meaning |
|---|---|---|
| `shape` | `"rect"` | `"rect"`, `"ellipse"` or `"line"` |
| `width`, `height` | 30% of the shorter side | Pixels |
| `radius` | `0` | Rounded corners of a rect |
| `fill` | `#202124` | `null` for none |
| `strokeWidth`, `stroke` | `0`, `#111111` | Border |

### Group (block)

A block stacks its items like a flex box and moves them together. Items inside don't use `x` and `y`.

| Field | Default | Meaning |
|---|---|---|
| `children` | `[]` | Text, image and shape layers (not other groups) |
| `direction` | `"column"` | `"column"` or `"row"` |
| `align` | `"center"` | `"start"` (left/top), `"center"`, `"end"` (right/bottom). Persian blocks usually use `"end"` |
| `gap`, `padding` | `0` | Pixels |
| `fill`, `radius` | `null`, `0` | Background of the block |

## Tips for good designs

- Keep it simple: a few layers placed on a clear grid look better than many. Use the same margins,
  fonts, sizes and positions on every slide of a set.
- Nothing overlaps unless it is meant to (text on a photo); make sure long text can't run into the
  next layer: give it a `maxWidth` and leave room below it.
- Keep important text 64 px or more away from the edges; Instagram crops portrait posts to 3:4 in
  the profile grid, so keep it inside the middle 1080 × 1440 of a 1080 × 1920 story, or the middle
  1013 × 1350 of a portrait post.
- Two fonts at most. Big title (90–140 px on 1080 wide), short subtitle (40–56 px), body 32–40 px.
- Put text over a calm part of a photo, or raise `background.dim`, or give the text a `bg`.
- Persian text: set `"dir": "rtl"`, `"align": "right"` for paragraphs, and a Persian font.

## Examples

- [`examples/minimal.ducky`](examples/minimal.ducky): text and shapes only.
- [`examples/links-and-svg.ducky`](examples/links-and-svg.ducky): a photo from a link and an SVG icon written as markup.
- [`examples/package.ducky`](examples/package.ducky): a zip with `ducky.json` and `assets/`.

## Checking a file

```bash
npm run ducky:check -- my-post.ducky            # links are only checked for their form
npm run ducky:check -- my-post.ducky --links    # also downloads every link
```

It prints each design, what was repaired or left out, and the pictures that couldn't be read, and
exits with 1 when something needs fixing.
