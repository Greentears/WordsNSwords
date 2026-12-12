// The big map picture: art/map/world.webp with art/map/layout.json saying where each dungeon sits on it (in % of the picture).
//   { "image": "world.webp", "nodes": { "cellar": [12.5, 80], "forest": [30, 62], ... } }
// The path between the dungeons is part of the picture itself; the game only lays the buttons on top.
export interface WorldLayout { image: string; nodes: Record<string, [number, number]> }

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The layout file checked; null when it is not usable. Coordinates are kept inside the picture (0..100). */
export function parseLayout(data: unknown): WorldLayout | null {
  if (typeof data !== "object" || data === null) return null;
  const d = data as Record<string, unknown>;
  const image = typeof d.image === "string" && /^[\w.-]+\.(webp|png|jpg|jpeg)$/i.test(d.image) ? d.image : "world.webp";
  if (typeof d.nodes !== "object" || d.nodes === null) return null;
  const nodes: Record<string, [number, number]> = {};
  for (const [key, v] of Object.entries(d.nodes as Record<string, unknown>)) {
    if (Array.isArray(v) && v.length === 2 && num(v[0]) && num(v[1])) nodes[key] = [Math.min(100, Math.max(0, v[0])), Math.min(100, Math.max(0, v[1]))];
  }
  return Object.keys(nodes).length ? { image, nodes } : null;
}

/** A tap at (x, y) inside a box of the given size and position, as % of that box (one decimal). */
export function tapPercent(x: number, y: number, box: { left: number; top: number; width: number; height: number }): [number, number] {
  const p = (v: number, size: number) => Math.round(Math.min(100, Math.max(0, (v / (size || 1)) * 100)) * 10) / 10;
  return [p(x - box.left, box.width), p(y - box.top, box.height)];
}

/** The layout file text for the dungeons tapped so far (what the player pastes into art/map/layout.json). */
export const layoutText = (nodes: Record<string, [number, number]>, image = "world.webp"): string =>
  JSON.stringify({ image, nodes }, null, 1).replace(/\[\n\s+([\d.]+),\n\s+([\d.]+)\n\s+\]/g, "[$1, $2]");
