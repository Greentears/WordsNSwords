// Drawing of the dungeon map: the journey (a path of dungeons), the route (rooms of the open dungeon) and the to-do line.
// Everything is drawn in code (CSS + emoji). A picture can replace each part later by dropping it in art/map/:
//   background.webp (parchment behind the path), <dungeon key>.webp (node icon), hero.webp (marker), without code changes.
import { h } from "./h";
import { t } from "../i18n";
import { artUrl, hasArt, mapArt } from "../art";
import { journey, route, todo, towerRoute, type JourneyNode, type TodoItem } from "../core/dungeonmap";
import type { DungeonStatus } from "../dungeon/manager";
import { pic } from "./icons";
import type { Dungeon } from "../dungeon/models";

/** "Continue {}: room {} of {}": the template translated, then the names (translated too) and numbers put in. */
export function fill(tpl: string, args: string[], translateArgs = true): string {
  let i = 0;
  return t(tpl).replace(/\{\}/g, () => { const a = args[i++] ?? ""; return translateArgs && isNaN(Number(a)) ? t(a) : a; });
}

/** The picture of a node: art/map/<key>, else the dungeon's background as a round thumbnail, else the number. */
function nodeFace(n: JourneyNode): Node {
  const own = mapArt(n.key);
  const src = own ?? (hasArt("backgrounds", n.key) ? artUrl("backgrounds", n.key) : null);
  if (n.state === "locked") return pic("map_locked", "🔒");
  if (src) return h("img", { class: "jn-img", src, alt: "", draggable: false });
  return n.state === "done" ? pic("map_done", "✔") : document.createTextNode(String(n.index + 1));
}

export interface MapHooks { select: (key: string) => void; heroSrc: () => string }

export function journeyMap(list: DungeonStatus[], selected: string, hooks: MapHooks): HTMLElement {
  const j = journey(list);
  const bg = mapArt("background");
  const nodes = j.nodes.flatMap((n, i) => {
    const hero = n.key === j.frontier
      ? h("img", { class: "jn-hero", src: mapArt("hero") ?? hooks.heroSrc(), alt: t("You are here"), draggable: false }) : null;
    const btn = h("button", { class: `jnode ${n.state}` + (n.key === selected ? " sel" : ""), type: "button", "data-key": n.key,
      "aria-label": `${t(n.name)}${n.why ? `. ${t(n.why)}` : n.progress ? `. ${n.progress}` : ""}`, "aria-current": n.key === selected ? "true" : null,
      onclick: () => hooks.select(n.key) },
      hero, h("span", { class: "jn-dot" }, nodeFace(n)), h("span", { class: "jn-name" }, n.name), h("span", { class: "jn-sub" }, n.progress));
    return i === 0 ? [btn] : [h("span", { class: "jn-link" + (j.nodes[i - 1].state === "done" ? " lit" : ""), "aria-hidden": "true" }), btn];
  });
  const wrap = h("div", { class: "jmap" + (bg ? " has-art" : ""), style: bg ? { backgroundImage: `url(${bg})` } : {} },
    h("div", { class: "jmap-head" }, h("b", null, t("Your journey")), h("span", { class: "muted" }, `${j.done} / ${j.total}`)),
    h("div", { class: "jpath", role: "group", "aria-label": t("Your journey") }, nodes));
  // keep the selected node in view on a narrow screen
  requestAnimationFrame(() => (wrap.querySelector(".jnode.sel") as HTMLElement | null)?.scrollIntoView?.({ inline: "center", block: "nearest" }));
  return wrap;
}

/** The short list of what is waiting. Null when nothing is (so the screen stays quiet). */
export function todoStrip(list: DungeonStatus[], missed: number, select: (key: string) => void): HTMLElement | null {
  // only the next goal is shown: the "continue" and "missed words" reminders were taken out on request
  const items: TodoItem[] = todo(list, missed).filter((it) => it.kind === "goal");
  if (!items.length) return null;
  const icon: Record<TodoItem["kind"], Node> = { continue: pic("todo_play", "▶"), review: pic("todo_book", "📖"), goal: pic("levels", "🎯") };
  return h("div", { class: "todo", role: "list", "aria-label": t("To do") },
    items.map((it) => h("button", { class: "todo-item", type: "button", role: "listitem", onclick: () => select(it.key) },
      h("span", { class: "todo-ico", "aria-hidden": "true" }, icon[it.kind]), h("span", null, fill(it.tpl, it.args)))));
}

// ------------------------------------------------------------------ the big map (a screen of its own)
import { parseLayout, layoutText, tapPercent, type WorldLayout } from "../core/worldmap";

let layoutPromise: Promise<WorldLayout | null> | null = null;
/** art/map/layout.json and its picture, once; null when either is missing (then the drawn journey is shown instead). */
function loadLayout(): Promise<WorldLayout | null> {
  layoutPromise ??= (async () => {
    try {
      const flag = await fetch("art-map.json", { cache: "no-cache" });
      if (!flag.ok || !(await flag.json()).layout) return null;
      const res = await fetch("art/map/layout.json", { cache: "no-cache" });
      if (!res.ok) return null;
      const layout = parseLayout(await res.json());
      if (!layout) return null;
      await new Promise<void>((ok, bad) => { const im = new Image(); im.onload = () => ok(); im.onerror = () => bad(new Error("no picture")); im.src = `art/map/${layout.image}`; });
      return layout;
    } catch { return null; }
  })();
  return layoutPromise;
}

let zoom = 1;
const calibrating = (): boolean => typeof location !== "undefined" && location.hash === "#mapcal";

export interface WorldHooks { back: () => void; open: (key: string) => void; select: (key: string) => void; heroSrc: () => string }

export function worldScreen(list: DungeonStatus[], initial: string, hooks: WorldHooks): HTMLElement {
  const j = journey(list);
  let selected = initial;
  const body = h("div", { class: "wm-body" });
  const info = (key: string): HTMLElement => {
    const d = list.find((x) => x.key === key)!;
    const n = j.nodes.find((x) => x.key === key);
    const line = d.completed ? t("Cleared") : d.locked ? t(d.unavailable ?? "") : d.endless ? (d.best ? t(`Best: floor ${d.best}`) : t("Not started"))
      : d.in_progress ? fill("Room {} of {}", [String(d.room + 1), String(d.total_rooms)]) : t("Not started");
    return h("div", { class: "panel wm-info" }, h("h2", null, d.name), h("p", { class: "muted" }, line),
      h("button", { class: "btn primary wide", type: "button", onclick: () => hooks.open(key) }, t("Open this dungeon")),
      n?.state === "current" ? h("p", { class: "muted small-note" }, t("You are here")) : null);
  };
  const header = h("header", { class: "top row-top" }, h("button", { class: "btn small", type: "button", onclick: hooks.back }, "‹ Back"), h("h1", null, "World map"), h("span", null));
  const infoSlot = h("div", null, info(selected));
  const draw = (layout: WorldLayout | null) => {
    if (!layout) {
      body.replaceChildren(journeyMap(list, selected, { select: (k) => { hooks.select(k); selected = k; infoSlot.replaceChildren(info(k)); draw(null); }, heroSrc: hooks.heroSrc }),
        h("p", { class: "muted small-note" }, "The map picture is not here yet. Until then this is the path of your journey."));
      return;
    }
    const cal = calibrating();
    const order = list.filter((d) => d.kind === "story" || d.endless);
    const tapped: Record<string, [number, number]> = {};
    const banner = h("p", { class: "muted small-note" });
    const out = h("textarea", { class: "wm-json", readonly: "true", rows: "8", hidden: true });
    const stage = h("div", { class: "wm-stage", style: { width: `${zoom * 100}%` } });
    const img = h("img", { class: "wm-img", src: `art/map/${layout.image}`, alt: "", draggable: false });
    stage.append(img);
    const place = (key: string, [x, y]: [number, number]) => {
      const d = list.find((q) => q.key === key);
      if (!d) return;
      const n = j.nodes.find((q) => q.key === key);
      const state = n?.state ?? (d.locked ? "locked" : d.completed ? "done" : "open");
      stage.append(h("button", { class: `wm-node ${state}` + (key === selected ? " sel" : ""), type: "button", style: { left: `${x}%`, top: `${y}%` },
        "aria-label": `${t(d.name)}${d.locked ? `. ${t(d.unavailable ?? "")}` : ""}`,
        onclick: (e: Event) => { e.stopPropagation(); if (cal) return; hooks.select(key); selected = key; draw(layout); infoSlot.replaceChildren(info(key)); } },
        key === j.frontier ? h("img", { class: "jn-hero", src: mapArt("hero") ?? hooks.heroSrc(), alt: t("You are here"), draggable: false }) : null,
        h("span", { class: "wm-dot" }, state === "locked" ? pic("map_locked", "🔒") : state === "done" ? pic("map_done", "✔") : n ? String(n.index + 1) : pic("map_tower", "🗼"))));
    };
    for (const [key, pos] of Object.entries(layout.nodes)) place(key, pos);
    if (cal) {
      let i = 0;
      const ask = () => {
        if (i >= order.length) { banner.textContent = t("All placed. Copy this into art/map/layout.json:"); out.hidden = false; out.value = layoutText(tapped, layout.image); return; }
        banner.textContent = fill("Tap where {} is ({} of {})", [order[i].name, String(i + 1), String(order.length)]);
      };
      stage.addEventListener("click", (e) => {
        if (i >= order.length) return;
        const r = stage.getBoundingClientRect();
        tapped[order[i].key] = tapPercent((e as MouseEvent).clientX, (e as MouseEvent).clientY, r);
        place(order[i].key, tapped[order[i].key]); i++; ask();
      });
      ask();
    }
    const zbtn = (label: string, aria: string, dz: number) => h("button", { class: "btn small", type: "button", "aria-label": aria,
      onclick: () => { zoom = Math.min(3, Math.max(1, zoom + dz)); stage.style.width = `${zoom * 100}%`; } }, label);
    body.replaceChildren(h("div", { class: "wm-bar" }, zbtn("−", t("Zoom out"), -0.5), zbtn("+", t("Zoom in"), 0.5)),
      h("div", { class: "wm-wrap" }, stage), ...(cal ? [banner, out] : []));
  };
  loadLayout().then(draw);
  return h("div", { class: "scroll-body stack" }, header, body, infoSlot);
}
