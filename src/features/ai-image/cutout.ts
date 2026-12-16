/** Removes the flat color a picture was made on. Works on raw RGBA pixels, in place; pure. */

export type Trim = { x: number; y: number; w: number; h: number };
type Color = [number, number, number];

const clamp = (value: number) => Math.min(1, Math.max(0, value));

function edgeColor(data: Uint8ClampedArray, width: number, height: number): Color {
  const channels: [number[], number[], number[]] = [[], [], []];
  const take = (x: number, y: number) => {
    const at = (y * width + x) * 4;
    for (const channel of [0, 1, 2] as const) channels[channel].push(data[at + channel]!);
  };
  for (let x = 0; x < width; x++) [0, height - 1].forEach((y) => take(x, y));
  for (let y = 0; y < height; y++) [0, width - 1].forEach((x) => take(x, y));
  return channels.map((list) => list.sort((a, b) => a - b)[list.length >> 1]!) as Color;
}

/**
 * Green and magenta are measured by how far they stick out from the other channels. That also reads
 * smoke, glass, soft edges and shadows as partly see-through, and takes the colored glow off edges.
 */
function removeKey(data: Uint8ClampedArray, key: Color, magenta: boolean) {
  const excess = (r: number, g: number, b: number) => (magenta ? Math.min(r, b) - g : g - Math.max(r, b));
  const full = excess(...key);
  for (let at = 0; at < data.length; at += 4) {
    const color: Color = [data[at]!, data[at + 1]!, data[at + 2]!];
    const alpha = 1 - clamp((excess(...color) / full - 0.06) / 0.68);
    if (alpha === 0) {
      data.fill(0, at, at + 4);
      continue;
    }
    if (alpha < 1) for (const channel of [0, 1, 2] as const) color[channel] = clamp((color[channel] - (1 - alpha) * key[channel]) / alpha / 255) * 255;
    const left = Math.max(0, excess(...color));
    data[at] = color[0] - (magenta ? left : 0);
    data[at + 1] = color[1] - (magenta ? 0 : left);
    data[at + 2] = color[2] - (magenta ? left : 0);
    data[at + 3] = Math.round(alpha * 255);
  }
}

/** For any other flat color: only what is connected to the edges goes, so the same color inside the subject stays. */
function removeFromEdges(data: Uint8ClampedArray, width: number, height: number, key: Color) {
  const [clear, solid] = [34, 80];
  const distance = (pixel: number) => Math.hypot(...([0, 1, 2] as const).map((channel) => data[pixel * 4 + channel]! - key[channel]));
  const seen = new Uint8Array(width * height);
  const queue: number[] = [];
  const visit = (pixel: number) => {
    if (seen[pixel]) return;
    seen[pixel] = 1;
    const far = distance(pixel);
    if (far < solid) data[pixel * 4 + 3] = Math.round(clamp((far - clear) / (solid - clear)) * 255);
    if (far < clear) queue.push(pixel);
  };
  for (let x = 0; x < width; x++) [x, (height - 1) * width + x].forEach(visit);
  for (let y = 0; y < height; y++) [y * width, y * width + width - 1].forEach(visit);
  while (queue.length) {
    const pixel = queue.pop()!;
    const x = pixel % width;
    if (x > 0) visit(pixel - 1);
    if (x < width - 1) visit(pixel + 1);
    if (pixel >= width) visit(pixel - width);
    if (pixel < width * (height - 1)) visit(pixel + width);
  }
}

/** Where the subject is afterwards, or null when there was no plain background to remove. */
export function cutOut(data: Uint8ClampedArray, width: number, height: number): Trim | null {
  const clearShare = () => {
    let count = 0;
    for (let at = 3; at < data.length; at += 4) if (data[at]! < 16) count++;
    return count / (width * height);
  };
  // Some services already answer with a transparent picture.
  if (clearShare() < 0.02) {
    const key = edgeColor(data, width, height);
    const [r, g, b] = key;
    const green = g - Math.max(r, b);
    const magenta = Math.min(r, b) - g;
    if (Math.max(green, magenta) >= 70) removeKey(data, key, magenta > green);
    else removeFromEdges(data, width, height, key);
  }
  const share = clearShare();
  if (share < 0.05 || share > 0.995) return null;

  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! < 24) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}
