# Post files

A post file holds the **content** of a carousel or a reel cover: titles, text, points and pictures.
It holds no positions or sizes. Ducky lays every slide out with Kardano's templates:
- It measures the text with the real fonts.
- It makes text that is too long smaller.
- It keeps text off the subject of the photo.
- It puts all the slides in **one folder**, in order.

This is the best way for a person or an AI model to make a post that comes out clean.

- **In the app:** on Ducky's home screen, choose **Import** and pick the file (`.json` or `.ducky`).
- **On a computer:** `npm run post -- post.json --out folder` writes one PNG per slide, plus a
  `.ducky` file of the same slides.
- **Check a file:** `npm run ducky:check -- post.json --links`.

## For AI models

Write one JSON object: `title` and a list of `slides`. Follow these rules:

- **One post, one file.** All slides of a carousel go in one file. They arrive together in a
  folder named after `title`, so keep `title` short (40 characters at most).
- **Same post, same `id`.** Give the post an `id` (letters, numbers and `-`, e.g.
  `"oil-change-mistakes"`). Importing a post with that `id` again **updates** its folder and slides
  instead of adding copies; each slide's earlier copy stays in its Version history. Without an
  `id`, the `title` plays that part. When you revise a post, keep its `id`.
- **Content only.** Never add positions, sizes, colors or fonts. The templates set them all.
- **Short text, one idea per slide.** A title of 3–7 words. Then **either** a `body` of 1–2 short
  sentences **or** up to 4 `points` of a few words each, not both; add a `conclusion` only when it
  says something new. A slide that holds a lot gets small text that is hard to read on a phone.
  Text that is far too long is cut, and the toast reports it.
- **Pictures.** Give a direct link to a real photo file (`.jpg`, `.png` or `.webp`), not to a web
  page. Use only a link you found and opened. When you aren't sure a link exists, leave `image`
  out: the slide is laid out without a picture and still looks finished. A link that fails is
  skipped the same way.
- **A usual carousel:** a `cover`, 3–7 `content` slides numbered `01`, `02`…, and an `end`.
- Write the text in the post's language. Persian works as is.
- **Answer with only the JSON.** People paste it straight into Ducky (Ctrl+V on the home screen)
  or save it as a `.json` file.

```json
{
  "id": "battery-signs",
  "title": "۵ نشونهٔ باتری رو به موت",
  "slides": [
    { "template": "cover", "title": "۵ نشونه که باتری ماشینت داره تموم میشه", "subtitle": "قبل از اینکه وسط راه بمونی",
      "image": { "url": "https://upload.wikimedia.org/…/engine.jpg", "subject": [0.2, 0.3, 0.8, 0.9] } },
    { "template": "content", "number": "01", "title": "استارت سنگین و کند", "body": "اگه موتور دیر روشن میشه، باتری ضعیفه." },
    { "template": "content", "number": "02", "title": "چراغ باتری روی داشبورد", "heading": "اگه روشن شد", "points": ["باتری رو تست کن", "دینام رو چک کن"] },
    { "template": "end", "title": "یکی از این نشونه‌ها رو داری؟", "cta": "ذخیره کن و بفرست" }
  ]
}
```

A full example: [examples/post.json](examples/post.json).

## Templates

| `template` | Use | Fields besides `title` |
|---|---|---|
| `reel` | Reel cover, 1080 × 1920 | `subtitle` (pill) |
| `cover` | First slide of a carousel | `subtitle` (pill) |
| `content` | Educational or awareness slide | `number`, `subtitle`, `body`, `heading`, `points`, `ordered`, `conclusion`, `note: { label, text }` |
| `compare` | Two sides; the first is on the right | `subtitle`, `sides: [{ title, points, mark: "check" \| "cross", image }, …]` |
| `end` | Last slide | `subtitle`, `body`, `cta` |

- **Required fields:** only `title`, plus `sides` for `compare`.
- **`theme`:** `orange`, `dark` or `light`. Without one, `reel`, `cover` and `end` are orange,
  `content` is dark and `compare` is light.
- **Sizes:** slides are 1080 × 1350 (4:5) and reel covers 1080 × 1920 (9:16).
- **Safe area:** text, logo and arrows stay inside the 3:4 area that the profile grid shows.
- **No carousel dots:** Instagram draws them itself.

## Pictures

`image` is one of these:
- a link,
- a path (relative to the post file, or inside a zip next to it),
- an object `{ "url" | "file", "subject" }`.

Use pictures with these rules:
- **`subject`:** the part of the photo that text must never cover, written as
  `[left, top, right, bottom]` in fractions of the photo. The default is the middle 80%.
- **Fit:** text gets the top of the slide and the photo gets the space below it. The photo's edges
  are blended into the background, so it doesn't need the slide's shape.
- **Cut-outs:** a cut-out, or a photo on a plain background, is fitted whole above the logo.
- **Theme:** use a theme that matches the photo's background.

To send real picture files instead of links, zip the post file together with the pictures and
import the zip.

## Templates in the app

The templates in the app come from `docs/post-templates.json`. After changing that file or
`src/studio/kardano/posts.ts`, run `npm run post:templates`.
