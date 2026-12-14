export type Format = {
  id: string;
  name: string;
  network: string;
  w: number;
  h: number;
};

export const FORMATS: Format[] = [
  { id: "ig-square", name: "Square post", network: "Instagram", w: 1080, h: 1080 },
  { id: "ig-portrait", name: "Portrait post", network: "Instagram", w: 1080, h: 1350 },
  { id: "ig-story", name: "Story / Reel", network: "Instagram", w: 1080, h: 1920 },
  { id: "ig-landscape", name: "Landscape post", network: "Instagram", w: 1080, h: 566 },
  { id: "li-square", name: "Square post", network: "LinkedIn", w: 1200, h: 1200 },
  { id: "li-link", name: "Link card", network: "LinkedIn", w: 1200, h: 627 },
  { id: "x-post", name: "Post image", network: "X", w: 1600, h: 900 },
  { id: "pin", name: "Pin", network: "Pinterest", w: 1000, h: 1500 },
  { id: "yt-thumb", name: "Thumbnail", network: "YouTube", w: 1280, h: 720 },
  { id: "fb-cover", name: "Cover", network: "Facebook", w: 1640, h: 624 },
];

export function formatById(id: string): Format {
  return FORMATS.find((item) => item.id === id) ?? FORMATS[0];
}
