# AI assistant

The **Assistant** button in a folder's header, and **Ask the assistant** in a design's menu, open a
conversation with a language model about that one project (folder) or that one design. It can't see
or change anything else. All the code is in `src/features/ai-agent`.

A floating button on every screen (`launcher.tsx`) opens it too, on the design in the editor or else
the open folder. Drag the button to move it to either side; hold it to hide it until Ducky is opened
again. On phones the panel is a sheet that lowers while the assistant works, and the page makes room
above it, so the project stays in view. A design changed while it is open in the editor stays open.

Conversations are kept per project or design in this browser (localStorage, the last 30); the
history button lists them, and **+** starts a new one. Only the latest 30 messages go with a request.

What it can do, as tools (`tools.ts`):

| Tool | What it does |
|---|---|
| `rename_project` | Renames the folder |
| `rename_design` | Renames one design |
| `edit_text` | Replaces the text of one text layer, e.g. a typo or a reworded line |
| `write_post` | Lays the whole project out again as a carousel, from content only, with the post templates ([posts.md](posts.md)). Slide N replaces slide N; slides past the new end are removed. Pictures come from a link or are made by the image service, at most 4 per request |

## Pictures

Each template keeps a fixed space for its picture, below the text. The assistant only says what the
picture shows and what is behind it; Ducky lays the slide out first, measures that space and has the
picture made at exactly that size, so it never grows behind the title. The background follows the
user's words:

| `background` | Picture |
|---|---|
| `slide` (usual) | One object or idea on a plain backdrop in the slide's own color, so it blends in |
| `scene` | A real place around the subject, when the user describes a setting |
| `none` | Only the subject, cut out |

## Asking before changing

- A question, or a request to review or judge the project, gets an answer in words only; the model
  suggests changes and asks whether to make them. When a request is unclear it asks instead of
  guessing.
- Nothing runs until the user approves. When the model wants to change something, it first says what
  it understood, and the panel shows the plan: each rename, each text as before → after, the slides
  of a rewrite, and how many pictures it would make (they cost money). **Apply** runs it, **Apply
  without pictures** runs it with no new pictures, **Cancel** changes nothing. Writing a message
  instead sends it to the model as the reason, and it plans again.

## Safety

- Before its first change to a design in a request, the design is kept in its Version history as
  **Before an AI edit**. **Undo the last changes** in the panel puts back everything the last request
  changed, including slides it removed.
- The model only answers; the browser checks every tool call (ids must belong to the project, values
  are checked with zod) and carries it out. A request stops after 8 model turns.
- The server adds the instructions and tools, so a page can't change them. It needs the passcode,
  allows 30 requests a minute per address and never logs what the model said.

## Setup

On the server only. While the key or the passcode is empty the assistant is off.

| Variable | Value |
|---|---|
| `DEEPSEEK_API_KEY` | Key of the DeepSeek API (the older name `deep_seek` is read too) |
| `DEEPSEEK_MODEL` | Optional; `deepseek-flash` when empty |
| `DUCKY_PASSCODE` | The same passcode as for [AI images](ai-image.md) |

Pictures need the image service's settings as well. On Vercel, add the variables for Production and
Preview, then redeploy. Locally, put them in `.env.local` or `.env` (both ignored by Git) and start the
app with `npm run dev:ai`. Never give them a `VITE_` name: those reach the browser.
