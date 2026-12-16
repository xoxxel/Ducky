/**
 * The styles offered on this device: the built-in ones, without those the user removed and with
 * their changes, and the user's own. A style of the user is only a name and a text.
 */
import { create } from "zustand";
import { selectSkill, SKILLS, skillById, type Skill } from "./skills/index.ts";

/** `id` is that of a built-in style when it replaces one. */
export type OwnStyle = { id: string; name: string; prompt: string };
export type Saved = { own: OwnStyle[]; removed: string[] };
export type Style = { id: string; name: string; description: string; prompt: string; builtIn: boolean; changed: boolean };

export const MAX_NAME = 40;
export const MAX_PROMPT = 1500;
const KEY = "ducky.ai.styles";

export function readSaved(raw: string | null): Saved {
  try {
    const value = JSON.parse(raw ?? "null") as Partial<Saved> | null;
    const own = (Array.isArray(value?.own) ? value.own : []).filter(
      (style) => [style?.id, style?.name, style?.prompt].every((part) => typeof part === "string" && part.trim()) && style.prompt.length <= MAX_PROMPT,
    );
    return { own, removed: (Array.isArray(value?.removed) ? value.removed : []).filter((id) => typeof id === "string") };
  } catch {
    return { own: [], removed: [] };
  }
}

/** The user's own first, the latest in front. */
export function listStyles({ own, removed }: Saved): Style[] {
  const mine = own.filter((style) => !skillById(style.id)).map((style) => ({ ...style, description: style.prompt, builtIn: false, changed: false }));
  const builtIn = SKILLS.filter((skill) => !removed.includes(skill.id)).map(({ id, name, description, prompt }) => {
    const change = own.find((style) => style.id === id);
    return { id, name, description, prompt, ...change, builtIn: true, changed: !!change };
  });
  return [...mine, ...builtIn];
}

/** Auto only suggests built-in styles that are still there: the user's own don't say what they suit. */
export function suggestStyle(styles: Style[], context: Parameters<typeof selectSkill>[0]): Style {
  const left = SKILLS.filter((skill: Skill) => styles.some((style) => style.id === skill.id));
  const { id } = selectSkill(context, left.length ? left : SKILLS);
  return styles.find((style) => style.id === id) ?? listStyles({ own: [], removed: [] }).find((style) => style.id === id)!;
}

function stored(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export const useStyles = create<Saved>(() => readSaved(stored()));

function save(change: (saved: Saved) => Saved) {
  const next = change(useStyles.getState());
  useStyles.setState(next);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: kept until the page is closed */
  }
}

export function saveStyle(style: OwnStyle) {
  save(({ own, removed }) => {
    const known = own.some((item) => item.id === style.id);
    return { removed, own: known ? own.map((item) => (item.id === style.id ? style : item)) : [style, ...own] };
  });
}

/** A built-in style can be brought back with `restoreStyles`; one of the user is gone. */
export function removeStyle(id: string) {
  save(({ own, removed }) => ({ own: own.filter((style) => style.id !== id), removed: skillById(id) ? [...new Set([...removed, id])] : removed }));
}

/** Drops the user's change to a built-in style. */
export const resetStyle = (id: string) => save(({ own, removed }) => ({ removed, own: own.filter((style) => style.id !== id) }));
export const restoreStyles = () => save(({ own }) => ({ own, removed: [] }));
