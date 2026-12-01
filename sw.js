// Service worker: precache everything (the app is tiny), cache-first, works offline.
const VERSION = "d59bb82f7e";
const CACHE = "wordsnswords-" + VERSION;
const FILES = ["./","app.js","art/backgrounds/cathedral.webp","art/backgrounds/cellar.webp","art/backgrounds/citadel.webp","art/backgrounds/forest.webp","art/backgrounds/library.webp","art/backgrounds/rest_indoor.webp","art/backgrounds/rest_outdoor.webp","art/backgrounds/review.webp","art/backgrounds/tower.webp","art/backgrounds/treasure_indoor.webp","art/backgrounds/treasure_outdoor.webp","art/companions/baby_dragon.webp","art/companions/hawk.webp","art/companions/owl.webp","art/companions/pixie.webp","art/companions/shadow_cat.webp","art/companions/stone_turtle.webp","art/heroes/f.webp","art/heroes/f_armour.webp","art/heroes/f_armour_sword.webp","art/heroes/f_sword.webp","art/heroes/m.webp","art/heroes/m_armour.webp","art/heroes/m_armour_sword.webp","art/heroes/m_sword.webp","art/items/big_potion.webp","art/items/chainmail.webp","art/items/count_rune.webp","art/items/dragon_fang.webp","art/items/dragon_scale.webp","art/items/fire_bomb.webp","art/items/golden_idol.webp","art/items/iron_sword.webp","art/items/leather_vest.webp","art/items/letter_scroll.webp","art/items/lightning.webp","art/items/lucky_clover.webp","art/items/meteor.webp","art/items/oracle_eye.webp","art/items/passage_scroll.webp","art/items/phoenix_feather.webp","art/items/plate_armor.webp","art/items/runed_blade.webp","art/items/sages_ring.webp","art/items/small_potion.webp","art/items/steel_blade.webp","art/items/time_amulet.webp","art/items/ward_scroll.webp","art/items/wisdom_tome.webp","art/items/wooden_sword.webp","art/monsters/abyssal_bishop.webp","art/monsters/barnacle_crawler.webp","art/monsters/bat.webp","art/monsters/book_mimic.webp","art/monsters/dragon.webp","art/monsters/drowned_acolyte.webp","art/monsters/drowned_knight.webp","art/monsters/dust_moth.webp","art/monsters/forgotten_scribe.webp","art/monsters/golem.webp","art/monsters/guardian.webp","art/monsters/ink_raven.webp","art/monsters/ink_slime.webp","art/monsters/librarian.webp","art/monsters/page_wraith.webp","art/monsters/paper_goblin.webp","art/monsters/quill_stalker.webp","art/monsters/review_guru.webp","art/monsters/siren.webp","art/monsters/tome_knight.webp","art/monsters/treant.webp","art/monsters/warlord.webp","art/monsters/witch.webp","art/monsters/wolf.webp","art/monsters/wraith.webp","art/ui/empty_armor.webp","art/ui/empty_charm.webp","art/ui/empty_companion.webp","art/ui/empty_weapon.webp","art/ui/panel.webp","art/ui/slot_armor.webp","art/ui/slot_square.webp","art/ui/slot_weapon.webp","firebase-config.json","hero.png","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png","index.html","languages/fr-en/prompt.txt","languages/lv-lt/prompt.txt","languages/pl-en/prompt.txt","manifest.webmanifest","styles.css"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => (k.startsWith("fiszki-") || k.startsWith("wordsnswords-")) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
const USERS = "wns-users";   // word lists: fetched fresh when online, the last copy when offline
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (new URL(req.url).pathname.includes("/users/")) {
    e.respondWith(
      fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(USERS).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => caches.match(req).then((hit) => hit || Response.error())),
    );
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).catch(() => (req.mode === "navigate" ? caches.match("index.html") : Response.error()));
    }),
  );
});
