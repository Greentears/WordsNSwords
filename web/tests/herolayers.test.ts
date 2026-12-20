import { test } from "node:test";
import assert from "node:assert/strict";
import HERO_LAYERS from "../src/herolayers.json";
import { planHero, weaponStyle, type HeroLayers } from "../src/core/herolayers";

const layers: HeroLayers = {
  m: { body: { bare: "m_body.webp", chainmail: "m_chain.webp" }, fist: [[0.6, 0.5], [0.8, 0.5], [0.8, 0.6], [0.6, 0.6]], grip: { x: 0.7, y: 0.55, scale: 0.4, angle: 20 } },
  weapons: { iron_sword: { handle: [0.3, 0.9] } },
};

test("no layers shipped: the old whole pictures are used", () => {
  assert.deepEqual(planHero({}, "m", null, null), null);
});

test("body by armour, a weapon needs the fist and the grip", () => {
  assert.deepEqual(planHero(layers, "m", null, null), { body: "m_body.webp" });
  assert.equal(planHero(layers, "m", "chainmail", null)?.body, "m_chain.webp");
  assert.equal(planHero(layers, "m", "plate_armor", null), null);      // no body for that armour yet: the old pictures
  assert.equal(planHero(layers, "f", null, null), null);               // no layers for her yet
  assert.equal(planHero(layers, null, null, null), null);
  const noGrip: HeroLayers = { m: { body: { bare: "b.webp" } } };
  assert.equal(planHero(noGrip, "m", null, "iron_sword"), null);
  assert.deepEqual(planHero(noGrip, "m", null, null), { body: "b.webp" });
});

test("the weapon: handle on the grip point, the fist clipped over it", () => {
  const p = planHero(layers, "m", "chainmail", "iron_sword")!;
  assert.equal(p.fist, "polygon(60% 50%, 80% 50%, 80% 60%, 60% 60%)");
  assert.equal(p.weapon?.key, "iron_sword");
  assert.deepEqual(p.weapon?.style, { position: "absolute", left: "70%", top: "55%", width: "40%", height: "auto", "transform-origin": "30% 90%", transform: "translate(-30%, -90%) rotate(20deg)" });
  assert.equal(weaponStyle({ x: 0.5, y: 0.5, scale: 0.3, angle: 0 }, [0.5, 0.85])["transform-origin"], "50% 85%");
  assert.equal(planHero(layers, "m", null, "tower_blade"), null);      // no handle placed for it: the old pictures
});

test("the layers are off for now: nothing shipped, so the old whole pictures are used", () => {
  assert.deepEqual(HERO_LAYERS, {});
  for (const g of ["f", "m"]) assert.equal(planHero(HERO_LAYERS as unknown as HeroLayers, g, "chainmail", "iron_sword"), null);
});
