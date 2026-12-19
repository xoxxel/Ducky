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
  /** Lies beside the design: shown in the editor, left out of exports (see board.ts). */
  loose?: boolean;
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
  /** Writing direction; when missing it follows the first letter of each paragraph. */
  dir?: "rtl" | "ltr";
  /** Moves the glyphs down by this share of the size, for fonts that sit high in a pill. */
  shiftY?: number;
  /** A bullet or number before a right-to-left paragraph; wrapped lines align with the text, not with it. */
  marker?: { text: string; color: string };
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
  /** Makes the layer a frame of this height: the picture fills it and is cut off at its edges. */
  height?: number;
  radius: number;
  tint?: string;
  /**
   * SVG only. "original" draws the artwork as it is; "single" (and older layers
   * without the field) repaints every fill and stroke with `tint`.
   */
  svgColors?: "original" | "single";
  /** SVG only: stroke width set on the root <svg> (line icons). */
  strokeWidth?: number;
  /** Set when the image came from the icon library. */
  icon?: string;
  /** Set when the picture was made with AI, so it can be made again. */
  ai?: { skill: string; subject: string; color?: string; shape?: string; /** Its background was removed. */ cutout?: boolean };
};

export type ChildLayer = TextLayer | ShapeLayer | ImageLayer;

export type GroupDirection = "column" | "row";
export type GroupAlign = "start" | "center" | "end";

/** A block: an auto-layout container that stacks its items and moves them together. */
export type GroupLayer = LayerBase & {
  type: "group";
  direction: GroupDirection;
  align: GroupAlign;
  gap: number;
  padding: number;
  fill: string | null;
  radius: number;
  /** Optional border (older blocks don't have it). */
  strokeWidth?: number;
  stroke?: string;
  children: ChildLayer[];
};

export type Layer = ChildLayer | GroupLayer;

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
  /** Folder in the projects library; missing/null = not in a folder. */
  folderId?: string | null;
  createdAt: number;
  updatedAt: number;
};

export type ProjectRecord = DesignDoc & { thumb: string };

export type Folder = {
  id: string;
  name: string;
  createdAt: number;
  /** A design in the folder whose picture is the folder's cover; missing = the first designs side by side. */
  coverId?: string | null;
};

/** A saved, reusable piece (an element, a block or an uploaded SVG), shared by all designs. */
export type LibraryItem = {
  id: string;
  name: string;
  /** The saved layer, positioned at the origin. */
  layer: Layer;
  /** min(width, height) of the design it was saved from, to rescale it for other sizes. */
  unit: number;
  thumb: string;
  createdAt: number;
};

export type Size = { w: number; h: number };
export type Point = { x: number; y: number };

export type AlignEdge = "left" | "center" | "right" | "top" | "middle" | "bottom";
export type HandleId = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "rotate";
