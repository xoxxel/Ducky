import type { FontName } from "@/studio/fonts";

export type Align = "left" | "center" | "right";
export type { FontName };
export type ShapeKind = "rect" | "ellipse" | "line";

export type LayerBase = {
  id: string;
  name: string;
  x: number;
  y: number;
  rotation: number;
  opacity: number;
  locked: boolean;
  hidden: boolean;
  shadow: boolean;
};

export type TextLayer = LayerBase & {
  type: "text";
  text: string;
  font: FontName;
  weight: number;
  size: number;
  lineHeight: number;
  letterSpacing: number;
  align: Align;
  color: string;
  bg: string | null;
  padX: number;
  padY: number;
  radius: number;
  strokeWidth: number;
  stroke: string;
  fixedWidth: boolean;
  maxWidth: number;
};

export type ShapeLayer = LayerBase & {
  type: "shape";
  shape: ShapeKind;
  width: number;
  height: number;
  radius: number;
  fill: string | null;
  strokeWidth: number;
  stroke: string;
};

export type ImageLayer = LayerBase & {
  type: "image";
  src: string;
  width: number;
  radius: number;
  tint?: string;
};

export type Layer = TextLayer | ShapeLayer | ImageLayer;

export type Background = {
  kind: "solid" | "blend";
  color: string;
  color2: string;
  angle: number;
  image: string | null;
  dim: number;
};

export type DesignDoc = {
  version: 1;
  id: string;
  title: string;
  width: number;
  height: number;
  formatId: string;
  background: Background;
  layers: Layer[];
  createdAt: number;
  updatedAt: number;
};

export type ProjectRecord = DesignDoc & { thumb: string };

export type Size = { w: number; h: number };
export type Point = { x: number; y: number };

export type AlignEdge = "left" | "center" | "right" | "top" | "middle" | "bottom";
export type HandleId = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "rotate";
