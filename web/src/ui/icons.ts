// Small pictures in place of emoji. The emoji stays when a picture is missing, so art can be added a little at a time.
import { h } from "./h";
import { artUrl, hasArt, type ArtKind } from "../art";

/** The picture `name` (an emoji `fallback` when there is none). Put the label after it as a text starting with a space. */
export function pic(name: string, fallback: string, kind: ArtKind = "icons"): Node {
  return hasArt(kind, name)
    ? h("img", { class: "icon-img", src: artUrl(kind, name), alt: "", "aria-hidden": "true", draggable: false })
    : document.createTextNode(fallback);
}

/** The picture alone, or nothing when there is none (for decoration that has no emoji to fall back on). */
export function picIf(name: string, cls = "icon-big", kind: ArtKind = "icons"): Node | null {
  return hasArt(kind, name) ? h("img", { class: `icon-img ${cls}`, src: artUrl(kind, name), alt: "", "aria-hidden": "true", draggable: false }) : null;
}

/** A countdown: a stopwatch picture and the seconds. Update it with setTimer. */
export function timerEl(text: string, cls = "timer", tag: "div" | "span" = "div"): HTMLElement {
  return h(tag, { class: cls }, pic("timer", "⏱"), h("span", { class: "tsec" }, ` ${text}`));
}
export function setTimer(el: Element, text: string): void {
  const s = el.querySelector(".tsec");
  if (s) s.textContent = ` ${text}`; else el.textContent = `⏱ ${text}`;
}
