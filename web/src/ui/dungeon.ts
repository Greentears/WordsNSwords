import { t as tl } from "../i18n";
// The Vocabulary Dungeon tab: map, fight, result messages, shop and gear.
// All rules live in src/dungeon (a port of the desktop game); this file is only the touch interface.
import { LIST_BOSS_KEY, LIST_BOSS_MIN, isRevisionKind } from "../dungeon/listboss";
import { pickListSheet } from "./lists";
import { allLists } from "../core/wordlists";
import {
  ACTIVE, ARMOR, CENTER_FEE, CENTER_MAX_DAYS, NAME_MAX, CHARM, COMPANION, DEFEAT, GameError, ITEMS, MONSTERS, SELL_FRACTION, SPRITE_KEYS, VICTORY, WEAPON,
  abilities, dungeonEndless, isEquipment, isFight, outcomeMessages, spritePixels, SIZE,
  type AnswerResult, type DungeonStatus, type Item, type Question, type RoomOutcome,
} from "../dungeon";
import { STAT_KEYS, STAT_NAMES, DESCRIPTIONS as STAT_DESCRIPTIONS, effectText } from "../dungeon/stats";
import { traits } from "../dungeon/bestiary";
import { todoStrip, worldScreen } from "./dungeonmap";
import { dailyPending } from "../core/dungeonmap";
import HERO_LAYERS from "../herolayers.json";
import { planHero, type HeroLayers } from "../core/herolayers";
import { artUrl, hasArt, heroArt, heroChoiceAvailable, sceneKey } from "../art";
import { accentRow, answerInput } from "./quiz";
import { languageInfo } from "../core/languages";
import { clear, h } from "./h";
import { seg, type Shell } from "./shell";
import { addWordsSheet } from "./addwords";
import { DUNGEON_MIN_WORDS } from "../state";
import { pic, picIf, setTimer, timerEl } from "./icons";
import { withWordGate } from "../core/dungeonwords";

const ITEM_ICONS: Record<string, string> = {
  letter_scroll: "📜", count_rune: "🔢", oracle_eye: "🔮", small_potion: "🧪", big_potion: "⚗️", fire_bomb: "💣",
  lightning: "⚡", meteor: "☄️", ward_scroll: "🛡️", passage_scroll: "🌀", wisdom_tome: "📖", golden_idol: "🗿", streak_freeze: "❄️", pet_seeds: "🌰", pet_fish: "🐟", pet_meat: "🍖", pet_greens: "🥬", pet_nectar: "🍯", pet_honeycomb: "🍯", pet_moonfish: "🐠", pet_jerky: "🥓", pet_sunleaf: "🍃", name_tag: "🏷️",
};
const SLOT_ICONS: Record<string, string> = { weapon: "🗡️", armor: "🧥", charm: "📿", companion: "🐾" };
const SLOT_NAMES: Record<string, string> = { weapon: "Weapon", armor: "Armor", charm: "Charm", companion: "Companion" };
const itemEmoji = (i: Item) => (isEquipment(i) ? i.icon || SLOT_ICONS[i.slot ?? ""] : ITEM_ICONS[i.key] ?? i.icon ?? "✦");
/** The picture of an item or companion if it has one, else its emoji. */
function itemIcon(i: Item): Node {
  const kind = i.slot === COMPANION ? "companions" : "items";
  return hasArt(kind, i.key) ? h("img", { class: "item-img", src: artUrl(kind, i.key), alt: i.name, draggable: false }) : document.createTextNode(itemEmoji(i));
}

type Pixels = (string | null)[][];
function sprite(pixels: Pixels, cls = ""): HTMLCanvasElement {
  const c = h("canvas", { width: SIZE, height: SIZE, class: "sprite " + cls }) as HTMLCanvasElement;
  const ctx = c.getContext("2d");
  if (ctx) pixels.forEach((row, y) => row.forEach((col, x) => { if (col) { ctx.fillStyle = col; ctx.fillRect(x, y, 1, 1); } }));
  return c;
}
export const monsterSprite = (key: string, cls = ""): HTMLElement =>
  hasArt("monsters", key) ? h("img", { class: "sprite-img " + cls, src: artUrl("monsters", key), alt: MONSTERS[key]?.name ?? "", draggable: false })
    : sprite(spritePixels(SPRITE_KEYS.includes(key) ? key : "slime"), cls);

export function bar(value: number, max: number, cls: string, label?: string): HTMLElement {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return h("div", { class: "bar " + cls, role: "progressbar", "aria-valuenow": value, "aria-valuemax": max },
    h("div", { class: "bar-fill", style: { width: pct + "%" } }), h("span", { class: "bar-text" }, label ?? `${value} / ${max}`));
}

export function dungeonScreen(shell: Shell) {
  const { app } = shell;
  const root = h("section", { class: "screen dg" });
  let view: "map" | "fight" | "message" | "shop" | "gear" | "stats" | "awards" | "pet" | "center" | "world" | "bestiary" = "map";
  const needsHero = () => !app.hero && heroChoiceAvailable();
  let selected: string | null = null;
  const memo: Record<string, string> = {};   // the dungeon last open on each tab
  let chipsLeft = 0;                          // how far the story chip row was scrolled (kept when the screen redraws)
  let shopMode: "buy" | "sell" = "buy";
  let message: { outcome: RoomOutcome | null; defeat: boolean } | null = null;
  // fight state
  const fs = { q: null as Question | null, remaining: 0, fb: null as { text: string; ok: boolean } | null, end: false, hint: "", flash: "" };
  let timer: number | null = null;

  const gm = () => app.game;
  /** The hero picture for his gender and the weapon and armor he wears (hero.png before there was art). */
  const heroImg = (cls = "") => {
    const worn = gm().inventory.equipped;
    const plan = planHero(HERO_LAYERS as unknown as HeroLayers, app.hero, worn[ARMOR] ?? null, worn[WEAPON] ?? null);
    if (plan) {   // layers: body, the weapon, and the fist over it (see core/herolayers.ts)
      const url = (f: string) => `${artUrl("heroes", "layers/" + f.replace(/\.webp$/, ""))}`;
      return h("div", { class: "hero-img hero-stack " + cls, role: "img", "aria-label": "Your hero", "data-src": url(plan.body) },
        h("img", { src: url(plan.body), alt: "", draggable: false }),
        plan.weapon ? h("img", { class: "hero-weapon", src: artUrl("items", plan.weapon.key), alt: "", draggable: false, style: plan.weapon.style }) : null,
        plan.fist ? h("img", { class: "hero-fist", src: url(plan.body), alt: "", draggable: false, style: { "clip-path": plan.fist } }) : null);
    }
    const src = heroArt(app.hero, !!worn[WEAPON], !!worn[ARMOR]) ?? "hero.png";
    return h("img", { class: "hero-img " + cls, src, alt: "Your hero", draggable: false });
  };
  const fail = (e: unknown) => { shell.toast(e instanceof GameError || e instanceof Error ? e.message : "Something went wrong."); };

  // ------------------------------------------------------------------ timer
  function stopTimer() { if (timer !== null) { clearInterval(timer); timer = null; } }
  function startTimer() {
    stopTimer();
    const q = fs.q;
    if (!q || !q.time_limit || fs.end || view !== "fight") return;
    if (fs.remaining <= 0) fs.remaining = q.time_limit;
    timer = window.setInterval(() => {
      fs.remaining -= 1;
      const t = root.querySelector(".timer");
      if (t) { setTimer(t, `${Math.max(0, fs.remaining)}s`); t.classList.toggle("low", fs.remaining <= 3); }
      if (fs.remaining <= 0) { stopTimer(); apply(() => gm().timeout()); }
    }, 1000);
  }
  document.addEventListener("visibilitychange", () => {
    if (root.hidden) return;
    if (document.hidden) stopTimer(); else if (view === "fight") startTimer();
  });

  // ------------------------------------------------------------------ routing
  function show() {
    const g = gm();
    if (g.deck !== app.deck) { app.resetGame(app.dungeonSave); }
    if (view === "fight" && !gm().battle) view = "map";
    render();
  }
  function pause() { stopTimer(); }
  /** The dungeon's scenery behind its map, fights and messages, under a dark layer that keeps the text readable. */
  function applyBackdrop(mapKey?: string) {
    const key = view === "map" ? mapKey : gm().dungeon?.key;      // on the map: the dungeon whose page you are looking at
    const o = view === "message" ? message?.outcome : null;     // a rest or treasure room has its own picture
    const scene = o && (o.kind === "treasure" || o.kind === "rest") ? sceneKey(o.kind, key) : null;
    const pic = scene ?? (key === "daily" ? "library" : key);      // the daily challenge plays among the shelves
    const on = !!pic && (view === "map" || view === "fight" || view === "message") && hasArt("backgrounds", pic);
    const shade = scene ? "linear-gradient(rgba(8,6,14,.8), rgba(8,6,14,.06) 55%)"      // rest / treasure: bright below the text
      : "linear-gradient(rgba(8,6,14,.68), rgba(8,6,14,.68))";
    const fit = "center / cover fixed";
    root.style.background = on ? `${shade}, url(${artUrl("backgrounds", pic!)}) ${fit}` : "";
  }

  /** The dungeon list as the player sees it: a dungeon asking for more words than the deck has is locked. */
  const statuses = () => withWordGate([...gm().dungeons(), gm().list_boss_status()], app.deck.words.length, gm().player.level);

  /** Fewer words than the dungeon needs: say how many are missing and where to add them. */
  function renderLocked() {
    const have = app.deck.words.length, need = DUNGEON_MIN_WORDS;
    clear(root);
    root.append(h("div", { class: "panel dg-locked" },
      h("h1", null, pic("map_locked", "🔒"), " Dungeon"),
      h("p", null, tl(`The dungeon asks you questions about your words. It opens when you have ${need} words.`)),
      h("div", { class: "pbar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(need), "aria-valuenow": String(have) }, h("div", { style: { width: `${(have / need) * 100}%` } })),
      h("p", { class: "muted" }, tl(`Words: ${have} / ${need} (${need - have} more to go)`)),
      h("button", { class: "btn primary wide", type: "button", onclick: () => addWordsSheet(shell) }, "Add words")));
  }

  function render() {
    stopTimer();
    if (view !== "map") applyBackdrop();            // the map sets its own, for the dungeon you are viewing
    if (app.dungeonWordsMissing > 0) { shell.fullscreen(false); root.style.background = ""; return renderLocked(); }
    if (needsHero()) { shell.fullscreen(false); return renderHeroChoice(); }
    shell.fullscreen(view === "fight");
    announceTitles();
    if (view === "map") return renderMap();
    if (view === "fight") return renderFight();
    if (view === "message") return renderMessage();
    if (view === "shop") return renderShop();
    if (view === "stats") return renderStats();
    if (view === "awards") return renderAwards();
    if (view === "world") return renderWorld();
    if (view === "bestiary") return renderBestiary();
    if (view === "pet") return renderPet();
    if (view === "center") return renderCenter();
    return renderGear();
  }
  function go(v: typeof view) { view = v; render(); }

  // ------------------------------------------------------------------ honour titles
  /** "New title: X!" for the titles earned since the last screen. */
  function announceTitles() {
    for (const up of gm().takePetLevelUps()) shell.toast(say("{} reached level {}!", Object.values(ITEMS).some((i) => i.name === up.name) ? tl(up.name) : up.name, String(up.level)));
    const fresh = gm().takeNewTitles();
    if (!fresh.length) return;
    const names = gm().titleList().filter((t) => fresh.includes(t.key)).map((t) => tl(t.name));
    // the toast carries the way to use it: wear the new title with one tap, or open the list when there are several
    shell.toast(fresh.length === 1 ? `New title: ${names[0]}!` : `New titles: ${names.join(", ")}!`,
      fresh.length === 1 ? { label: tl("Wear it"), run: () => { gm().selectTitle(fresh[0]); render(); } } : { label: tl("Choose"), run: openTitles });
  }
  /** The title under the name: a small button that opens the list of titles. */
  const titleButton = (cls = "") => h("button", { class: "title-line " + cls, type: "button", "aria-label": `${tl("Honour title")}: ${tl(gm().title)}. ${tl("Tap to change it")}`,
    onclick: openTitles }, pic("title", "🎖"), " ", tl(gm().title), " ▾", gm().newTitleCount ? h("span", { class: "ndot", "aria-hidden": "true" }) : null);
  function openTitles() {
    const g = gm();
    let close = () => {};
    const rows = g.titleList().filter((t) => t.earned).map((t) => h("button", { class: "shop-item title-row" + (t.selected ? " on" : "") + (t.earned ? "" : " locked"), type: "button", disabled: !t.earned,
        onclick: () => { g.selectTitle(t.key); close(); render(); } },
      h("div", { class: "si-text" }, h("b", null, t.name, t.isNew ? h("span", { class: "new-tag" }, "New!") : null), h("span", { class: "muted" }, t.need > 1 ? tl(t.how).replace("{}", String(t.need)) : tl(t.how))),
      h("span", { class: "muted" }, t.selected ? "✓" : t.earned ? "" : t.need > 1 ? `${t.have} / ${t.need}` : pic("map_locked", "🔒"))));
    g.markTitlesSeen();
    document.querySelectorAll(".title-line .ndot").forEach((e) => e.remove());
    close = shell.sheet(h("div", { class: "sheet-body" }, h("h2", null, "Honour titles"), h("p", { class: "muted" }, "Tap a title you have earned to wear it."), rows, h("p", { class: "muted" }, "More titles are waiting to be discovered.")));
  }

  // ------------------------------------------------------------------ the big map: where every dungeon is
  function renderWorld() {
    clear(root);
    const list = statuses();
    if (!selected || !list.some((d) => d.key === selected)) selected = defaultKey(list);
    root.append(worldScreen(list, selected, {
      back: () => go("map"), select: (k) => { selected = k; },
      open: (k) => { selected = k; go("map"); },
      heroSrc: () => { const e = heroImg(); return e.getAttribute("src") ?? e.getAttribute("data-src") ?? "hero.png"; },
    }));
  }

  // ------------------------------------------------------------------ achievements: every title, with the progress towards it
  function renderAwards() {
    clear(root);
    const g = gm();
    const list = g.titleList();
    const row = (t: (typeof list)[number]) => {
      const how = t.need > 1 ? tl(t.how).replace("{}", String(t.need)) : tl(t.how);
      return h("button", { class: "shop-item title-row" + (t.selected ? " on" : "") + (t.earned ? "" : " locked"), type: "button", disabled: !t.earned,
          onclick: () => { g.selectTitle(t.key); render(); } },
        h("span", { class: "award-ico" }, t.earned ? pic("trophies", "🏆") : pic("map_locked", "🔒")),
        h("div", { class: "si-text" }, h("b", null, t.earned ? t.name : "???", t.isNew ? h("span", { class: "new-tag" }, "New!") : null), h("span", { class: "muted" }, how),
          !t.earned && t.need > 1 ? h("div", { class: "pbar" }, h("div", { style: { width: `${(t.have / t.need) * 100}%` } })) : null),
        h("span", { class: "muted" }, t.selected ? "✓" : t.earned ? "" : t.need > 1 ? `${t.have} / ${t.need}` : ""));
    };
    root.append(h("div", { class: "scroll-body stack" },
      h("header", { class: "top row-top" }, h("button", { class: "btn small", type: "button", onclick: () => go("map") }, "‹ Map"), h("h1", null, "Achievements"), h("span", null)),
      h("div", { class: "panel" }, h("div", { class: "name-line" }, h("b", null, `${g.player.name} · Level ${g.player.level}`), titleButton("inline")),
        h("p", { class: "muted" }, `Earned: ${list.filter((t) => t.earned).length} / ${list.length}`),
        h("p", { class: "muted" }, "Tap a title you have earned to wear it."),
        h("button", { class: "btn wide", type: "button", onclick: () => go("bestiary") }, pic("todo_book", "📖"), " Bestiary", ` (${g.bestiaryList().filter((e) => e.found).length} / ${g.bestiaryList().length})`)),
      list.map(row)));
  }

  // ------------------------------------------------------------------ the bestiary: every monster, how often you beat it
  function renderBestiary() {
    clear(root);
    const g = gm();
    const list = g.bestiaryList();
    const found = list.filter((e) => e.found).length;
    const starText = (n: number) => "★".repeat(n) + "☆".repeat(3 - n);
    const detail = (e: (typeof list)[number]) => {
      const m = e.spec, specials = traits(m);
      shell.sheet(h("div", { class: "sheet-body bs-detail" },
        h("div", { class: "bs-hero" }, monsterSprite(e.key, "bs-img big")),
        h("h2", null, e.name), e.boss ? h("p", { class: "muted" }, "Boss") : null,
        h("p", null, h("span", { class: "bs-stars" }, starText(e.stars)), ` · ${tl(`Defeated: ${e.kills}`)}`),
        h("p", { class: "muted" }, tl(`HP ${m.max_hp} · Damage ${m.damage} · XP ${m.xp} · Coins ${m.coins}`)),
        specials.length ? h("ul", { class: "bs-traits" }, specials.map((x) => h("li", null, tl(x)))) : null,
        e.where.length ? h("p", { class: "muted" }, "Found in: ", e.where.map((w) => tl(w)).join(", ")) : null));
    };
    const tile = (e: (typeof list)[number]) => h("button", { class: "bs-tile" + (e.found ? "" : " unknown"), type: "button", disabled: !e.found,
        "aria-label": e.found ? `${tl(e.name)}. ${starText(e.stars)}` : tl("Not met yet"), onclick: () => detail(e) },
      monsterSprite(e.key, "bs-img"), h("span", { class: "bs-name" }, e.found ? e.name : "???"),
      h("span", { class: "bs-stars", "aria-hidden": "true" }, e.found ? starText(e.stars) : ""));
    root.append(h("div", { class: "scroll-body stack" },
      h("header", { class: "top row-top" }, h("button", { class: "btn small", type: "button", onclick: () => go("awards") }, "‹ Back"), h("h1", null, "Bestiary"), h("span", null)),
      h("div", { class: "panel" }, h("b", null, tl(`Met: ${found} of ${list.length}`)),
        h("p", { class: "muted" }, "Beat a monster to add it. One star for the first win, two for 10 wins, three for 50.")),
      h("div", { class: "bs-grid" }, list.map(tile))));
  }

  // ------------------------------------------------------------------ pet care: feed it, pat it, learn what it likes
  let petSay = "";
  /** A text with the pet's name in it. The name stands in as "Qq" while translating, so a name the player chose is never "translated". */
  const say = (tpl: string, pet: string, food = ""): string => tl(tpl.replace("{}", "Qq").replace("{}", food)).split("Qq").join(pet);
  const noteText = (key: string, pet: string): string => {
    const [kind, arg] = key.split(":");
    const f = (tpl: string, food = "") => say(tpl, pet, food);
    switch (kind) {
      case "time": return f(arg === "night" ? "{} responds best when petted at night." : arg === "morning" ? "{} responds best when petted in the morning." : "{} responds best when petted during the day.");
      case "over": return f("{} gets annoyed when petted too much.");
      case "attention": return f("{} craves lots of attention.");
      case "likes": return f("{} loves {}.", ITEMS[arg]?.name ?? "");
      case "dislikes": return f("{} turns its nose up at {}.", ITEMS[arg]?.name ?? "");
      case "treat": return f("{} adores {}!", ITEMS[arg]?.name ?? "");
      case "stuffed": return f("{} feels unwell when it eats too much.");
      case "robust": return f("{} handles a big meal well.");
      default: return "";
    }
  };
  let petPop = false;      // the pet screen was just redrawn after a pat or a meal: play the little animation
  let petUp = false;       // ... and the pet gained a level by it: a bigger one
  /** Runs a care action (pat, feed) and remembers whether it should animate and whether the pet levelled up. */
  function care<T>(act: () => T): T {
    const before = gm().petView()?.level ?? 0;
    const out = act();
    petPop = true; petUp = (gm().petView()?.level ?? 0) > before;
    return out;
  }
  const SPARKS = ["✨", "💛", "✨", "⭐", "✨", "💛"];
  const sparkle = (n: number) => SPARKS.slice(0, n).map((ch, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2, r = 46 + (i % 2) * 14;
    return h("span", { class: "spark", "aria-hidden": "true", style: { "--x": `${Math.round(Math.cos(a) * r)}px`, "--y": `${Math.round(Math.sin(a) * r)}px`, "--d": `${i * 0.05}s` } }, pic("sparks", ch));
  });

  function renderPet() {
    announceTitles();          // "<pet> reached level N!" shows right away, not when you leave this screen
    const g = gm();
    const v = g.petView();
    if (!v) { go("map"); return; }
    clear(root);
    const name = v.custom || tl(v.name);
    const pop = petPop, up = petUp; petPop = false; petUp = false;
    const feedRow = (f: { key: string; name: string; count: number }) => h("div", { class: "shop-item" },
      h("span", { class: "si-ico" }, itemIcon(ITEMS[f.key])), h("div", { class: "si-text" }, h("b", null, f.name), h("span", { class: "muted" }, `×${f.count}`)),
      h("button", { class: "btn small", type: "button", disabled: f.count < 1, onclick: () => {
        try { petSay = say(care(() => g.feedPet(f.key)).message, name); } catch (e) { if (e instanceof GameError) petSay = tl(e.message); else throw e; }
        renderPet(); } }, "Feed"));
    const noFood = v.foods.every((f) => f.count < 1);
    root.append(h("div", { class: "scroll-body stack" },
      h("header", { class: "top row-top" }, h("button", { class: "btn small", type: "button", onclick: () => { petSay = ""; go("map"); } }, "‹ Map"), h("h1", null, "Pet care"), h("span", { class: "coins" }, pic("coins", "🪙"), ` ${g.player.coins}`)),
      h("div", { class: "panel pet-panel" },
        h("div", { class: "pet-pic" + (pop ? " pop" : "") + (up ? " up" : "") }, h("span", { class: "pet-ico" }, itemIcon(ITEMS[v.key])), pop ? sparkle(up ? 6 : 4) : null),
        h("b", null, name), v.custom ? h("span", { class: "muted" }, tl(v.name)) : null, h("p", { class: "muted" }, tl(v.blurb)),
        h("p", { class: "pet-level" }, tl(`Level ${v.level}`) + " · " + `${tl("Bond")}: ${tl(v.bond)}`),
        h("p", null, `${tl("Hunger")}: ${tl(v.hunger)}`), h("p", null, `${tl("Mood")}: ${tl(v.mood)}`),
        h("p", { class: "muted" }, tl(v.tierNote)),
        petSay ? h("p", { class: "pet-say", role: "status" }, petSay) : null,
        h("button", { class: "btn primary wide" + (pop ? " pop" : ""), type: "button", onclick: () => { petSay = say(care(() => g.patPet()).message, name); renderPet(); } }, pic("pat", "🤚"), " Pet"),
        v.gift ? h("button", { class: "btn primary wide", type: "button", onclick: () => {
          try { const gf = g.collectGift(); petSay = gf.food ? say("{} left you a gift: {}!", name, ITEMS[gf.food].name) : say("{} left you a gift: {} coins!", name, String(gf.coins)); } catch (e) { fail(e); }
          renderPet(); } }, pic("gift", "🎁"), " Collect gift") : null,
        v.tags > 0 ? h("button", { class: "btn wide", type: "button", onclick: () => openNaming(v.key, v.custom) }, pic("name_tag", "🏷️", "items"), " Name it") : null),
      h("h2", null, "Food"),
      v.foods.map(feedRow),
      v.treats.length ? h("h2", null, "Treats") : null,
      v.treats.map(feedRow),
      noFood && !v.treats.length ? h("p", { class: "muted" }, "No food in the bag. Buy some in the shop.") : null,
      h("button", { class: "btn wide", type: "button", onclick: () => go("center") }, pic("care_center", "🏡"), " Care center"),
      h("h2", null, "What you have noticed"),
      v.notes.length ? h("ul", { class: "pet-notes" }, v.notes.map((n) => h("li", null, noteText(n, name)))) : h("p", { class: "muted" }, "Nothing yet. Watch how it reacts.")));
  }

  function openNaming(key: string, current: string) {
    const input = h("input", { class: "text-in", type: "text", maxlength: String(NAME_MAX), value: current, placeholder: "Name", autocomplete: "off", "aria-label": "Name" }) as HTMLInputElement;
    let close = () => {};
    const save = () => {
      try { gm().namePet(key, input.value); close(); render(); } catch (e) { fail(e); }
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
    close = shell.sheet(h("div", { class: "sheet-body" }, h("h2", null, "Name your companion"), input,
      h("button", { class: "btn primary wide", type: "button", onclick: save }, "Save")));
    input.focus();
  }

  /** Before the very first companion is bought: how it works, and a choice to go on or not. */
  function firstCompanionSheet(price: number, buy: () => void): void {
    let close = () => {};
    close = shell.sheet(h("div", { class: "sheet-body" },
      h("h2", null, "Adopting a companion"),
      h("p", { class: "muted" }, "A companion fights beside you and gives you a bonus. Here is how it works:"),
      h("ul", { class: "pet-notes" },
        h("li", null, "A 🐾 Pet care page appears in the dungeon: pet it, feed it and give it a name there."),
        h("li", null, "It only gets hungrier when you fight, so feed it from time to time. The food is sold in the shop."),
        h("li", null, "It has moods. A hungry, overfed or ignored companion sulks and its bonus shrinks."),
        h("li", null, "Each companion has its own tastes. Watch how it reacts to find out what it likes."),
        h("li", null, "Going away for a while? The care center looks after it for a few coins.")),
      h("div", { class: "btn-row" },
        h("button", { class: "btn", type: "button", onclick: () => close() }, "Not now"),
        h("button", { class: "btn primary", type: "button", onclick: () => { close(); buy(); } }, "Adopt it", " ", pic("coins", "🪙"), ` ${price}`))));
  }

  // ------------------------------------------------------------------ care center: leave a companion while you are away
  function renderCenter() {
    const g = gm();
    clear(root);
    const list = g.centerList();
    const row = (e: (typeof list)[number]) => {
      const shown = e.name === e.species ? tl(e.name) : e.name;
      const where = e.where === "center" ? tl("At the care center") : e.where === "with you" ? tl("With you") : tl("In your stash");
      const stay = e.where === "center" ? tl(e.days === 1 ? "Stay: 1 day" : `Stay: ${e.days} days`) + " · " + tl(`${e.fee} coins`) + (e.capped ? " (" + tl("the fee stops growing") + ")" : "") : "";
      return h("div", { class: "shop-item" },
        h("span", { class: "si-ico" }, itemIcon(ITEMS[e.key])),
        h("div", { class: "si-text" }, h("b", null, shown), h("span", { class: "muted" }, `${where} · ${tl(`Level ${e.level}`)}`), stay ? h("span", { class: "muted" }, stay) : null),
        e.where === "stash"
          ? h("button", { class: "btn small", type: "button", onclick: () => {
              try { g.equip(e.key); shell.toast(say("{} is now your companion.", shown)); } catch (x) { fail(x); }
              renderCenter(); } }, "Take along")
        : e.where === "center"
          ? h("button", { class: "btn small", type: "button", disabled: g.player.coins < e.fee, onclick: () => {
              try { const paid = g.collectFromCenter(e.key); shell.toast(say("Collected {} for {} coins.", shown, String(paid))); } catch (x) { fail(x); }
              renderCenter(); } }, "Collect")
          : h("button", { class: "btn small", type: "button", onclick: () => {
              try { g.leaveAtCenter(e.key); shell.toast(say("{} is now at the care center.", shown)); } catch (x) { fail(x); }
              renderCenter(); } }, "Leave here"));
    };
    root.append(h("div", { class: "scroll-body stack" },
      h("header", { class: "top row-top" }, h("button", { class: "btn small", type: "button", onclick: () => go("map") }, "‹ Map"), h("h1", null, "Care center"), h("span", { class: "coins" }, pic("coins", "🪙"), ` ${g.player.coins}`)),
      h("div", { class: "panel" }, h("p", { class: "muted" },
        `Leave a companion here while you are away. Its mood stands still. You pay when you collect it: ${CENTER_FEE} coins per started day, for ${CENTER_MAX_DAYS} days at most. It comes back fed and calm, with its bond and name.`)),
      list.length ? list.map(row) : h("p", { class: "muted" }, "You have no companions yet. Find them in the shop.")));
  }

  // ------------------------------------------------------------------ first visit: choose the hero
  function renderHeroChoice() {
    clear(root);
    const pick = (g: "f" | "m") => h("button", { class: "hero-pick", type: "button", "aria-label": g === "f" ? "Play as the heroine" : "Play as the hero",
      onclick: () => { app.chooseHero(g); render(); } },
      h("img", { src: heroArt(g, false, false) ?? "", alt: "", draggable: false }), h("b", null, g === "f" ? "Heroine" : "Hero"));
    root.append(h("div", { class: "hero-choice" }, h("h2", null, "Choose your hero"),
      h("p", { class: "muted" }, "Tap the hero you want to play. You can't change this later."),
      h("div", { class: "hero-picks" }, pick("f"), pick("m"))));
  }

  // ------------------------------------------------------------------ map
  function defaultKey(list: DungeonStatus[]): string {
    const g = gm();
    return (g.dungeon && list.find((d) => d.key === g.dungeon!.key)?.key) || list.find((d) => d.in_progress && !d.locked)?.key
      || list.find((d) => !d.locked && !d.completed)?.key || list[0].key;
  }

  function playerPanel(): HTMLElement {
    const p = gm().player;
    return h("div", { class: "panel hero-panel" },
      heroImg("hero-sm"),
      h("div", { class: "hero-info" },
        h("div", { class: "hero-name" }, `${p.name} · Lv ${p.level}`),
        titleButton(),
        bar(p.hp, p.max_hp, "hp", `HP ${p.hp} / ${p.max_hp}`),
        bar(p.xp, p.xp_needed, "xp", `XP ${p.xp} / ${p.xp_needed}`),
        h("div", { class: "coins" }, pic("coins", "🪙"), ` ${p.coins}`),
        p.stat_points ? h("div", { class: "points-hint" }, `✨ Stat points to spend: ${p.stat_points}`) : null));
  }

  /** The environment of a hazard dungeon, and whether you are ready for it. */
  function hazardBlock(key: string): HTMLElement | null {
    const hz = gm().hazardInfo(key);
    if (!hz) return null;
    const item = ITEMS[hz.hazard.item];
    const [cls, text] = hz.running && !hz.exposed ? ["muted", tl("You are protected on this run.")]
      : hz.running ? ["warn", tl("You are not protected on this run.")]
      : hz.have > 0 ? ["muted", tl(`You carry ${hz.have} × ${item.name}. It is used at the door.`)]
      : ["warn", tl(`You have no ${item.name}. It costs ${item.price} coins in the shop.`)];
    return h("div", { class: "hazard" }, h("p", { class: "hazard-t" }, pic("hazard", "⚠"), ` ${hz.hazard.title}`), h("p", { class: "muted" }, hz.hazard.intro), h("p", { class: cls }, text));
  }

  /** One challenge as a card: what it is, where you stand, and a dot while today's daily challenge is still open. */
  function challengeCard(s: DungeonStatus, on: boolean, dot: boolean): HTMLElement {
    const g = gm();
    const icon = s.kind === "daily" ? pic("tip_calendar", "📅") : s.kind === "review" ? pic("todo_book", "📖") : s.kind === "listboss" ? pic("list", "📝") : pic("map_tower", "🗼");
    const status: (string | HTMLElement)[] = s.kind === "daily"
      ? [s.completed ? tl("Done today") : s.in_progress ? tl("In progress") : tl("Ready"), s.note ? ` · ${tl(s.note)}` : ""]
      : s.kind === "review" ? [g.missed_count > 0 ? tl(`Missed words to review: ${g.missed_count}`) : tl("No missed words to review")]
      : s.kind === "listboss" ? [g.list_boss_resume ? tl(`Continue: ${g.list_boss_resume}`) : allLists(app.deck.words).length ? tl("Choose a list") : tl("No word lists yet")]
      : [s.room > 0 ? tl(`Continue: floor ${s.room + 1}`) : s.best ? tl(`Best: floor ${s.best}`) : tl("Not started")];
    const lock = s.locked ? (g.player.level < s.min_level ? tl(`Requires level ${s.min_level}`) : tl(s.unavailable ?? "")) : "";
    return h("button", { class: "ch-card" + (on ? " on" : "") + (s.locked ? " locked" : ""), type: "button", "aria-pressed": String(on), onclick: () => { selected = s.key; renderMap(); } },
      h("span", { class: "ch-title" }, h("span", { "aria-hidden": "true" }, icon), s.name, dot ? h("span", { class: "ndot", role: "img", "aria-label": tl("Today's challenge is waiting") }) : null),
      h("span", { class: "muted ch-desc" }, s.description),
      h("span", { class: "ch-foot" }, lock ? null : h("span", { class: "ch-pill" }, status), lock ? h("span", { class: "warn" }, pic("map_locked", "🔒"), ` ${lock}`) : s.min_level > 1 ? h("span", { class: "muted" }, tl(`Level ${s.min_level}+`)) : null));
  }

  function renderMap() {
    const g = gm();
    const list = statuses();
    if (!selected || !list.some((d) => d.key === selected)) selected = defaultKey(list);
    const cur = list.find((d) => d.key === selected)!;
    applyBackdrop(selected);
    const d = g.defs[cur.key];
    clear(root);

    const pick = (key: string) => { selected = key; renderMap(); };
    // two groups: the story dungeons, and the challenges (daily, Review Guru, Endless Tower)
    const isStory = (x: { kind: string }) => x.kind === "story";
    const groupOf = (key: string): "story" | "challenges" => (list.find((x) => x.key === key && isStory(x)) ? "story" : "challenges");
    const tab = groupOf(selected);
    memo[tab] = selected;
    const setTab = (tb: "story" | "challenges") => {
      if (tb === tab) return;
      const mine = list.filter((x) => isStory(x) === (tb === "story"));
      selected = mine.find((x) => x.key === memo[tb])?.key ?? (tb === "story" ? defaultKey(mine) : mine[0].key);
      renderMap();
    };
    const pending = dailyPending(list);
    const tabBtn = (tb: "story" | "challenges", label: string, dot: boolean) =>
      h("button", { type: "button", class: "seg-btn" + (tb === tab ? " on" : ""), "aria-pressed": String(tb === tab), "aria-label": dot ? `${tl(label)}, ${tl("Today's challenge is waiting")}` : null,
        onclick: () => setTab(tb) }, tl(label), dot ? h("span", { class: "ndot", "aria-hidden": "true" }) : null);
    const tabs = h("div", { class: "seg dg-tabs", role: "group" }, tabBtn("story", "Story", false), tabBtn("challenges", "Challenges", pending));
    const chips = h("div", { class: "chips" }, list.filter(isStory).map((s) =>
      h("button", { class: "chip" + (s.key === selected ? " on" : ""), type: "button", onclick: () => { selected = s.key; renderMap(); } },
        s.locked ? pic("map_locked", "🔒") : s.completed ? pic("map_done", "✔") : "", " ", s.name)));
    chips.addEventListener("scroll", () => { chipsLeft = chips.scrollLeft; }, { passive: true });
    requestAnimationFrame(() => {   // stay where you were, and keep the selected dungeon in view
      chips.scrollLeft = chipsLeft;
      const on = chips.querySelector(".chip.on") as HTMLElement | null;
      if (!on) return;
      const r = on.getBoundingClientRect(), c = chips.getBoundingClientRect();
      if (r.left < c.left) chips.scrollLeft -= c.left - r.left + 12;
      else if (r.right > c.right) chips.scrollLeft += r.right - c.right + 12;
      chipsLeft = chips.scrollLeft;
    });
    const cards = h("div", { class: "ch-cards" }, list.filter((x) => !isStory(x)).map((s) => challengeCard(s, s.key === selected, s.kind === "daily" && pending)));

    const rooms = h("div", { class: "rooms" });
    if (dungeonEndless(d)) {
      rooms.append(h("div", { class: "room cur" }, h("span", { class: "room-ico" }, pic("map_tower", "🗼")),
        h("span", { class: "room-title" }, `Floor ${cur.room + 1}`), h("span", { class: "room-state" }, cur.best ? `Best: floor ${cur.best}` : "Not started")));
    } else {
      d.rooms.forEach((r, i) => {
        const done = i < cur.room || (cur.completed && cur.room >= d.rooms.length);
        const ico = r.kind === "boss" ? pic("map_boss", "👑") : r.kind === "treasure" ? pic("map_treasure", "💰") : r.kind === "rest" ? pic("map_rest", "🔥") : pic("map_fight", "⚔");
        rooms.append(h("div", { class: "room" + (i === cur.room && !cur.completed ? " cur" : "") + (done ? " done" : "") },
          h("span", { class: "room-ico" }, ico), h("span", { class: "room-title" }, r.title), h("span", { class: "room-state" }, done ? "✓" : "")));
      });
    }

    const label = cur.kind === "listboss" ? (g.list_boss_resume ? tl(`Continue: ${g.list_boss_resume}`) : "Choose a list and fight")
      : dungeonEndless(d) ? (cur.room > 0 ? `Continue: floor ${cur.room + 1}` : "Climb the tower")
      : cur.kind === "daily" ? (cur.completed ? "Done today" : cur.in_progress ? "Continue" : "Begin today's challenge")
      : cur.completed && cur.room >= d.rooms.length ? "Play again" : cur.in_progress ? "Continue" : "Begin";
    const go1 = h("button", { class: "btn primary wide sticky", type: "button", disabled: !!cur.unavailable || !g.has_words || !!g.event || (cur.kind === "listboss" && !g.list_boss_resume && !allLists(app.deck.words).length), onclick: () => (cur.kind === "listboss" ? beginListBoss() : begin(cur.key)) }, label);
    const stats = g.stats;

    root.append(
      h("div", { class: "scroll-body stack" },
        h("header", { class: "top" }, h("h1", null, "Vocabulary Dungeon")),
        playerPanel(),
        h("div", { class: "btn-row dg-tools", style: { marginTop: "0" } },
          h("button", { class: "btn", type: "button", onclick: () => go("gear") }, pic("gear", "🎒"), " Gear"),
          h("button", { class: "btn" + (gm().player.stat_points ? " primary" : ""), type: "button", onclick: () => go("stats") }, pic("stats", "📈"), ` Stats${gm().player.stat_points ? ` (${gm().player.stat_points})` : ""}`),
          h("button", { class: "btn", type: "button", onclick: () => go("shop") }, pic("shop", "🛒"), " Shop"),
          h("button", { class: "btn", type: "button", "aria-label": "World map", onclick: () => go("world") }, pic("world_map", "🗺")),
          h("button", { class: "btn", type: "button", "aria-label": "Achievements", onclick: () => go("awards") }, pic("trophies", "🏆")),
          g.petKey ? h("button", { class: "btn", type: "button", "aria-label": "Pet care", onclick: () => go("pet") }, pic("pet", "🐾")) : null),
        eventPanel(),
        todoStrip(list, g.missed_count, pick),
        tabs,
        tab === "story" ? [chips,
          h("div", { class: "panel" }, h("h2", null, cur.name), h("p", { class: "muted" }, cur.description),
            cur.min_level > 1 ? h("p", { class: "muted" }, `Requires level ${cur.min_level}`) : null,
            cur.kind === "story" && cur.times > 0 ? h("p", { class: "muted" }, "Already cleared: replays pay half the XP and coins. Boss drops stay the same.") : null,
            hazardBlock(cur.key),
            cur.unavailable ? h("p", { class: "warn" }, cur.unavailable) : null,
            !g.has_words ? h("p", { class: "warn" }, "No cards to fight with yet. Add some words first.") : null),
          rooms] : [cards, !g.has_words ? h("p", { class: "warn" }, "No cards to fight with yet. Add some words first.") : null],
        go1,
        cur.in_progress && !dungeonEndless(d) && cur.kind !== "daily" ? h("button", { class: "btn ghost", type: "button", onclick: async () => { if (await shell.confirm("Restart this dungeon?", "You go back to room 1. Your level, coins and gear stay.", "Restart")) begin(cur.key, true); } }, "Restart from room 1") : null,
        h("p", { class: "muted small-note" }, `Missed words to review: ${g.missed_count} · Monsters defeated: ${stats.monsters_defeated ?? 0} · Right ${stats.correct_answers ?? 0} / wrong ${stats.wrong_answers ?? 0} · Dungeons cleared: ${stats.dungeons_completed ?? 0}`)));
  }

  // ------------------------------------------------------------------ events between fights (the harder dungeons)
  function eventPanel(): HTMLElement | null {
    const g = gm();
    const v = g.eventView();
    if (!v) return null;
    const run = (fn: () => string[]) => {
      try { for (const l of fn()) shell.toast(tl(l)); } catch (e) { fail(e); }
      announceTitles(); render();
    };
    const leave = h("button", { class: "btn wide", type: "button", onclick: () => run(() => g.eventChoose("leave")) }, "Walk on");
    const opt = (id: string) => v.options.find((o) => o.id === id)!;
    if (v.kind === "merchant") {
      return h("div", { class: "panel event" }, h("h2", null, pic("merchant", "🧙"), " Wandering Merchant"),
        h("p", { class: "muted" }, "A merchant has set up a stall in the corridor. Everything is cheaper than in town."),
        v.options.filter((o) => o.id.startsWith("buy:")).map((o) => h("div", { class: "shop-item" },
          h("span", { class: "si-ico" }, itemIcon(ITEMS[o.id.slice(4)])), h("div", { class: "si-text" }, h("b", null, o.name), h("span", { class: "muted" }, tl(`${o.number} coins`))),
          h("button", { class: "btn small", type: "button", disabled: o.disabled, onclick: () => run(() => g.eventChoose(o.id)) }, "Buy"))),
        leave);
    }
    if (v.kind === "shrine") {
      const blood = opt("blood"), coins = opt("coins");
      return h("div", { class: "panel event" }, h("h2", null, pic("shrine", "⛩"), " Old Shrine"), h("p", { class: "muted" }, "A shrine glows softly. It asks for an offering."),
        h("button", { class: "btn wide", type: "button", disabled: blood.disabled, onclick: () => run(() => g.eventChoose("blood")) }, tl(`Give blood: lose ${blood.number} HP, gain ${blood.gain} XP`)),
        h("button", { class: "btn wide", type: "button", disabled: coins.disabled, onclick: () => run(() => g.eventChoose("coins")) }, tl(`Leave ${coins.number} coins: heal fully`)),
        leave);
    }
    if (v.question) {
      const lang = languageInfo(app.deckId);
      const input = h("input", { class: "text-in", type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", "aria-label": "Your answer" }) as HTMLInputElement;
      const answer = () => run(() => { const r = g.eventAnswer(input.value); return r.lines; });
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") answer(); });
      setTimeout(() => input.focus(), 0);
      return h("div", { class: "panel event" }, h("h2", null, pic("chest", "🧰"), " Locked Chest"),
        h("div", { class: "muted" }, v.question.reverse ? `Type it in ${lang.name}` : `Translate to ${lang.translation}`), h("div", { class: "prompt" }, v.question.prompt),
        input, h("button", { class: "btn primary wide", type: "button", onclick: answer }, "Open"));
    }
    return h("div", { class: "panel event" }, h("h2", null, pic("chest", "🧰"), " Locked Chest"),
      h("p", { class: "muted" }, "A chest with a word lock. Name the word to open it. A wrong answer springs a trap."),
      h("button", { class: "btn primary wide", type: "button", disabled: opt("open").disabled, onclick: () => run(() => g.eventChoose("open")) }, "Try the lock"), leave);
  }

  /** Start a dungeon. A hazard dungeon without its potion asks first, with a way to the shop. */
  function begin(key: string, restart = false) {
    const short = statuses().find((x) => x.key === key);
    if (short?.words_short && !short.level_short) { shell.toast(tl(`Needs ${short.words_needed} words, you have ${app.deck.words.length}.`)); return; }
    const hz = gm().hazardInfo(key);
    if (hz && hz.have === 0 && (restart || hz.atDoor)) {
      const item = ITEMS[hz.hazard.item];
      let close = () => {};
      close = shell.sheet(h("div", { class: "sheet-body" },
        h("h2", null, "Enter without protection?"), h("p", null, hz.hazard.intro),
        h("p", { class: "muted" }, tl(`You have no ${item.name}. It costs ${item.price} coins in the shop.`)),
        h("div", { class: "btn-row" },
          h("button", { class: "btn", type: "button", onclick: () => { close(); go("shop"); } }, pic("shop", "🛒"), " Open the shop"),
          h("button", { class: "btn primary", type: "button", onclick: () => { close(); start(key, restart); } }, "Enter anyway")),
        h("button", { class: "btn ghost wide", type: "button", onclick: () => close() }, "Cancel")));
      return;
    }
    start(key, restart);
  }
  /** The List Boss: continue the fight that was left, or choose the list to fight about. */
  function beginListBoss() {
    const g = gm();
    const resume = g.list_boss_resume;
    if (resume) { start(LIST_BOSS_KEY, false, resume); return; }
    pickListSheet(shell, "Fight the List Boss on…", (name) => start(LIST_BOSS_KEY, true, name), LIST_BOSS_MIN);
  }

  function start(key: string, restart: boolean, list?: string) {
    try {
      const g = gm();
      if (key === LIST_BOSS_KEY) g.select_list_boss(list ?? g.list_boss, restart);
      else g.select_dungeon(key, restart);
      const out = g.enter_room();
      if (g.hazardNote) shell.toast(g.hazardNote);
      if (out) { message = { outcome: out, defeat: false }; go("message"); return; }
      newQuestion(); go("fight");
    } catch (e) { fail(e); render(); }
  }

  // ------------------------------------------------------------------ fight
  function newQuestion() {
    const q = gm().next_question();
    fs.q = q; fs.fb = null; fs.end = false; fs.hint = ""; fs.flash = ""; fs.remaining = q?.time_limit ?? 0;
    if (!q) { shell.toast("No usable card for this fight."); gm().leave(); view = "map"; }
  }

  function apply(fn: () => AnswerResult) {
    stopTimer();
    try {
      const r = fn();
      fs.fb = { text: r.message, ok: r.correct || r.free }; fs.q = null; fs.end = r.state !== ACTIVE;
      fs.flash = r.damage_dealt ? "m" : r.damage_taken ? "p" : "";
      renderFight();
    } catch (e) { fail(e); }
  }

  function useItem(key: string) {
    try {
      const u = gm().use_item(key);
      if (!u.ok) { shell.toast(u.message); return; }
      if (u.result) { apply(() => u.result!); return; }
      if (u.hint) fs.hint = u.hint;
      fs.fb = { text: u.message, ok: true };
      if (u.state !== ACTIVE) { fs.end = true; fs.q = null; fs.flash = "m"; }
      renderFight();
    } catch (e) { fail(e); }
  }

  function finishFight() {
    const g = gm();
    if (g.battle?.state === VICTORY && g.outcome) { message = { outcome: g.outcome, defeat: false }; }
    else message = { outcome: null, defeat: true };
    go("message");
  }

  async function leaveFight() {
    if (!(await shell.confirm("Leave the fight?", "The monster keeps its current health. You can continue later.", "Leave"))) return;
    stopTimer(); gm().leave(); go("map");
  }

  function renderFight() {
    const g = gm();
    const b = g.battle;
    if (!b) { view = "map"; return renderMap(); }
    stopTimer();
    clear(root);
    const spec = b.monster.spec, q = fs.q;
    const p = g.player;
    const comp = g.inventory.equipped[COMPANION];

    const prompt = h("div", { class: "panel prompt-card" });
    if (q) {
      const what = (q.kind === "cloze") ? "Fill in the blank" : q.reverse ? `Type it in ${languageInfo(app.deckId).name}` : `Translate to ${languageInfo(app.deckId).translation}`;
      prompt.append(h("div", { class: "muted" }, what), h("div", { class: "prompt" + ((q.kind === "cloze") ? " cloze" : "") }, q.prompt));
      if ((q.kind === "cloze") && q.gloss) prompt.append(h("div", { class: "muted" }, `Meaning: ${q.gloss}`));
      if (q.time_limit) prompt.append(timerEl(`${Math.max(0, fs.remaining || q.time_limit)}s`));
      const hint = fs.hint || (q.show_first || q.show_count ? b.hint_text() : "");
      if (hint) prompt.append(h("div", { class: "hinttext" }, hint));
    } else if (fs.end) prompt.append(h("div", { class: "prompt" }, b.state === VICTORY ? `${spec.name} defeated!` : "You have fallen…"));
    else prompt.append(h("div", { class: "muted" }, "Next word…"));

    const arena = h("div", { class: "arena" },
      h("div", { class: "side" }, h("div", { class: "pair" }, heroImg("hero" + (fs.flash === "p" ? " flash" : "")),
        comp ? h("span", { class: "companion" }, itemIcon(ITEMS[comp])) : null),
        bar(p.hp, p.max_hp, "hp", `${p.hp}/${p.max_hp}`)),
      h("div", { class: "vs" }, "VS"),
      h("div", { class: "side" }, monsterSprite(spec.key, "monster" + (fs.flash === "m" ? " flash" : "")), bar(b.monster.hp, b.monster.max_hp, "mhp", `${tl(b.monster.name)} ${b.monster.hp}/${b.monster.max_hp}`)));
    const abil = abilities(spec, languageInfo(app.deckId).name);

    const items = g.usable_items();
    const itemBar = items.length === 0 ? null : h("div", { class: "itembar" },
      items.map(([it, n]) => h("button", { class: "item-btn", type: "button", title: it.name, "aria-label": `${tl(it.name)}: ${tl(it.description)}`, disabled: fs.end,
        onclick: () => useItem(it.key) }, h("span", null, itemIcon(it)), h("b", null, `×${n}`))));

    const mid = h("div", { class: "scroll-body stack fight-body" },
      h("div", { class: "fight-head" }, h("div", null, h("b", null, spec.name), spec.boss ? [" ", pic("map_boss", "👑")] : ""), h("button", { class: "btn small ghost", type: "button", onclick: leaveFight }, "Leave")),
      prompt, arena, abil.length ? h("div", { class: "muted abil" }, abil.join(" · ")) : null,
      fs.fb ? h("div", { class: "feedback " + (fs.fb.ok ? "ok" : "bad"), role: "status" }, fs.fb.text) : null);

    const bottom = h("div", { class: "answerbar" }, itemBar);
    if (fs.end) {
      bottom.append(h("button", { class: "btn primary wide", type: "button", onclick: finishFight }, "Continue"));
    } else if (!q) {
      bottom.append(h("button", { class: "btn primary wide", type: "button", onclick: () => { newQuestion(); view === "fight" ? renderFight() : render(); } }, "Next word"));
    } else {
      const input = answerInput(q.reverse ? `Type it in ${languageInfo(app.deckId).name}…` : `Type it in ${languageInfo(app.deckId).translation}…`, languageInfo(app.deckId).code);
      const submit = () => { const t = input.value.trim(); if (t) apply(() => gm().answer(t)); };
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } });
      bottom.append(...(q.reverse ? [accentRow(input, app.deckId)] : []), input,
        h("div", { class: "actions" },
          h("button", { class: "btn", type: "button", onclick: () => apply(() => gm().skip()) }, "Skip"),
          h("button", { class: "btn primary", type: "button", onclick: submit }, pic("attack", "⚔"), " Attack")));
      setTimeout(() => input.focus(), 0);
    }
    root.append(mid, bottom);
    fs.flash = "";
    if (q && !fs.end) startTimer();
  }

  // ------------------------------------------------------------------ messages
  /** After a review fight: every word you failed, with its meaning. */
  function failedBlock(): HTMLElement[] {
    const g = gm();
    if (!g.dungeon || !isRevisionKind(g.dungeon.kind)) return [];
    const failed = g.review_failed_words;
    if (!failed.length) return [h("p", { class: "outcome-line" }, "No words failed. Perfect review!")];
    return [h("div", { class: "panel failed" }, h("h2", null, `Words you failed (${failed.length})`),
      ...failed.map(([w, t]) => h("div", { class: "failed-row" }, h("b", null, w), h("span", { class: "muted" }, t))))];
  }

  function renderMessage() {
    const g = gm();
    clear(root);
    const m = message!;
    const body = h("div", { class: "scroll-body stack center" });
    const btns = h("div", { class: "stack" });
    if (m.defeat) {
      body.append(heroImg("hero-msg"), h("h2", null, "Defeated"),
        h("p", { class: "muted" }, "You wake up healed. The monster has recovered too. Use your missed words as practice and try again."), ...failedBlock());
      btns.append(
        h("button", { class: "btn primary wide", type: "button", onclick: () => { try { g.retry(); newQuestion(); go("fight"); } catch (e) { fail(e); } } }, "Try again"),
        h("button", { class: "btn wide", type: "button", onclick: () => go("shop") }, "Visit the shop"),
        h("button", { class: "btn wide", type: "button", onclick: () => { g.leave(); go("map"); } }, "Back to the map"));
    } else {
      const o = m.outcome!;
      const key = o.kind === "treasure" ? "treasure" : o.kind === "rest" ? "rest" : g.battle?.monster.spec.key ?? "slime";
      const place = (o.kind === "treasure" || o.kind === "rest") && sceneKey(o.kind, g.dungeon?.key);   // the room's picture is the backdrop
      body.append(place ? h("span") : o.kind === "treasure" || o.kind === "rest" ? sprite(spritePixels(key), "big") : monsterSprite(key, "big dead"),
        h("h2", null, o.kind === "treasure" || o.kind === "rest" ? null : picIf("victory", "victory-img"), o.dungeon_completed ? "Dungeon complete!" : o.kind === "treasure" ? "Treasure!" : o.kind === "rest" ? "A moment of rest" : "Victory!"),
        h("p", { class: "muted" }, o.title),
        ...outcomeMessages(o).map((t) => h("p", { class: "outcome-line" }, t)));
      body.append(...failedBlock());
      if (o.dungeon_completed) body.append(h("p", { class: "muted" }, `This run: ${o.run.monsters ?? 0} monsters · ${o.run.correct ?? 0} right, ${o.run.wrong ?? 0} wrong${g.dungeon && isRevisionKind(g.dungeon.kind) ? "" : ` · ${o.run.xp ?? 0} XP · ${o.run.coins ?? 0} coins`}`));
      const next = g.dungeon && !o.dungeon_completed ? (dungeonEndless(g.dungeon) ? "Next floor" : "Next room") : null;
      if (next) btns.append(h("button", { class: "btn primary wide", type: "button", onclick: () => begin(g.dungeon!.key) }, next));
      btns.append(h("button", { class: "btn wide" + (next ? "" : " primary"), type: "button", onclick: () => { g.leave(); go("map"); } }, "Back to the map"),
        h("button", { class: "btn wide ghost", type: "button", onclick: () => go("shop") }, "Visit the shop"));
    }
    root.append(body, h("div", { class: "answerbar" + (m.outcome && (m.outcome.kind === "rest" || m.outcome.kind === "treasure") ? " over" : "") }, btns));
  }

  // ------------------------------------------------------------------ shop
  function renderShop() {
    const g = gm();
    const old = root.querySelector(".scroll-body")?.scrollTop ?? 0;
    clear(root);
    const body = h("div", { class: "scroll-body stack" },
      h("header", { class: "top row-top" }, h("button", { class: "btn small", type: "button", onclick: () => go("map") }, "‹ Map"), h("h1", null, "Shop"), h("span", { class: "coins" }, pic("coins", "🪙"), ` ${g.player.coins}`)),
      seg<"buy" | "sell">([["buy", "Buy"], ["sell", "Sell"]], shopMode, (v) => { shopMode = v; renderShop(); }));
    const card = (it: Item, extra: string, action: HTMLElement) =>
      h("div", { class: "shop-item" }, h("span", { class: "si-ico" }, itemIcon(it)),
        h("div", { class: "si-text" }, h("b", null, it.name), h("span", { class: "muted" }, it.description), extra ? h("span", { class: "muted" }, extra) : null), action);
    if (shopMode === "buy") {
      const entries = g.shop();
      const sections: [string, (e: typeof entries[number]) => boolean][] = [
        ["One-time items", (e) => !isEquipment(e.item) && e.item.effect !== "pet_food"], ["Pet food", (e) => e.item.effect === "pet_food"], ["Weapons", (e) => e.item.slot === WEAPON], ["Armor", (e) => e.item.slot === ARMOR],
        ["Charms", (e) => e.item.slot === CHARM], ["Companions", (e) => e.item.slot === COMPANION]];
      for (const [title, pick] of sections) {
        const list = entries.filter(pick);
        if (!list.length) continue;
        body.append(h("h2", null, title));
        for (const e of list) {
          const it = e.item;
          let action: HTMLElement;
          let short = false;
          if (isEquipment(it) && e.owned) {
            action = e.equipped ? h("span", { class: "tag" }, "Equipped") :
              h("button", { class: "btn small", type: "button", onclick: () => { g.equip(it.key); shell.toast(`${it.name} equipped.`); renderShop(); } }, "Equip");
          } else {
            short = !!e.problem && (e.problem.startsWith("Not enough coins") || e.problem.startsWith("Requires level"));   // these two keep the price on the button, the reason goes under the name
            action = h("button", { class: "btn small primary", type: "button", disabled: !!e.problem, title: e.problem ?? "",
              onclick: () => {
                const buy = () => { try { shell.toast(g.buy(it.key)); } catch (err) { fail(err); } renderShop(); };
                if (it.slot === COMPANION && !entries.some((x) => x.item.slot === COMPANION && x.owned)) firstCompanionSheet(it.price, buy);   // the first one comes with a short explanation
                else buy();
              } }, !e.problem || short ? [pic("coins", "🪙"), ` ${e.price}`] : e.problem);
          }
          body.append(card(it, [!isEquipment(it) && e.count ? `You carry ${e.count}` : "", it.level > 1 ? `Level ${it.level}` : "", short ? e.problem! : ""].filter(Boolean).join(" · "), action));
        }
      }
    } else {
      const sell = g.sellable();
      if (!sell.length) body.append(h("p", { class: "muted" }, "Nothing to sell."));
      body.append(h("p", { class: "muted" }, `Items sell for ${Math.round(SELL_FRACTION * 100)}% of their price.`));
      for (const s of sell) {
        body.append(card(s.item, s.count ? `You carry ${s.count}` : s.equipped ? "Currently equipped" : "",
          h("button", { class: "btn small", type: "button", onclick: async () => {
            if ((s.equipped || s.value >= 1000) && !(await shell.confirm(`Sell ${s.item.name}?`, `You get ${s.value} coins.${s.equipped ? " It is equipped right now." : ""}`, "Sell", true))) return;
            try { shell.toast(g.sell(s.item.key)); } catch (err) { fail(err); }
            renderShop();
          } }, "Sell", " ", pic("coins", "🪙"), ` ${s.value}`)));
      }
    }
    root.append(body);
    body.scrollTop = old;
  }

  // ------------------------------------------------------------------ stats
  /** Points chosen on the stats screen but not applied yet: they only count after "Close & confirm". */
  let staged: Record<string, number> = {};
  const stagedTotal = () => Object.values(staged).reduce((a, n) => a + n, 0);

  function renderStats(note = "") {
    const g = gm();
    const p = g.player;
    const old = root.querySelector(".scroll-body")?.scrollTop ?? 0;
    clear(root);
    const left = p.stat_points - stagedTotal();
    const shown = (key: string) => (p.stats as Record<string, number>)[key] + (staged[key] ?? 0);
    const view = Object.fromEntries(STAT_KEYS.map((k) => [k, shown(k)])) as typeof p.stats;
    const stage = (stat: string, n: number) => { staged[stat] = Math.max(0, (staged[stat] ?? 0) + Math.min(n, left)); renderStats(); };
    const unstage = (stat: string) => { staged[stat] = Math.max(0, (staged[stat] ?? 0) - 1); renderStats(); };
    const row = (key: (typeof STAT_KEYS)[number]) => h("div", { class: "shop-item stat-row" },
      h("div", { class: "si-text" },
        h("b", null, `${tl(STAT_NAMES[key])}: ${shown(key)}`, staged[key] ? h("span", { class: "points-hint" }, ` (+${staged[key]})`) : null),
        h("span", { class: "muted" }, STAT_DESCRIPTIONS[key]),
        h("span", { class: "stat-now" }, effectText(key, view, SELL_FRACTION))),
      h("div", { class: "stat-btns" },
        staged[key] ? h("button", { class: "btn small ghost", type: "button", "aria-label": `Take 1 point back from ${tl(STAT_NAMES[key])}`, onclick: () => unstage(key) }, "−1") : null,
        h("button", { class: "btn small", type: "button", disabled: left < 1, "aria-label": `Add 1 point to ${tl(STAT_NAMES[key])}`, onclick: () => stage(key, 1) }, "+1"),
        left > 5 ? h("button", { class: "btn small", type: "button", "aria-label": `Add 5 points to ${tl(STAT_NAMES[key])}`, onclick: () => stage(key, 5) }, "+5") : null));
    const cost = g.respec_cost;
    const spent = STAT_KEYS.reduce((a, k) => a + p.stats[k], 0);
    const respec = async () => {
      if (!(await shell.confirm("Reset your points?", cost ? `This costs ${cost} coins and gives all ${spent} spent points back.` : `The first reset is free. All ${spent} spent points come back.`, cost ? `Pay ${cost}` : "Reset"))) return;
      try { staged = {}; g.respec(); renderStats("Points reset. Spend them again."); } catch (e) { if (e instanceof GameError) renderStats(e.message); else throw e; }
    };
    const confirmAndClose = () => {
      try {
        for (const [stat, n] of Object.entries(staged)) if (n > 0) g.spend_point(stat, n);
      } catch (e) { if (e instanceof GameError) { staged = {}; renderStats(e.message); return; } throw e; }
      staged = {};
      go("map");
    };
    const leave = async () => {
      if (stagedTotal() && !(await shell.confirm("Leave without confirming?", `The points you chose will not be applied: ${stagedTotal()}.`, "Leave"))) return;
      staged = {}; go("map");
    };
    const body = h("div", { class: "scroll-body stack" },
      h("header", { class: "top row-top" }, h("button", { class: "btn small", type: "button", onclick: leave }, "‹ Map"), h("h1", null, "Stats"), h("span", { class: "coins" }, pic("coins", "🪙"), ` ${p.coins}`)),
      h("div", { class: "panel" }, h("div", { class: "name-line" }, h("b", null, `${p.name} · Level ${p.level}`), titleButton("inline")),
        h("p", { class: left ? "points-hint" : "muted" }, left ? `✨ Points to spend: ${left}` : p.stat_points ? "All points placed. Tap Close & confirm to apply them." : "No points to spend. You get 2 per level."),
        note ? h("p", { class: "warn" }, note) : null),
      STAT_KEYS.map(row),
      h("button", { class: "btn ghost", type: "button", disabled: spent === 0 || stagedTotal() > 0, onclick: respec }, cost ? `Reset points (${cost} coins)` : "Reset points (first one is free)"),
      h("button", { class: "btn primary wide", type: "button", onclick: confirmAndClose }, stagedTotal() ? "Close & confirm" : "Close"));
    root.append(body);
    body.scrollTop = old;
  }

  // ------------------------------------------------------------------ gear / inventory
  function renderGear() {
    const g = gm();
    const inv = g.inventory, p = g.player, t = inv.totals();
    clear(root);
    const slot = (name: string): HTMLElement => {
      const key = inv.equipped[name];
      const it = key ? ITEMS[key] : null;
      return h("button", { class: "slot s-" + name + (it ? " filled" : ""), type: "button", "aria-label": it ? `${tl(SLOT_NAMES[name])}: ${tl(it.name)}. ${tl("Tap to unequip")}` : `${tl(SLOT_NAMES[name])}: ${tl("nothing equipped")}`,
        onclick: () => { if (it) { g.unequip(name); renderGear(); } } },
        h("span", { class: "slot-ico" }, it ? itemIcon(it) : SLOT_ICONS[name]), h("span", { class: "slot-name" }, it ? it.name : tl(SLOT_NAMES[name])));
    };
    const bonus: string[] = [];
    if (t.hp) bonus.push(`+${t.hp} HP`); if (t.attack) bonus.push(`+${t.attack} attack`); if (t.reduction) bonus.push(`−${t.reduction} damage taken`);
    if (t.xp_pct) bonus.push(`+${t.xp_pct}% XP`); if (t.coin_pct) bonus.push(`+${t.coin_pct}% coins`); if (t.time) bonus.push(`+${t.time}s per timed word`);
    if (t.phoenix) bonus.push("Phoenix: survive one lethal hit"); if (t.heal_on_correct) bonus.push(`Heal ${t.heal_on_correct} per right answer`);
    if (t.bonus_damage) bonus.push(`+${t.bonus_damage} damage`); if (t.dodge_pct) bonus.push(`${t.dodge_pct}% dodge`); if (t.start_ward) bonus.push("Starts each fight with a ward");

    const bag = g.carried_items();
    const stash = [...inv.owned].map((k) => ITEMS[k]).filter((it) => !inv.is_equipped(it.key));
    root.append(h("div", { class: "scroll-body stack" },
      h("header", { class: "top row-top" }, h("button", { class: "btn small", type: "button", onclick: () => go("map") }, "‹ Map"), h("h1", null, "Gear"), h("span", { class: "coins" }, pic("coins", "🪙"), ` ${p.coins}`)),
      h("div", { class: "doll" + (hasArt("ui", "panel") ? " framed" : "") }, h("div", { class: "doll-left" }, slot("weapon"), slot("armor"), slot("charm"), slot("companion")),
        h("div", { class: "doll-hero" }, heroImg("hero-big"),
          inv.equipped.companion ? h("span", { class: "doll-pet" }, itemIcon(ITEMS[inv.equipped.companion])) : null)),
      h("div", { class: "panel" }, h("div", { class: "name-line" }, h("b", null, `${p.name} · Level ${p.level}`), titleButton("inline")),
        h("p", { class: "muted" }, `HP ${p.max_hp} · Attack ${p.attack_power}`), h("p", { class: "muted" }, bonus.length ? bonus.join(" · ") : "No equipment bonuses yet.")),
      g.petKey ? h("button", { class: "btn wide", type: "button", onclick: () => go("pet") }, pic("pet", "🐾"), " Pet care") : null,
      g.centerList().length ? h("button", { class: "btn wide", type: "button", onclick: () => go("center") }, pic("care_center", "🏡"), " Care center") : null,
      h("h2", null, "Belt"), bag.length ? h("div", { class: "belt" }, bag.map(([it, n]) =>
        h("div", { class: "belt-cell", title: it.description }, h("span", null, itemIcon(it)), h("b", null, `×${n}`), h("small", null, it.name)))) : h("p", { class: "muted" }, "Empty. Potions and scrolls are in the shop."),
      h("h2", null, "Stash"), stash.length ? h("div", { class: "stack" }, stash.map((it) =>
        h("div", { class: "shop-item" }, h("span", { class: "si-ico" }, itemIcon(it)), h("div", { class: "si-text" }, h("b", null, it.name), h("span", { class: "muted" }, it.description)),
          !it.shop && it.level > g.player.level
            ? h("button", { class: "btn small", type: "button", disabled: true }, say("Level {}", String(it.level)))
            : h("button", { class: "btn small", type: "button", onclick: () => { try { g.equip(it.key); } catch (x) { shell.toast(String((x as Error).message)); } renderGear(); } }, "Equip")))) : h("p", { class: "muted" }, "Nothing in the stash.")));
  }

  Object.assign(root, { show, pause });
  return root;
}
