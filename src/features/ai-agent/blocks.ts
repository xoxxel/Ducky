/**
 * Splits the assistant's message into prose and ``` blocks, so blocks can be shown as boxes with
 * a Copy button. Pure, so it runs in Node too.
 */
export type Block = { kind: "text"; text: string } | { kind: "code"; text: string; label: string };

const FENCE = /```([^\n`]*)\n([\s\S]*?)(?:\n```|$)/g;

export function splitBlocks(message: string): Block[] {
  const blocks: Block[] = [];
  let last = 0;
  for (const match of message.matchAll(FENCE)) {
    const before = message.slice(last, match.index).replace(/\n+$/, "");
    if (before.trim()) blocks.push({ kind: "text", text: before });
    const text = match[2]!.replace(/\n+$/, "");
    if (text.trim()) blocks.push({ kind: "code", text, label: match[1]!.trim() });
    last = match.index! + match[0].length;
  }
  const rest = message.slice(last).replace(/^\n+/, "");
  if (rest.trim()) blocks.push({ kind: "text", text: rest });
  return blocks;
}

/** The message without the ``` fences, for "copy all". */
export function plainText(message: string): string {
  return splitBlocks(message)
    .map((block) => block.text)
    .join("\n\n");
}
