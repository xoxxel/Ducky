# Ducky

**Design with attitude.** Ducky is a design studio for social posts, stories and covers, on the web
([ducky-olive.vercel.app](https://ducky-olive.vercel.app)) and as an Android app. Designs stay on
your device; `.ducky` files carry them between devices, people and AI models.

## Make designs with an AI model

For a carousel, give the model [docs/posts.md](docs/posts.md) and ask for a post file: it writes only
the text and picture links, and Ducky lays the slides out with its templates, in one folder. For any
other design, give it [docs/ducky-format.md](docs/ducky-format.md) (or the site's
[`/llms.txt`](https://ducky-olive.vercel.app/llms.txt)) and ask for a `.ducky` file. Pictures can be
files in a zip, https links, or SVG markup, so models that can only write text can make them too.
Import either file on Ducky's home screen; links are downloaded then.

## Develop

```bash
npm install
npm run dev            # http://localhost:8080
npm test
npm run typecheck && npm run lint
npm run build          # the website
npm run build:apk      # the Android app (needs the Android SDK and Java 21)
```

| Command | Docs |
|---|---|
| `npm run ducky:check -- file.ducky` | Checks a `.ducky` or post file. [docs/ducky-format.md](docs/ducky-format.md) |
| `npm run post -- post.json` | Kardano post slides as PNG and `.ducky`. [docs/posts.md](docs/posts.md) |
| `npm run ai:image` | AI pictures that fit a design. [docs/ai-image.md](docs/ai-image.md) |
| Assistant button | An AI assistant that works on one project. [docs/ai-assistant.md](docs/ai-assistant.md) |
