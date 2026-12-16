/** The one picture being made. It lives outside the panel, so closing the panel doesn't stop it. */
import { create } from "zustand";
import { averageColor, cropPicture, isConfigured, readPasscode, RequestError, requestPicture, savePasscode } from "@/features/ai-image/client";
import { applyChoices, DEFAULT_CHOICES, describeDesign, imageLayer, SHAPES, type Choices, type PictureContext, type Shape, type Target } from "@/features/ai-image/context";
import { insertPicture, targetOf } from "@/features/ai-image/insert";
import { listStyles, suggestStyle, useStyles, type Style } from "@/features/ai-image/styles";
import { spotBeside, type Bounds } from "@/studio/board";
import { getImage, whenDecoded } from "@/studio/images";
import { measure } from "@/studio/render";
import { useStudio } from "@/studio/store";
import type { DesignDoc } from "@/studio/types";

type Draft = Choices & { subject: string; skill: string; designId: string | null; place: string; done: boolean };
/** `place` is where the picture is made and stays: beside the design. */
export type Job = { startedAt: number; designId: string; subject: string; place: Bounds; context: PictureContext; cutout: boolean; controller: AbortController };
export type Notice = { kind: "ready" | "error"; text: string; designId: string };
type AiImageState = {
  open: boolean;
  draft: Draft;
  job: Job | null;
  /** How the last picture went; shown on the canvas until it is dismissed. */
  notice: Notice | null;
  /** Where a picture has just appeared, for its entrance. */
  arrived: { designId: string; place: Bounds; color: string } | null;
  error: string | null;
  needsPasscode: boolean;
  configured: boolean;
};

export const useAiImage = create<AiImageState>(() => ({
  open: false,
  draft: { subject: "", skill: "auto", ...DEFAULT_CHOICES, designId: null, place: "", done: true },
  job: null,
  notice: null,
  arrived: null,
  error: null,
  needsPasscode: false,
  configured: true,
}));

const { getState: get, setState: set } = useAiImage;

/** A picture can name a style that was removed since. */
export function styleOf(id: string, context: PictureContext): Style {
  const styles = listStyles(useStyles.getState());
  return styles.find((style) => style.id === id) ?? suggestStyle(styles, context);
}

/** Closing the editor closes the panel too, or it would reappear with the next design. */
useStudio.subscribe((state) => {
  if (!state.doc && (get().open || get().notice)) set({ open: false, notice: null, arrived: null });
});

export function planPicture(doc: DesignDoc, selectedId: string | null, choices: Choices = DEFAULT_CHOICES): { target: Target; design: PictureContext; context: PictureContext } {
  const target = targetOf(doc, selectedId, measure);
  const photo = doc.background.image;
  const design = describeDesign(doc, measure, target, photo ? averageColor(getImage(photo)) : null);
  return { target, design, context: applyChoices(design, doc, choices) };
}

export function openPanel() {
  const { doc, selectedId } = useStudio.getState();
  if (!doc) return;
  void isConfigured().then((configured) => set({ configured }));
  const { draft, job } = get();
  set({ open: true, notice: null });
  if (job) return;

  const selected = selectedId ? imageLayer(doc, selectedId) : null;
  const target = targetOf(doc, selectedId, measure);
  const place = selected?.ai ? selected.id : target.kind === "layer" ? target.id : target.kind;
  const unfinished = !draft.done && draft.designId === doc.id;
  set({ needsPasscode: !readPasscode() });
  if (unfinished && draft.place === place) return;
  const made = selected?.ai;
  const next = made
    ? {
        subject: String(made.subject ?? ""),
        skill: listStyles(useStyles.getState()).some((style) => style.id === made.skill) ? made.skill : "auto",
        color: /^(none|#[\da-f]{6})$/i.test(String(made.color)) ? String(made.color) : "auto",
        shape: Object.hasOwn(SHAPES, String(made.shape)) ? (made.shape as Shape) : ("auto" as const),
      }
    : unfinished
      ? draft
      : { subject: "", skill: "auto", ...DEFAULT_CHOICES };
  set({ draft: { subject: next.subject, skill: next.skill, color: next.color, shape: next.shape, designId: doc.id, place, done: false }, error: null });
}

export const closePanel = () => set({ open: false });
export const endArrival = () => set({ arrived: null });
export const dismissNotice = () => set({ notice: null });

export const editDraft = (patch: Partial<Pick<Draft, "subject" | "skill" | "color" | "shape">>) =>
  set((state) => ({ draft: { ...state.draft, ...patch, done: false } }));

export function cancelPicture() {
  get().job?.controller.abort();
  set({ job: null });
}

/**
 * Makes a picture. The panel closes at once and the canvas shows the progress.
 * `typedPasscode` is what is in the passcode field, when it is shown.
 */
export async function makePicture(typedPasscode: string | null) {
  const studio = useStudio.getState();
  const { job, draft } = get();
  const doc = studio.doc;
  const subject = draft.subject.trim();
  if (!doc || job || !subject) return;

  const passcode = typedPasscode?.trim() || readPasscode();
  const { context } = planPicture(doc, studio.selectedId, draft);
  const style = styleOf(draft.skill, context);
  const cutout = draft.color === "none";
  const place = spotBeside(doc, { w: context.width, h: context.height }, measure);
  const controller = new AbortController();
  studio.select(null);
  set({ open: false, notice: null, error: null, job: { startedAt: Date.now(), designId: doc.id, subject, place, context, cutout, controller } });

  const fail = (message: string, reopen = false) => {
    const here = useStudio.getState().doc?.id === doc.id;
    set({ job: null, error: message });
    if (get().open) return;
    if (!here) studio.showToast(message);
    else if (reopen) set({ open: true });
    else set({ notice: { kind: "error", text: message, designId: doc.id } });
  };
  try {
    const own = !style.builtIn || style.changed;
    const made = await requestPicture({ skill: style.id, ...(own && { look: style.prompt }), cutout, subject, context }, passcode, controller.signal);
    savePasscode(passcode);
    set({ needsPasscode: false });

    const { src, part } = await cropPicture(made, { width: place.w, height: place.h }, cutout ? null : context.mainColor);
    const spot = part ? { x: place.x + part.x * place.w, y: place.y + part.y * place.h, w: part.w * place.w, h: part.h * place.h } : place;
    await whenDecoded(src);
    if (controller.signal.aborted) return;
    const store = useStudio.getState();
    if (store.doc?.id !== doc.id) return fail("The image wasn’t added, because its design was closed.");
    const id = insertPicture(store, spot, src, {
      skill: style.id,
      subject,
      ...(draft.color !== "auto" && { color: draft.color }),
      ...(draft.shape !== "auto" && { shape: draft.shape }),
      ...(part && { cutout: true }),
    });
    // Selected, so its Place button is at hand, unless something else is being worked on.
    if (!store.selectedId) store.select(id);
    set((state) => ({
      open: false,
      job: null,
      arrived: { designId: doc.id, place: spot, color: cutout ? "var(--color-stage)" : context.mainColor },
      notice: { kind: "ready", text: cutout && !part ? "Image ready, but its background couldn’t be removed" : "Image ready", designId: doc.id },
      draft: { ...state.draft, done: true },
    }));
  } catch (error) {
    if (controller.signal.aborted) return;
    const known = error instanceof RequestError ? error : null;
    const passcodeWrong = known?.code === "bad_passcode";
    if (passcodeWrong) {
      savePasscode(null);
      set({ needsPasscode: true });
    }
    if (known?.code === "not_configured") set({ configured: false });
    fail(known?.message ?? "Couldn’t read the picture. Try again.", passcodeWrong || known?.code === "not_configured");
  }
}
