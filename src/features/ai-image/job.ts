/** The one picture being made. It lives outside the panel, so closing the panel doesn't stop it. */
import { create } from "zustand";
import { averageColor, cropPicture, isConfigured, readPasscode, RequestError, requestPicture, savePasscode } from "@/features/ai-image/client";
import { describeDesign, imageLayer, type PictureContext, type Target } from "@/features/ai-image/context";
import { insertPicture, targetOf, type Source } from "@/features/ai-image/insert";
import { getImage, whenDecoded } from "@/studio/images";
import { measure } from "@/studio/render";
import { useStudio } from "@/studio/store";
import type { DesignDoc } from "@/studio/types";

type Draft = { subject: string; skill: string; designId: string | null; place: string; done: boolean };
type AiImageState = {
  /** What the open panel is for; null = closed. */
  source: Source | null;
  draft: Draft;
  job: { startedAt: number; designId: string; controller: AbortController } | null;
  error: string | null;
  needsPasscode: boolean;
  configured: boolean;
};

export const useAiImage = create<AiImageState>(() => ({
  source: null,
  draft: { subject: "", skill: "auto", designId: null, place: "", done: true },
  job: null,
  error: null,
  needsPasscode: false,
  configured: true,
}));

const { getState: get, setState: set } = useAiImage;

/** Closing the editor closes the panel too, or it would reappear with the next design. */
useStudio.subscribe((state) => {
  if (!state.doc && get().source) set({ source: null });
});

export function planPicture(doc: DesignDoc, source: Source): { target: Target; context: PictureContext } {
  const target = targetOf(doc, source, measure);
  const photo = doc.background.image;
  return { target, context: describeDesign(doc, measure, target, photo ? averageColor(getImage(photo)) : null) };
}

export function openPanel(source: Source) {
  const doc = useStudio.getState().doc;
  if (!doc) return;
  void isConfigured().then((configured) => set({ configured }));
  const { draft, job } = get();
  if (job) return set({ source });

  const target = targetOf(doc, source, measure);
  const place = target.kind === "layer" ? target.id : target.kind;
  const unfinished = !draft.done && draft.designId === doc.id;
  set({ source, needsPasscode: !readPasscode() });
  if (unfinished && draft.place === place) return;
  const made = target.kind === "layer" ? imageLayer(doc, target.id)?.ai : undefined;
  const next = made ? { subject: String(made.subject ?? ""), skill: String(made.skill ?? "auto") } : unfinished ? draft : { subject: "", skill: "auto" };
  set({ draft: { subject: next.subject, skill: next.skill, designId: doc.id, place, done: false }, error: null });
}

export const closePanel = () => set({ source: null });

export const editDraft = (patch: Partial<Pick<Draft, "subject" | "skill">>) =>
  set((state) => ({ draft: { ...state.draft, ...patch, done: false } }));

export function cancelPicture() {
  get().job?.controller.abort();
  set({ job: null });
}

/** `typedPasscode` is what is in the passcode field, when it is shown. */
export async function makePicture(typedPasscode: string | null, onAdded: () => void) {
  const studio = useStudio.getState();
  const { source, job, draft } = get();
  const doc = studio.doc;
  const subject = draft.subject.trim();
  if (!doc || !source || job || !subject) return;

  const passcode = typedPasscode?.trim() || readPasscode();
  const { target, context } = planPicture(doc, source);
  const controller = new AbortController();
  set({ job: { startedAt: Date.now(), designId: doc.id, controller }, error: null });

  const fail = (message: string) => {
    set({ job: null, error: message });
    if (!get().source) studio.showToast(message);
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
      added = store.doc?.id === doc.id && insertPicture(store, target, src, { skill: made.skill, subject });
    }
    if (controller.signal.aborted) return;
    if (!added) {
      const closed = useStudio.getState().doc?.id !== doc.id;
      return fail(closed ? "The image wasn’t added, because its design was closed." : "The image wasn’t added, because its place was removed.");
    }
    set((state) => ({ job: null, draft: { ...state.draft, done: true } }));
    studio.showToast("Image added");
    onAdded();
  } catch (error) {
    if (controller.signal.aborted) return;
    const known = error instanceof RequestError ? error : null;
    if (known?.code === "bad_passcode") {
      savePasscode(null);
      set({ needsPasscode: true });
    }
    if (known?.code === "not_configured") set({ configured: false });
    fail(known?.message ?? "Couldn’t read the picture. Try again.");
  }
}
