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

export function readImageFile(file: File, maxEdge = 1800): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("Could not read that image"));
    reader.onload = () => {
      const source = String(reader.result ?? "");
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
