export const FONT_FAMILIES = [
  {
    name: "Satoshi",
    script: "Latin",
    style: "Variable sans",
    sample: "Aa Bb 123",
    weights: [300, 400, 500, 600, 700, 800, 900],
    defaultWeight: 400,
  },
  {
    name: "Oddval",
    script: "Latin",
    style: "Display",
    sample: "The quick fox",
    weights: [600],
    defaultWeight: 600,
  },
  {
    name: "IRANSans",
    script: "Persian",
    style: "Variable sans",
    sample: "سلام دنیا ۱۲۳",
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000],
    defaultWeight: 400,
  },
  {
    name: "Morabba",
    script: "Persian",
    style: "Display",
    sample: "سلام دنیا",
    weights: [400, 500, 600, 700],
    defaultWeight: 400,
  },
] as const;

export type FontName = (typeof FONT_FAMILIES)[number]["name"];

export function fontOptionFor(font: FontName) {
  return FONT_FAMILIES.find((option) => option.name === font) ?? FONT_FAMILIES[0];
}
