import { loadImages } from "@/studio/images";
import { loadFonts } from "@/studio/fonts";
import { fontFaces, renderDocument } from "@/studio/render";
import type { DesignDoc } from "@/studio/types";

export async function exportPng(doc: DesignDoc, scale: number): Promise<Blob> {
  await Promise.all([loadFonts(fontFaces(doc)), loadImages(doc)]);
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

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
