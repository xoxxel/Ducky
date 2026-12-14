export const SWATCHES = [
  "#ffffff",
  "#f3f0e8",
  "#d9d2c5",
  "#8e8a82",
  "#4a463f",
  "#1c1b19",
  "#121318",
  "#8eb4ff",
  "#d7b07a",
  "#e07a5f",
  "#7d9a78",
  "#d46a6a",
] as const;

export function isLight(hex: string): boolean {
  const raw = hex.replace("#", "").trim();
  if (raw.length < 6) return false;
  const r = Number.parseInt(raw.slice(0, 2), 16);
  const g = Number.parseInt(raw.slice(2, 4), 16);
  const b = Number.parseInt(raw.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return false;
  return (r * 299 + g * 587 + b * 114) / 1000 > 160;
}

export function uid(): string {
  return crypto.randomUUID();
}
