import { loadImages } from "@/studio/images";
import { loadFonts } from "@/studio/fonts";
import { fontFaces, renderDocument } from "@/studio/render";
import type { DesignDoc } from "@/studio/types";

export type ImageFormat = "png" | "jpg";

export const IMAGE_MIME: Record<ImageFormat, string> = { png: "image/png", jpg: "image/jpeg" };

export function exportPng(doc: DesignDoc, scale: number): Promise<Blob> {
  return exportImage(doc, scale, "png");
}

/** Draws a design as a PNG or JPG. JPG has no transparency, so it gets a white base first. */
export async function exportImage(doc: DesignDoc, scale: number, format: ImageFormat): Promise<Blob> {
  await Promise.all([loadFonts(fontFaces(doc)), loadImages(doc)]);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(doc.width * scale));
  canvas.height = Math.max(1, Math.round(doc.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not export");
  if (format === "jpg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  renderDocument(ctx, doc);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((result) => resolve(result), IMAGE_MIME[format], format === "jpg" ? 0.92 : undefined));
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
