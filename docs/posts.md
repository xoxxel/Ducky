# Making posts

`npm run post -- post.json --out folder` fills Kardano's templates and writes one PNG per slide
(1080 px wide, the size Instagram keeps; `--scale 2` for twice that) and one `.ducky` file. Import that file in the app to edit the
slides; they arrive together in one folder. Needs `npm install` and Chromium (`npx playwright install chromium`,
or `CHROMIUM_PATH`).

Exit code 2 means a slide needs attention. The message says which one, e.g. its text doesn't fit.

```json
{
  "title": "نشونه های جنس تقلبی",
  "slides": [
    { "template": "cover", "title": "بپا بهت نندازن!", "subtitle": "نشونه های تشخیص جنس تقلبی",
      "image": { "file": "box.jpg", "subject": [0.24, 0.47, 0.74, 0.93] } },
    { "template": "content", "number": "01", "title": "شماره قطعه", "points": ["مخدوش یا ناقص"] },
    { "template": "end", "title": "اصلش پیش ماست", "cta": "خرید قطعه اصل" }
  ]
}
```

## Templates

| `template` | Use | Fields besides `title` |
|---|---|---|
| `reel` | Reel cover, 1080 × 1920 | `subtitle` (pill) |
| `cover` | First slide of a carousel | `subtitle` (pill) |
| `content` | Educational or awareness slide | `number`, `subtitle`, `body`, `heading`, `points`, `ordered`, `conclusion`, `note: { label, text }` |
| `compare` | Two sides; the first is on the right | `subtitle`, `sides: [{ title, points, mark: "check" \| "cross", image }, …]` |
| `end` | Last slide | `subtitle`, `body`, `cta` |

All fields except `title` (and `sides` for `compare`) are optional. `theme` is `orange`, `dark` or
`light`; the default is orange for `reel`, `cover` and `end`, dark for `content`, light for `compare`.
Slides are 1080 × 1350 (4:5) and reel covers 1080 × 1920 (9:16). Text, logo and arrows stay inside the
3:4 area that the profile grid shows. Instagram draws the carousel dots itself, so slides have none.

## Pictures

`image` is a path relative to the post file, or `{ "file", "subject" }`. `subject` is the part of the
photo that text must never cover: `[left, top, right, bottom]` as fractions of the photo. Look at the
photo and set it; the default is the middle 80%.

- Text gets the top of the slide, the subject gets the space below it. Text that is too long is made
  smaller, to 72% at most, and then reported.
- The photo's edges are blended into the background, so it doesn't need to have the slide's shape.
- A cut-out, or a photo on a plain background that suits the theme, is fitted whole above the logo.
- Use a theme that matches the photo's background.

The templates in the app come from `docs/post-templates.json`. After changing that file or
`src/studio/kardano/posts.ts`, run `npm run post:templates`.
