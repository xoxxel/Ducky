/** File-name-safe version of a title. Keeps letters of every script, so Persian titles survive. */
export function slug(text: string, fallback = "design"): string {
  return (
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/, "") || fallback
  );
}

/** Name of an exported picture, e.g. `ducky-summer-sale-1080x1350.png`. */
export function exportFileName(doc: { title: string; width: number; height: number }, scale: number): string {
  return `ducky-${slug(doc.title, "post")}-${Math.round(doc.width * scale)}x${Math.round(doc.height * scale)}.png`;
}
