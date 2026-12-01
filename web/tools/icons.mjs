// Generates the PNG icons from the artwork in tools/app-icon-tile.png (the framed "WS" tile, rounded corners transparent;
// cut from the original image app-icon-original.png). Needs sharp.
import sharp from "sharp";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const TILE = fileURLToPath(new URL("./app-icon-tile.png", import.meta.url));
const BACKGROUND = { r: 42, g: 31, b: 23, alpha: 1 };      // the dark frame colour, so the corners of the icon blend in

/** `fill` = how much of the icon's width the tile covers (the maskable one keeps it inside Android's safe zone). */
async function icon(size, fill) {
  const tile = await sharp(TILE).resize({ width: Math.round(size * fill), kernel: "lanczos3" }).toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: BACKGROUND } })
    .composite([{ input: tile, gravity: "centre" }]).png();
}

export async function makeIcons(outDir) {
  mkdirSync(outDir, { recursive: true });
  await (await icon(192, 0.93)).toFile(`${outDir}/icon-192.png`);
  await (await icon(512, 0.93)).toFile(`${outDir}/icon-512.png`);
  await (await icon(512, 0.7)).toFile(`${outDir}/icon-maskable-512.png`);
  await (await icon(180, 0.93)).toFile(`${outDir}/apple-touch-icon.png`);
}
