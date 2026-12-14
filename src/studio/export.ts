import { whenDecoded } from "@/studio/images";
import { renderDocument } from "@/studio/render";
import type { DesignDoc } from "@/studio/types";

function sources(doc: DesignDoc): string[] {
  const list: string[] = [];
  if (doc.background.image) list.push(doc.background.image);
  for (const layer of doc.layers) {
    if (layer.type === "image" && layer.src) list.push(layer.src);
  }
  return list;
}

export async function exportPng(doc: DesignDoc, scale: number): Promise<Blob> {
  if (typeof document !== "undefined" && document.fonts?.ready) await document.fonts.ready;
  await Promise.all(sources(doc).map((src) => whenDecoded(src)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(doc.width * scale));
  canvas.height = Math.max(1, Math.round(doc.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not export");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  renderDocument(ctx, doc);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((result) => resolve(result), "image/png"));
  if (!blob) throw new Error("Could not export");
  return blob;
}

export function fileName(doc: DesignDoc, scale: number): string {
  const slug = doc.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const name = slug || "post";
  return `northline-${name}-${Math.round(doc.width * scale)}x${Math.round(doc.height * scale)}.png`;
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
