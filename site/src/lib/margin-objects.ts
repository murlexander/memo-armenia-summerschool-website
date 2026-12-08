// Where the longread's margin objects stand (MarginObjects.astro): a few found objects beside the text, about one
// per screen, each in a free place of a margin. Pure geometry (no DOM), so the unit tests run in plain Node.
// All coordinates share one origin, the top left corner of the text column.
//
// The text is cut into bands of equal height from its top, and each band holds at most one object. Everything
// random about a band (its place, size, tilt, object) is drawn from the seed and the band's number alone, so a
// change further up the page, or one band losing its place to a photo, never rearranges the others.
// An object is as large as its margin allows (sizeRange): today's small marks in a narrow margin, up to 220px
// where there is room, and it stands on the side of its strip nearest the text.

export type Rect = { x: number; y: number; width: number; height: number };

/** A free strip of one margin: `x` is its left edge, the text is on its `side`'s opposite. */
export type Lane = { side: 'left' | 'right'; x: number; width: number };

export type MarginItem = { id: string };

export type MarginPlacement = {
  id: string;
  /** The band the object stands in, counted from the top of the text. */
  band: number;
  side: Lane['side'];
  x: number;
  y: number;
  size: number;
  rotation: number;
};

/** Narrower than this, a margin holds nothing. */
export const MIN_LANE = 104;
/** The side of an object's square in a narrow margin, before the lane narrows it further. */
export const SIZE = { min: 88, max: 136 };
/** The largest an object gets, in a margin with room for it. */
export const SIZE_CAP = 220;
/** The largest object takes this share of its lane's width. */
export const LANE_SHARE = 0.75;
/** How far from the text side of its lane an object may stand. */
export const DRIFT = 90;
/** One object per band of this height. */
export const BAND = 1400;
/** The least clear height between two objects that follow each other. */
export const MIN_GAP = 420;
/** Room under an object for its name, which shows on hover. */
export const CAPTION = 44;
/** Clear space kept around an object: its tilt and shadow reach a little past its square. */
export const CLEARANCE = 24;
/** The first object stands at least this far below the top of the text. */
const LEAD = 160;
const MAX_TILT = 9;
/** When a photo stands where a band's object would, the object tries this much higher and lower, step by step. */
const STEP = 110;

/** A number in [0, 1) for a seed and a key; the same pair always gives the same number. */
export function seededUnit(seed: number, key: string): number {
  let hash = (2166136261 ^ seed) >>> 0;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 2246822507);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 3266489909);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 4294967296;
}

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * The sizes a lane's objects take: three quarters of its width at most, never under SIZE.max nor over SIZE_CAP,
 * and down to about two thirds of that, as SIZE.min is of SIZE.max. A lane narrower than SIZE.max keeps the
 * small sizes and narrows them itself.
 */
export function sizeRange(laneWidth: number): { min: number; max: number } {
  const max = Math.min(SIZE_CAP, Math.max(SIZE.max, laneWidth * LANE_SHARE));
  return { min: (max * SIZE.min) / SIZE.max, max };
}

/** The space an object claims: its square with the clearance around it and the room for its name below. */
export function claimed(placement: Pick<MarginPlacement, 'x' | 'y' | 'size'>): Rect {
  return {
    x: placement.x - CLEARANCE,
    y: placement.y - CLEARANCE,
    width: placement.size + 2 * CLEARANCE,
    height: placement.size + CAPTION + 2 * CLEARANCE,
  };
}

export type MarginInput = {
  /** The objects that may be shown, in a stable order. */
  items: MarginItem[];
  /** The free strip of each margin; a strip narrower than MIN_LANE is ignored. */
  lanes: Lane[];
  /** The text's vertical extent. */
  top: number;
  bottom: number;
  /** What already reaches into the margins: photos beside the text, wide photos. */
  obstacles: Rect[];
  seed: number;
  /** The object each band showed last time (band → id): it keeps it while the text is resized or grows. */
  kept?: ReadonlyMap<number, string>;
};

export function placeMarginObjects({ items, lanes, top, bottom, obstacles, seed, kept }: MarginInput): MarginPlacement[] {
  const usable = lanes.filter((lane) => lane.width >= MIN_LANE);
  if (usable.length === 0 || items.length === 0) return [];
  const placements: MarginPlacement[] = [];
  const unused = new Map(items.map((item) => [item.id, item]));
  // An object a band already showed waits for that band.
  const reserved = new Set([...(kept?.values() ?? [])].filter((id) => unused.has(id)));
  const firstSide = Math.floor(seededUnit(seed, 'side') * usable.length);
  const freedom = BAND - MIN_GAP - SIZE_CAP - CAPTION;

  for (let band = 0; unused.size > 0; band += 1) {
    const bandTop = top + LEAD + band * BAND;
    if (bandTop + SIZE.min + CAPTION > bottom) break;
    const unit = (key: string) => seededUnit(seed, `${band}:${key}`);
    const order = usable.map((_, index) => usable[(firstSide + band + index) % usable.length]);

    // The band's own side first, a little higher or lower if a photo stands there; only then the other side.
    let placed: Omit<MarginPlacement, 'id'> | undefined;
    for (const lane of order) {
      const sizes = sizeRange(lane.width);
      const size = Math.round(Math.min(sizes.min + unit('size') * (sizes.max - sizes.min), lane.width));
      // The last band ends with the text, so a short text still gets its object.
      const reach = Math.min(freedom, bottom - bandTop - size - CAPTION);
      if (reach < 0) continue;
      const start = Math.min(bandTop + unit('y') * freedom, bandTop + reach);
      // Near the text: the left lane's objects keep to its right side, the right lane's to its left.
      const drift = unit(`x:${lane.side}`) * Math.min(DRIFT, lane.width - size);
      const x = lane.side === 'left' ? lane.x + lane.width - size - drift : lane.x + drift;
      for (let step = 0; step * STEP <= reach && !placed; step += 1) {
        for (const y of step === 0 ? [start] : [start + step * STEP, start - step * STEP]) {
          if (y < bandTop || y > bandTop + reach) continue;
          const candidate = { band, side: lane.side, x: Math.round(x), y: Math.round(y), size, rotation: Math.round((unit('tilt') * 2 - 1) * MAX_TILT * 10) / 10 };
          if (obstacles.some((obstacle) => overlaps(claimed(candidate), obstacle))) continue;
          placed = candidate;
          break;
        }
      }
      if (placed) break;
    }
    if (!placed) continue;

    // The object this band showed before, if any; otherwise any that is left.
    const before = kept?.get(band);
    let item = before === undefined ? undefined : unused.get(before);
    if (!item) {
      const left = [...unused.values()].filter(({ id }) => !reserved.has(id));
      if (left.length === 0) continue;
      item = left[Math.floor(unit('item') * left.length)];
    }
    unused.delete(item.id);
    reserved.delete(item.id);
    placements.push({ id: item.id, ...placed });
  }
  return placements;
}
