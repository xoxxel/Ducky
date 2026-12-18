/**
 * Post files: the content of a carousel or reel cover, without any layout. Kardano's templates lay
 * the slides out (see make.ts), so whoever writes the file, a person or an AI model, never places
 * anything by hand. Pure, so it runs in Node too. See docs/posts.md.
 */
import type { Slide } from "./posts.ts";

export const POST_TEMPLATES = ["reel", "cover", "content", "compare", "end"] as const;
export const POST_THEMES = ["orange", "dark", "light"] as const;
export const MAX_SLIDES = 20;

type Raw = Record<string, unknown>;
const isObject = (value: unknown): value is Raw => !!value && typeof value === "object" && !Array.isArray(value);

/** A picture once import has read it: a data URL, and the part text must not cover. */
export type PostPicture = { src: string; subject?: [number, number, number, number] };
export type PostSlide = Omit<Slide, "image" | "sides"> & {
  image?: PostPicture;
  sides?: [Omit<NonNullable<Slide["sides"]>[number], "image"> & { image?: PostPicture }, Omit<NonNullable<Slide["sides"]>[number], "image"> & { image?: PostPicture }];
};
/** `id` names the post: importing a post with the same id again updates it instead of adding a copy. */
export type Post = { id: string; title: string; slides: PostSlide[] };

/** A short stable key for text (FNV-1a), so a post without an id still keeps one between imports. */
function key(text: string): string {
  let hash = 0x811c9dc5;
  for (const char of text) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

/** The post's own id when it has a usable one, otherwise one made from its title. */
export function postId(raw: unknown, title: string): string {
  const given = typeof raw === "string" ? raw.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) : "";
  return `post-${given || key(title.trim())}`;
}

/** Ids of a post's folder and slides; the same post always gets the same ones. */
export const postFolderId = (post: Pick<Post, "id">) => post.id;
export const postSlideId = (post: Pick<Post, "id">, index: number) => `${post.id}-${String(index + 1).padStart(2, "0")}`;

export const isPostFile = (raw: unknown): raw is Raw => isObject(raw) && Array.isArray(raw.slides);

/** Where a picture in a post file points: a path, a link, SVG markup or a data URL. */
export function pictureRef(value: unknown): string | undefined {
  if (typeof value === "string") return value.trim() || undefined;
  if (!isObject(value)) return undefined;
  const ref = value.src ?? value.url ?? value.file;
  return typeof ref === "string" && ref.trim() ? ref.trim() : undefined;
}

function subjectOf(value: unknown): PostPicture["subject"] {
  const box = isObject(value) ? value.subject : undefined;
  return Array.isArray(box) && box.length === 4 && box.every((n) => typeof n === "number" && n >= 0 && n <= 1) && box[0] < box[2] && box[1] < box[3]
    ? (box as [number, number, number, number])
    : undefined;
}

/** Each picture of a post, to read; `set` stores it, `drop` lays the slide out without it. */
export function postPictures(raw: Raw): { value: unknown; set: (src: string) => void; drop: () => void }[] {
  const out: ReturnType<typeof postPictures> = [];
  const add = (owner: Raw) => {
    if (owner.image == null || owner.image === "") {
      delete owner.image;
      return;
    }
    const original = owner.image;
    out.push({
      value: pictureRef(original) ?? original,
      set: (src) => (owner.image = { src, subject: subjectOf(original) }),
      drop: () => delete owner.image,
    });
  };
  for (const slide of (raw.slides as unknown[]).filter(isObject)) {
    add(slide);
    if (Array.isArray(slide.sides)) slide.sides.filter(isObject).forEach(add);
  }
  return out;
}

/** Text longer than a slide can hold is cut at a word and reported, rather than squeezed unreadably small. */
let cut: string[] = [];
function text(value: unknown, max: number): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const clean = value.trim();
  if (clean.length <= max) return clean;
  const end = clean.lastIndexOf(" ", max - 1);
  cut.push(clean.slice(0, 24));
  return `${clean.slice(0, end > max / 2 ? end : max - 1).trimEnd()}…`;
}
const lines = (value: unknown, max: number): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const all = value.map((item) => text(item, 200)).filter((item): item is string => !!item);
  if (all.length > max) cut.push(`${all.length} points`);
  const list = all.slice(0, max);
  return list.length ? list : undefined;
};
const picture = (value: unknown): PostPicture | undefined =>
  isObject(value) && typeof value.src === "string" && value.src.startsWith("data:image/") ? { src: value.src, subject: subjectOf(value) } : undefined;

/**
 * Checks a post file whose pictures have been read. Mistakes that only lose a little (an unknown
 * theme, a picture that couldn't be read) are fixed and reported; a slide without a title or
 * template can't be laid out, so the whole post is refused with a message saying which.
 */
export function checkPost(raw: unknown, fallbackTitle = "Post"): { post: Post; problems: string[] } {
  if (!isPostFile(raw)) throw new Error("That isn’t a post file.");
  const slides = (raw.slides as unknown[]).filter(isObject);
  if (slides.length === 0) throw new Error("The post has no slides.");
  if (slides.length > MAX_SLIDES) throw new Error(`A post can have ${MAX_SLIDES} slides at most.`);
  const problems: string[] = [];
  const title = text(raw.title, 60) ?? fallbackTitle;
  const post: Post = { id: postId(raw.id, title), title, slides: [] };
  for (const [index, slide] of slides.entries()) {
    const where = `Slide ${index + 1}`;
    cut = [];
    const template = slide.template as Slide["template"];
    if (!POST_TEMPLATES.includes(template)) throw new Error(`${where}: "template" must be one of ${POST_TEMPLATES.join(", ")}.`);
    const title = text(slide.title, 160);
    if (!title) throw new Error(`${where}: a title is needed.`);
    let theme = slide.theme as Slide["theme"];
    if (theme !== undefined && !POST_THEMES.includes(theme)) {
      problems.push(`${where}: unknown theme "${String(theme)}", the template's own was used.`);
      theme = undefined;
    }
    const note = isObject(slide.note) && text(slide.note.text, 300) ? { label: text(slide.note.label, 40), text: text(slide.note.text, 300)! } : undefined;
    const made: PostSlide = {
      template,
      theme,
      title,
      subtitle: text(slide.subtitle, 160),
      number: text(slide.number, 4),
      body: text(slide.body, 600),
      heading: text(slide.heading, 120),
      points: lines(slide.points, 8),
      ordered: slide.ordered === true || undefined,
      conclusion: text(slide.conclusion, 200),
      note,
      cta: text(slide.cta, 80),
      image: picture(slide.image),
    };
    if (template === "compare") {
      const sides = Array.isArray(slide.sides) ? slide.sides.filter(isObject) : [];
      if (sides.length !== 2) throw new Error(`${where}: "compare" needs two sides.`);
      made.sides = sides.map((side, at) => ({
        title: text(side.title, 80) ?? `${at + 1}`,
        points: lines(side.points, 6) ?? [],
        mark: side.mark === "check" || side.mark === "cross" ? side.mark : undefined,
        image: picture(side.image),
      })) as PostSlide["sides"];
    }
    for (const key of Object.keys(made) as (keyof PostSlide)[]) if (made[key] === undefined) delete made[key];
    if (cut.length) problems.push(`${where}: some text was too long and was shortened.`);
    post.slides.push(made);
  }
  return { post, problems };
}
