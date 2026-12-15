import type { DesignDoc, ImageLayer, Layer } from "@/studio/types";

const cache = new Map<string, HTMLImageElement>();
const listeners = new Set<() => void>();

export function onAssets(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify() {
  for (const listener of listeners) listener();
}

export function getImage(src: string): HTMLImageElement | null {
  if (typeof window === "undefined") return null;
  let image = cache.get(src);
  if (!image) {
    image = new Image();
    image.onload = () => notify();
    image.onerror = () => notify();
    image.src = src;
    cache.set(src, image);
  }
  return image;
}

export function whenDecoded(src: string): Promise<void> {
  const image = getImage(src);
  if (!image) return Promise.resolve();
  if (image.complete) return Promise.resolve();
  if (typeof image.decode === "function") {
    return image.decode().then(
      () => undefined,
      () => undefined,
    );
  }
  return new Promise((resolve) => {
    image.addEventListener("load", () => resolve(), { once: true });
    image.addEventListener("error", () => resolve(), { once: true });
  });
}

export function isSvgSource(src: string): boolean {
  return /^data:image\/svg\+xml[;,]/i.test(src);
}

const styled = new Map<string, string>();

/** Recolors (and optionally re-strokes) an SVG data URL; results are memoized. */
export function tintSvgSource(src: string, color?: string, strokeWidth?: number): string {
  if (!color || !/^#[\da-f]{6}$/i.test(color) || !/^data:image\/svg\+xml[;,]/i.test(src)) return src;
  const memoKey = `${color}|${strokeWidth ?? ""}|${src}`;
  const memo = styled.get(memoKey);
  if (memo) return memo;
  const result = styleSvg(src, color, strokeWidth);
  if (styled.size > 300) styled.clear();
  styled.set(memoKey, result);
  return result;
}

function styleSvg(src: string, color: string, strokeWidth?: number): string {
  const comma = src.indexOf(",");
  if (comma < 0) return src;
  const metadata = src.slice(0, comma);
  const payload = src.slice(comma + 1);
  let svg: string;
  try {
    if (/;base64/i.test(metadata)) {
      const binary = atob(payload);
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      svg = new TextDecoder().decode(bytes);
    } else {
      svg = decodeURIComponent(payload);
    }
  } catch {
    return src;
  }

  const recolorAttribute = (attribute: string) => attribute.replace(
    /\b(fill|stroke)\s*=\s*(["'])(.*?)\2/gi,
    (match, property: string, quote: string, existing: string) =>
      existing.trim().toLowerCase() === "none" || existing.trim().startsWith("url(")
        ? match
        : `${property}=${quote}${color}${quote}`,
  );
  let rootFound = false;
  svg = svg.replace(/<([a-z][\w:-]*)(\s[^<>]*?)?>/gi, (tag, name: string, attributes = "") => {
    if (name.toLowerCase() === "style") return tag;
    let nextAttributes = recolorAttribute(attributes);
    if (name.toLowerCase() === "svg") {
      rootFound = true;
      if (!/\bfill\s*=/i.test(nextAttributes)) nextAttributes += ` fill="${color}"`;
      if (strokeWidth !== undefined && Number.isFinite(strokeWidth)) {
        nextAttributes = nextAttributes.replace(/\sstroke-width\s*=\s*(["']).*?\1/i, "") + ` stroke-width="${strokeWidth}"`;
      }
    }
    nextAttributes = nextAttributes.replace(/\bstyle\s*=\s*(["'])(.*?)\1/i, (_match, quote: string, style: string) => {
      const nextStyle = style.replace(/(fill|stroke)\s*:\s*([^;!]+)(\s*!important)?/gi, (_declaration, property: string, existing: string, important = "") =>
        existing.trim().toLowerCase() === "none" || existing.trim().startsWith("url(")
          ? `${property}: ${existing}${important}`
          : `${property}: ${color}${important}`,
      );
      return `style=${quote}${nextStyle}${quote}`;
    });
    return `<${name}${nextAttributes}>`;
  });
  if (!rootFound) return src;
  // Colors can also come from <style> blocks (e.g. `.a{fill:#2f9e44}` from design tools).
  svg = svg.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_match, open: string, css: string, close: string) =>
    open + css.replace(/\b(fill|stroke)\s*:\s*([^;}!]+)(\s*!important)?/gi, (declaration, property: string, existing: string, important = "") =>
      existing.trim().toLowerCase() === "none" || existing.trim().startsWith("url(")
        ? declaration
        : `${property}:${color}${important}`,
    ) + close);
  const bytes = new TextEncoder().encode(svg);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}

/** The picture actually drawn for a layer: recolored, unless it keeps its original colors. */
export function paintedSource(layer: ImageLayer): string {
  return layer.svgColors === "original" ? layer.src : tintSvgSource(layer.src, layer.tint ?? "#202124", layer.strokeWidth);
}

/**
 * Every picture a design needs before it can be drawn in full: the background, images inside
 * blocks, and both versions of a recolored SVG (the original is used to measure it).
 */
export function imageSources(doc: Pick<DesignDoc, "background" | "layers">): string[] {
  const list = new Set<string>();
  if (doc.background.image) list.add(doc.background.image);
  const visit = (layer: Layer) => {
    if (layer.type === "group") layer.children.forEach(visit);
    else if (layer.type === "image" && layer.src) list.add(layer.src).add(paintedSource(layer));
  };
  doc.layers.forEach(visit);
  return [...list];
}

/** Resolves once every picture in a design can be drawn (or has failed to load). */
export async function loadImages(doc: Pick<DesignDoc, "background" | "layers">): Promise<void> {
  await Promise.all(imageSources(doc).map((src) => whenDecoded(src)));
}

export function readImageFile(file: File, maxEdge = 1800): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("Could not read that image"));
    reader.onload = () => {
      const source = String(reader.result ?? "");
      if (file.type.toLowerCase() === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg")) {
        resolve(source);
        return;
      }
      const image = new Image();
      image.onload = () => {
        const edge = Math.max(image.width, image.height) || 1;
        const scale = Math.min(1, maxEdge / edge);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Could not read that image"));
          return;
        }
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        const png = file.type === "image/png" || file.type === "image/webp";
        resolve(png ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.88));
      };
      image.onerror = () => reject(new Error("Could not read that image"));
      image.src = source;
    };
    reader.readAsDataURL(file);
  });
}

/** Wraps a 24×24 line icon (inner markup) in a standalone SVG data URL. */
export function iconDataUrl(inner: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" color="#202124">${inner.replaceAll("currentColor", "#202124")}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
