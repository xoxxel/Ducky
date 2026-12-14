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

export function tintSvgSource(src: string, color?: string): string {
  if (!color || !/^#[\da-f]{6}$/i.test(color) || !/^data:image\/svg\+xml[;,]/i.test(src)) return src;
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

  const preservesPaint = (paint: string) => {
    const normalized = paint.trim().toLowerCase().replace(/\s+/g, "");
    return normalized === "none" || normalized.startsWith("url(") || normalized === "white" || normalized === "#fff" || normalized === "#ffffff" || /^rgba?\(255,255,255(?:,[^)]+)?\)$/.test(normalized);
  };
  const recolorDeclarations = (style: string) => style.replace(
    /(fill|stroke)\s*:\s*([^;{}!]+)(\s*!important)?/gi,
    (_declaration, property: string, existing: string, important = "") =>
      preservesPaint(existing) ? `${property}: ${existing.trim()}${important}` : `${property}: ${color}${important}`,
  );
  const recolorAttribute = (attribute: string) => attribute.replace(
    /\b(fill|stroke)\s*=\s*(["'])(.*?)\2/gi,
    (match, property: string, quote: string, existing: string) =>
      preservesPaint(existing) ? match : `${property}=${quote}${color}${quote}`,
  );
  svg = svg.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)/gi, (_match, opening: string, style: string, closing: string) =>
    `${opening}${recolorDeclarations(style)}${closing}`,
  );
  let rootFound = false;
  svg = svg.replace(/<([a-z][\w:-]*)(\s[^<>]*?)?>/gi, (tag, name: string, attributes = "") => {
    if (name.toLowerCase() === "style") return tag;
    let nextAttributes = recolorAttribute(attributes);
    if (name.toLowerCase() === "svg") {
      rootFound = true;
      if (!/\bfill\s*=/i.test(nextAttributes)) nextAttributes += ` fill="${color}"`;
    }
    nextAttributes = nextAttributes.replace(/\bstyle\s*=\s*(["'])(.*?)\1/i, (_match, quote: string, style: string) =>
      `style=${quote}${recolorDeclarations(style)}${quote}`,
    );
    return `<${name}${nextAttributes}>`;
  });
  if (!rootFound) return src;
  const bytes = new TextEncoder().encode(svg);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `data:image/svg+xml;base64,${btoa(binary)}`;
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
