/** The one picture being made. It lives outside the panel, so closing the panel doesn't stop it. */
import { create } from "zustand";
import { averageColor, cropPicture, isConfigured, readPasscode, RequestError, requestPicture, savePasscode } from "@/features/ai-image/client";
import { describeDesign, imageLayer, type PictureContext, type Target } from "@/features/ai-image/context";
import { insertPicture, targetOf } from "@/features/ai-image/insert";
import { getImage, whenDecoded } from "@/studio/images";
import { measure } from "@/studio/render";
import { useStudio } from "@/studio/store";
import type { DesignDoc } from "@/studio/types";

type Draft = { subject: string; skill: string; designId: string | null; place: string; done: boolean };
export type Job = { startedAt: number; designId: string; target: Target; context: PictureContext; controller: AbortController };
export type Notice = { kind: "ready" | "error"; text: string; designId: string };
type AiImageState = {
  open: boolean;
  draft: Draft;
  job: Job | null;
  /** How the last picture went; shown on the canvas until it is dismissed. */
  notice: Notice | null;
  error: string | null;
  needsPasscode: boolean;
  configured: boolean;
};

export const useAiImage = create<AiImageState>(() => ({
  open: false,
  draft: { subject: "", skill: "auto", designId: null, place: "", done: true },
  job: null,
  notice: null,
  error: null,
  needsPasscode: false,
  configured: true,
}));

const { getState: get, setState: set } = useAiImage;

/** Closing the editor closes the panel too, or it would reappear with the next design. */
useStudio.subscribe((state) => {
  if (!state.doc && (get().open || get().notice)) set({ open: false, notice: null });
});

/** Called right before the design changes, so the canvas can fade from the old drawing to the new one. */
let beforeInsert: (() => void) | null = null;
export function onBeforeInsert(callback: () => void): () => void {
  beforeInsert = callback;
  return () => {
    if (beforeInsert === callback) beforeInsert = null;
  };
}

export function planPicture(doc: DesignDoc, selectedId: string | null): { target: Target; context: PictureContext } {
  const target = targetOf(doc, selectedId, measure);
  const photo = doc.background.image;
  return { target, context: describeDesign(doc, measure, target, photo ? averageColor(getImage(photo)) : null) };
}

export function openPanel() {
  const { doc, selectedId } = useStudio.getState();
  if (!doc) return;
  void isConfigured().then((configured) => set({ configured }));
  const { draft, job } = get();
  set({ open: true, notice: null });
  if (job) return;

  const target = targetOf(doc, selectedId, measure);
  const place = target.kind === "layer" ? target.id : target.kind;
  const unfinished = !draft.done && draft.designId === doc.id;
  set({ needsPasscode: !readPasscode() });
  if (unfinished && draft.place === place) return;
  const made = target.kind === "layer" ? imageLayer(doc, target.id)?.ai : undefined;
  const next = made ? { subject: String(made.subject ?? ""), skill: String(made.skill ?? "auto") } : unfinished ? draft : { subject: "", skill: "auto" };
  set({ draft: { subject: next.subject, skill: next.skill, designId: doc.id, place, done: false }, error: null });
}

export const closePanel = () => set({ open: false });
export const dismissNotice = () => set({ notice: null });

export const editDraft = (patch: Partial<Pick<Draft, "subject" | "skill">>) =>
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
  const { target, context } = planPicture(doc, studio.selectedId);
  const controller = new AbortController();
  // Handles around the empty slot would sit on top of the progress.
  if (target.kind === "canvas") studio.select(null);
  set({ open: false, notice: null, error: null, job: { startedAt: Date.now(), designId: doc.id, target, context, controller } });

  const fail = (message: string, reopen = false) => {
    const here = useStudio.getState().doc?.id === doc.id;
    set({ job: null, error: message });
    if (get().open) return;
    if (!here) studio.showToast(message);
    else if (reopen) set({ open: true });
    else set({ notice: { kind: "error", text: message, designId: doc.id } });
  };
  try {
    const made = await requestPicture({ skill: draft.skill, subject, context }, passcode, controller.signal);
    savePasscode(passcode);
    set({ needsPasscode: false });

    // The design may have been resized meanwhile, so its place is measured again.
    const current = useStudio.getState().doc;
    const layer = current && target.kind === "layer" ? imageLayer(current, target.id) : null;
    const box = layer ? measure(layer) : { w: current?.width ?? 0, h: current?.height ?? 0 };
    let added = false;
    if (current?.id === doc.id && (target.kind !== "layer" || layer)) {
      const src = await cropPicture(made.picture, { width: box.w, height: box.h }, context.mainColor);
      await whenDecoded(src);
      if (controller.signal.aborted) return;
      const store = useStudio.getState();
      if (store.doc?.id === doc.id) {
        beforeInsert?.();
        added = insertPicture(store, target, src, { skill: made.skill, subject });
      }
    }
    if (controller.signal.aborted) return;
    if (!added) {
      const closed = useStudio.getState().doc?.id !== doc.id;
      return fail(closed ? "The image wasn’t added, because its design was closed." : "The image wasn’t added, because its place was removed.");
    }
    set((state) => ({
      open: false,
      job: null,
      notice: { kind: "ready", text: "Image ready", designId: doc.id },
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
