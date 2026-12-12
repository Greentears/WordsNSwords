// The big map: a picture with the dungeons laid on it (layout.json), and the tap-to-place helper (#mapcal).
import { chromium, devices } from "playwright";
import { readFileSync } from "node:fs";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4211);
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const scr = ".screen:not([hidden])";
const picture = readFileSync(new URL("../../public/art/backgrounds/cellar.webp", import.meta.url));
const layout = { image: "world.webp", nodes: { cellar: [20, 80], forest: [45, 55], library: [70, 30] } };
await page.route("**/art-map.json", (r) => r.fulfill({ json: { layout: true } }));
await page.route("**/art/map/layout.json", (r) => r.fulfill({ json: layout }));
await page.route("**/art/map/world.webp", (r) => r.fulfill({ body: picture, contentType: "image/webp" }));

await page.goto("http://localhost:4211/");
await page.waitForSelector(".welcome input, .card");
if (await page.isVisible(".welcome")) { await page.fill(".welcome input", "Devoriah"); await page.tap(".welcome .btn.primary"); }
await page.waitForSelector(".card");
await page.tap(".tab:has-text('Dungeon')");
await page.waitForSelector(`${scr} .hero-pick`);
await page.tap(`${scr} .hero-pick >> nth=0`);
await page.waitForSelector(`${scr} .hero-panel`);
await page.tap(`${scr} button[aria-label="World map"]`);
await page.waitForSelector(`${scr} .wm-stage .wm-img`);
ok((await page.locator(`${scr} .wm-node`).count()) === 3, "the dungeons in the layout are laid on the picture");
ok((await page.locator(`${scr} .jmap`).count()) === 0, "the drawn journey is not shown when the picture is there");
const pos = await page.$eval(`${scr} .wm-node >> nth=1`, (el) => [el.style.left, el.style.top]);
ok(pos[0] === "45%" && pos[1] === "55%", "a dungeon sits at its place in % of the picture");
ok((await page.locator(`${scr} .wm-node.current .jn-hero, ${scr} .wm-node .jn-hero`).count()) === 1, "the hero stands on the current dungeon");
await page.tap(`${scr} .wm-node >> nth=1`);
ok((await page.textContent(`${scr} .wm-info`)).includes("Forest"), "tapping a dungeon on the map shows it below");
const w0 = await page.$eval(`${scr} .wm-stage`, (el) => el.getBoundingClientRect().width);
await page.tap(`${scr} button[aria-label="Zoom in"]`);
const w1 = await page.$eval(`${scr} .wm-stage`, (el) => el.getBoundingClientRect().width);
ok(w1 > w0 * 1.4, "zoom in makes the map bigger");
await page.tap(`${scr} .wm-info .btn.primary`);
await page.waitForSelector(`${scr} .chips`);
ok((await page.textContent(`${scr} .panel:has(h2)`)).includes("Forest"), "Open this dungeon goes back to it");

// the helper: #mapcal asks where each dungeon is and prints the layout
await page.goto("http://localhost:4211/#mapcal");
await page.reload();
await page.waitForSelector(".card");
await page.tap(".tab:has-text('Dungeon')");
await page.tap(`${scr} button[aria-label="World map"]`);
await page.waitForSelector(`${scr} .wm-body`);
await page.waitForSelector(`${scr} .wm-stage .wm-img`);
ok((await page.textContent(`${scr} .wm-body`)).includes("Tap where"), "the helper asks for the first dungeon");
for (let i = 0; i < 9; i++) {
  const box = await page.$eval(`${scr} .wm-stage`, (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await page.mouse.click(box.x + box.w * (0.1 + i * 0.1), box.y + box.h * 0.5);
}
const json = await page.inputValue(`${scr} .wm-json`);
const got = JSON.parse(json);
ok(Object.keys(got.nodes).length === 9 && got.nodes.cellar[1] === 50, "after the last tap the layout text appears, ready to paste");
ok(errors.length === 0, "no console errors " + errors.join("; "));
await browser.close(); server.close();
