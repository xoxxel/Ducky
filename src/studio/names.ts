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

/** Slides named "01 …", "02 …" stay in that order, even after one of them is edited; other folders stay newest first. */
export function inSlideOrder<T extends { title: string }>(list: T[]): T[] {
  if (list.length < 2 || !list.every((project) => /^\d+\s/.test(project.title))) return list;
  return [...list].sort((a, b) => a.title.localeCompare(b.title, "en", { numeric: true }));
}

/** Names for a folder's pictures: `01-cover.png`, `02-…`, numbered in order and never repeated. */
export function imageFileNames(titles: string[], extension: string): string[] {
  const width = Math.max(2, String(titles.length).length);
  return titles.map((title, index) => {
    const number = String(index + 1).padStart(width, "0");
    const name = slug(title.replace(/^\d+\s+/, ""), "design");
    return `${number}-${name}.${extension}`;
  });
}
