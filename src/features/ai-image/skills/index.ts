/**
 * The picture styles. A new one is a JSON file here plus its entry in `SKILLS`; where two fit a
 * design equally well, the earlier one is suggested.
 */
import { TONES, USES, type Tone, type Use } from "../context.ts";
import { PROMPT_FIELDS } from "../prompt.ts";
import characterScene from "./character-scene.json" with { type: "json" };
import plainBackdrop from "./plain-backdrop.json" with { type: "json" };
import productStudio from "./product-studio.json" with { type: "json" };
import technicalSketch from "./technical-sketch.json" with { type: "json" };

export type Skill = {
  id: string;
  version: number;
  name: string;
  description: string;
  uses: Use[];
  tones: Tone[];
  prompt: string;
};

export const SKILLS = [characterScene, productStudio, technicalSketch, plainBackdrop] as Skill[];

/** Fits everything, so it would win ties it shouldn't: used only when nothing else fits. */
const LAST_RESORT = "plain-backdrop";

export const skillById = (id: string): Skill | undefined => SKILLS.find((skill) => skill.id === id);

export function selectSkill(context: { use: Use; tone: Tone }, skills: Skill[] = SKILLS): Skill {
  const score = (skill: Skill) => (skill.uses.includes(context.use) ? 2 : 0) + (skill.tones.includes(context.tone) ? 1 : 0);
  let best: Skill | undefined;
  for (const skill of skills) {
    if (skill.id !== LAST_RESORT && score(skill) > (best ? score(best) : 0)) best = skill;
  }
  return best ?? skills.find((skill) => skill.id === LAST_RESORT) ?? skills[0]!;
}

/** What is wrong with a skill file; empty when it can be used. */
export function skillProblems(raw: unknown): string[] {
  if (!raw || typeof raw !== "object") return ["not an object"];
  const skill = raw as Record<string, unknown>;
  const problems: string[] = [];
  if (typeof skill.id !== "string" || !/^[a-z][a-z\d-]*$/.test(skill.id)) problems.push("id must be lowercase words joined by dashes");
  if (!Number.isInteger(skill.version) || (skill.version as number) < 1) problems.push("version must be 1 or more");
  for (const key of ["name", "description", "prompt"]) {
    if (typeof skill[key] !== "string" || !(skill[key] as string).trim()) problems.push(`${key} is missing`);
  }
  const listed = (key: string, allowed: readonly string[]) => {
    const value = skill[key];
    if (!Array.isArray(value) || value.length === 0 || value.some((item) => !allowed.includes(item))) {
      problems.push(`${key} must list some of: ${allowed.join(", ")}`);
    }
  };
  listed("uses", USES);
  listed("tones", TONES);
  const fields = [...String(skill.prompt ?? "").matchAll(/{{(.*?)}}/g)].map((match) => match[1]!);
  for (const field of fields) {
    if (!(PROMPT_FIELDS as readonly string[]).includes(field)) problems.push(`prompt has an unknown field {{${field}}}`);
  }
  for (const field of ["subject", "background", "composition"]) {
    if (!fields.includes(field)) problems.push(`prompt doesn't use {{${field}}}`);
  }
  return problems;
}
