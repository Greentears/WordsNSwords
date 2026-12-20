/**
 * The hero as LAYERS instead of one picture per gear combination (inactive until src/herolayers.json has a hero).
 *
 *   back    the body (one picture per armour set), the weapon hand a closed fist
 *   weapon  the weapon's own icon, its handle put on the fist
 *   front   the fist again: a copy of the body clipped to the fist, drawn over the weapon, so the fingers close around the handle
 *
 * All pictures have the same size (195 x 512). The numbers are fractions (0..1) of the picture, so they do not depend on the size
 * it is shown at. See src/herolayers.json.
 */
export interface HeroLook {
  /** the body pictures (files in art/heroes/layers/): "bare", and one per armour item key */
  body: Record<string, string>;
  /** the fist, as a polygon [[x, y], ...] */
  fist?: [number, number][];
  /** where the weapon's handle goes, how wide the weapon icon is (fraction of the picture width) and how it leans (degrees, + = clockwise) */
  grip?: { x: number; y: number; scale: number; angle: number };
}
export interface HeroLayers {
  [gender: string]: HeroLook | Record<string, { handle: [number, number] }> | undefined;
}
export interface WeaponFit { handle: [number, number] }

export interface LayerPlan {
  body: string;
  /** clip-path of the front fist layer */
  fist?: string;
  weapon?: { key: string; style: Record<string, string> };
}

const pc = (n: number): string => `${+(n * 100).toFixed(2)}%`;

/** The style that puts a weapon icon's handle on the grip point of the picture. */
export function weaponStyle(grip: NonNullable<HeroLook["grip"]>, handle: [number, number]): Record<string, string> {
  return {
    position: "absolute", left: pc(grip.x), top: pc(grip.y), width: pc(grip.scale), height: "auto",
    "transform-origin": `${pc(handle[0])} ${pc(handle[1])}`,
    transform: `translate(${pc(-handle[0])}, ${pc(-handle[1])}) rotate(${grip.angle}deg)`,
  };
}

/** What to draw for this gear, or null when there are no layers for it (then the old whole pictures are used). */
export function planHero(layers: HeroLayers, gender: string | null, armourKey: string | null, weaponKey: string | null): LayerPlan | null {
  const look = gender ? (layers[gender] as HeroLook | undefined) : undefined;
  if (!look || !look.body) return null;
  const body = look.body[armourKey ?? "bare"];
  if (!body) return null;
  if (!weaponKey) return { body };
  if (!look.grip || !look.fist || look.fist.length < 3) return null;   // a weapon needs a fist and a grip point
  const fits = (layers.weapons ?? {}) as Record<string, WeaponFit>;
  const handle = fits[weaponKey]?.handle;
  if (!handle) return null;   // a weapon whose handle was not placed yet (a staff, a bow...) keeps the old pictures
  return { body, fist: `polygon(${look.fist.map(([x, y]) => `${pc(x)} ${pc(y)}`).join(", ")})`, weapon: { key: weaponKey, style: weaponStyle(look.grip, handle) } };
}
