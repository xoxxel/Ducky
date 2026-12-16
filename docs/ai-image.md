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
| `--url` | The site to use. The default is `DUCKY_API_URL`, or the live site |

It prints the file's path, or the error's code and message with a non-zero exit code. Use the file as
`image.file` in a [post](posts.md), and set `subject` after looking at it.

Every image costs money, so nothing is retried automatically.

## Styles

Each style (“skill”) is a JSON file in `src/features/ai-image/skills`.

| `id` | Look | Suggested for |
|---|---|---|
| `character-scene` | Car parts as 3D cartoon characters | `reel`, `cover`; colored backgrounds |
| `product-studio` | Realistic close-up photo in low light | `content`, `compare`, `end`; dark or colored |
| `technical-sketch` | Pencil drawing on white | `content`, `compare`; light |
| `plain-backdrop` | Soft background without a subject | Only when nothing else fits |

To add one, copy a file, change it, and add it to `SKILLS` in `skills/index.ts`. A matching use counts
twice as much as a matching tone, and the earlier style wins a tie. The prompt must contain
`{{subject}}`, `{{background}}` and `{{composition}}`, and may contain `{{accent}}`. The rule against
text, logos and frames is added to every prompt. `npm test` checks the files.
