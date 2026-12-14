import { createContext, useContext } from "react";

export type ImageTarget = "layer" | "background" | "replace" | "block";

export const ImageRequestContext = createContext<(target: ImageTarget) => void>(() => {});

export function useImageRequest() {
  return useContext(ImageRequestContext);
}
