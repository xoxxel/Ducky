/** Browser side of `scripts/make-post.mjs`: fills templates, then draws them with the app's own renderer. */
import { exportPng } from "@/studio/export";
import { makeSlide } from "@/studio/kardano/make";
import type { PostSlide } from "@/studio/kardano/post-file";
import { renderThumb } from "@/studio/render";

async function base64(blob: Blob): Promise<string> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return url.slice(url.indexOf(",") + 1);
}

async function make(raw: PostSlide, scale: number, placeholders = false) {
  const { doc, problems } = await makeSlide(raw, placeholders);
  const png = await base64(await exportPng(doc, scale));
  return { doc, problems, png, thumb: renderThumb(doc) };
}

(window as unknown as { duckyMake: typeof make }).duckyMake = make;
