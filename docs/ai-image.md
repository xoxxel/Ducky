# AI images

The AI button in the editor, and `npm run ai:image`, make a picture that fits a design: its size, its
colors, and empty space where the text is. All the code is in `src/features/ai-image`; the rest of
the app only imports its `index.ts`.

The picture is made beside the design and stays there, outside exports, until it is dragged in or its
Place button is pressed. One made for the whole design goes behind the text and changes places with the
picture that was there; one made for a frame fills it. With a photo or an empty frame selected, the new
picture gets that shape. Placing and cutting off at the edges are in `src/studio/board.ts`.

## Setup

Four variables, on the server only. While any of them is empty the feature is off.

| Variable | Value |
|---|---|
| `IMAGE_API_KEY` | Key of the image service |
| `IMAGE_API_URL` | Its base address, ending in `/v1` |
| `IMAGE_API_MODEL` | Name of the model |
| `DUCKY_PASSCODE` | What people enter to make images: English letters, digits and signs. Make it long; the site is public |

On Vercel, add them for Production and Preview, then redeploy. Locally, put them in `.env.local`
(ignored by Git) and start the app with `npm run dev:ai`. Never give them a `VITE_` name: those reach
the browser.

The Android app has no server and calls the site in `src/features/ai-image/mobile.env`.

## Command line

```bash
DUCKY_PASSCODE=... npm run ai:image -- --subject "ضبط ماشین که برق باتری را می‌دزدد" --use cover --theme orange --out photo.jpg
```

| Option | |
|---|---|
| `--subject` | What to show, up to 500 characters. Required |
| `--out` | File to write. Required |
| `--use` | `reel`, `cover` (default), `content`, `compare` or `end` |
| `--theme` | `orange`, `dark` or `light`. The default is the template's own |
| `--skill` | A style's id. The default, `auto`, picks one from the use and theme |
| `--look` | The text of a style of your own, instead of `--skill` |
| `--color` | Primary color, such as `"#1d4ed8"`, instead of the theme's |
| `--url` | The site to use. The default is `DUCKY_API_URL`, or the live site |

It prints the file's path, or the error's code and message with a non-zero exit code. Use the file as
`image.file` in a [post](posts.md), and set `subject` after looking at it.

Every image costs money, so nothing is retried automatically.

## Choices and tags

The two buttons next to Create set the primary color and the shape. Both follow the design until they are
changed. “No background” asks for the picture on one flat green or magenta, which the browser removes
(`cutout.ts`); the subject then stands whole in an empty picture's place instead of filling it. When the
service's background isn't plain enough to remove, the picture is kept as it is and the editor says so.

A subject and a style can refer to these values. Unknown tags stay as typed.

| Tag | Becomes | Where |
|---|---|---|
| `{primary}` | The primary color | Both |
| `{accent}` | The design's accent color | Both |
| `{frame}` | The shape, such as “vertical 4:5” | Both |
| `{subject}` | What to show | Style |
| `{background}` | The primary color, or the flat color of a picture without a background | Style |
| `{space}` | Where the subject goes, so the design's text stays readable | Style |

## Styles

In the panel, **+** adds a style. A long press, a right click or a second tap on a style opens its menu:
edit, duplicate, remove. A style only needs to say how the picture looks; the subject, the background
and the empty space are added when it doesn't mention them. Removed built-in styles come back with
“Bring back removed styles” under **+**. All this is kept in the browser or app it was done in, and
isn't shared between devices.

The built-in styles (“skills”) are JSON files in `src/features/ai-image/skills`.

| `id` | Look | Suggested for |
|---|---|---|
| `concept-photo` | Realistic photo built on one visual idea | `reel`, `cover`; colored backgrounds |
| `product-studio` | Realistic close-up photo in low light | `content`, `compare`, `end`; dark or colored |
| `technical-sketch` | Pencil drawing on white | `content`, `compare`; light |
| `plain-backdrop` | Soft background without a subject | Only when nothing else fits |

To add a built-in one, copy a file, change it, and add it to `SKILLS` in `skills/index.ts`. A matching use
counts twice as much as a matching tone, and the earlier style wins a tie. The prompt must contain
`{subject}`, `{background}` and `{space}`. The rule against text, logos and frames is added to every
prompt. `npm test` checks the files.
