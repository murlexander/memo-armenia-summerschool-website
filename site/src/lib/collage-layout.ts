// Seeded placement solver for the LOST object field. Contract: docs/collage-algorithm.md.
// Ported from prototype/lib/collage-layout.ts without the placeholder-shape atlas logic.

export type VisibleBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Serializable object descriptor, built at build time for the field. */
export type FieldObject = {
  id: string;
  /** Base-aware project URL. */
  href: string;
  /** Short object name, shown as the touch label. */
  label: string;
  /** The object's story, shown on hover and focus with a fine pointer. */
  story?: string;
  projectTitle: string;
  alt: string;
  /** Optimized web image (webp), with a smaller candidate in srcset. Absent for a placeholder. */
  image?: { src: string; srcset: string; width: number; height: number };
  /** Team preview: a circle instead of an object whose project is uncertain (grey) or has none yet (red). */
  placeholder?: 'uncertain' | 'unknown';
  /** Pixel size of the original cut-out. */
  intrinsicSize: { width: number; height: number };
  /** Normalized bounding box of the visible (non-transparent) pixels. */
  visibleAlphaBounds: VisibleBounds;
  visualWeight?: number;
};

/** What the solver and the browser need to lay the field out; the rest of an object is already in the markup. */
export type FieldGeometry = Pick<FieldObject, 'id' | 'label' | 'visualWeight' | 'intrinsicSize' | 'visibleAlphaBounds'>;
export type CollageItem = FieldGeometry;

/**
 * How a card shows its cut-out: one wide stream with a resting label ("single"), several
 * footprints with a resting label on touch ("touch"), or label-free ("fine", and "compact" on phones).
 */
export type CardMode = 'single' | 'touch' | 'fine' | 'compact';

export type CollagePlacement = {
  id: string;
  /** The protected link rectangle. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Size of the visible cut-out before rotation. It is centred on the link rectangle, above the label where one rests. */
  artWidth: number;
  artHeight: number;
  rotation: number;
  layer: number;
  /** Lines of the title resting under the object ("single" and "touch"); absent where none rests. */
  labelLines?: number;
};

export type CollageLayout = {
  canvasHeight: number;
  densityColumns: number;
  placements: CollagePlacement[];
};

export const MIN_TARGET = 48;

const clamp = (minimum: number, value: number, maximum: number) => Math.min(maximum, Math.max(minimum, value));

function hashKey(state: number, key: string) {
  let hash = state;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash;
}

export function randomUnit(seed: number, key: string) {
  return finishUnit(hashKey((2166136261 ^ seed) >>> 0, key));
}

/** randomUnit(seed, `${prefix}${index}`), hashing the prefix once for the solver's many candidates. */
export function seededSequence(seed: number, prefix: string) {
  const state = hashKey((2166136261 ^ seed) >>> 0, prefix);
  return (index: number) => finishUnit(hashKey(state, String(index)));
}

function finishUnit(state: number) {
  let hash = state;
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 2246822507);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 3266489909);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 4294967296;
}

type Rect = { x: number; y: number; width: number; height: number };

function horizontalOverlap(left: { x: number; width: number }, right: { x: number; width: number }, gap: number) {
  return left.x < right.x + right.width + gap && left.x + left.width + gap > right.x;
}

function protectedOverlap(candidate: Rect, placement: Rect, gap: number) {
  return horizontalOverlap(candidate, placement, gap)
    && candidate.y < placement.y + placement.height + gap
    && candidate.y + candidate.height + gap > placement.y;
}

function lowestOpenY(x: number, width: number, height: number, startY: number, placements: Rect[], gap: number) {
  let y = startY;
  for (let step = 0; step <= placements.length; step += 1) {
    const blockers = placements.filter((placement) => protectedOverlap({ x, y, width, height }, placement, gap));
    if (blockers.length === 0) return y;
    y = Math.min(...blockers.map((placement) => placement.y + placement.height + gap));
  }
  return y;
}

const BAND_SPAN = 72;
/** This many centres may share a band of BAND_SPAN; a broad plane of seven or more footprints takes one more. */
const bandCapacity = (densityColumns: number) => (densityColumns >= 7 ? 4 : 3);

/**
 * Whether adding a centre would put more than `capacity` centres within BAND_SPAN of each other,
 * forming a horizontal band. Built once per object from the placed centres; tested per candidate.
 */
function horizontalBandTest(placements: Rect[], capacity: number) {
  const centres = placements.map((placement) => placement.y + placement.height / 2).sort((a, b) => a - b);
  for (let index = 0; index + capacity < centres.length; index += 1) {
    if (centres[index + capacity] - centres[index] < BAND_SPAN) return () => true;
  }
  return (centerY: number) => {
    // Only windows holding the new centre can be new bands. Read their endpoints as if the
    // centre were inserted, rather than allocating slices and a merged array for every candidate.
    let at = 0;
    while (at < centres.length && centres[at] < centerY) at += 1;
    for (let index = Math.max(0, at - capacity); index <= at && index + capacity <= centres.length; index += 1) {
      const first = index === at ? centerY : centres[index];
      const lastIndex = index + capacity;
      const last = lastIndex === at ? centerY : centres[lastIndex - 1];
      if (last - first < BAND_SPAN) return true;
    }
    return false;
  };
}

/** Layout constants shared by the solver, the field and the tests. */
export function layoutMetrics(containerWidth: number) {
  const safeWidth = Math.max(280, containerWidth);
  const gutter = clamp(16, safeWidth * .042, 64);
  const usableWidth = safeWidth - gutter * 2;
  const protectedGap = clamp(4, safeWidth * .005, 9);
  const targetCellWidth = clamp(184, safeWidth * .15, 198);
  // Phones get two footprints from 320px screens up (288px usable; Alex, 2026-12-05); only narrower screens stay a single stream.
  const minimumColumns = usableWidth >= 288 ? 2 : 1;
  const densityColumns = clamp(minimumColumns, Math.floor((usableWidth + protectedGap) / (targetCellWidth + protectedGap)), 8);
  const nominalWidth = (usableWidth - protectedGap * (densityColumns - 1)) / densityColumns;
  // Scattered cut-outs keep this far from the field's sides.
  const edge = clamp(6, safeWidth * .0125, 14);
  return { safeWidth, gutter, usableWidth, protectedGap, densityColumns, nominalWidth, edge };
}

/** Phones with two footprints: no resting labels and no hover card (iOS would need a second tap), just the objects. */
export function fieldMode(layout: Pick<CollageLayout, 'densityColumns'>, touch: boolean): CardMode {
  if (layout.densityColumns === 1) return 'single';
  if (touch) return layout.densityColumns <= 2 ? 'compact' : 'touch';
  return 'fine';
}

// The title that rests under each object in "single" and "touch" mode. These must match `.object-label` in global.css.
/** Its row's padding above the lines (.35rem) and below them (.25rem), at a 16px root. */
const LABEL_PADDING_TOP = 5.6;
const LABEL_PADDING_BOTTOM = 4;
/** One line of the .9rem title at line-height 1.25. */
const LABEL_LINE = 18;
/** Width the title loses beside it: .25rem of padding on each side, the .6rem gap and the 1rem ↗ (12px). */
const LABEL_INSET = 30;
/** A title gets at most this many lines; the card widens until it fits, and CSS clamps whatever still does not. */
export const LABEL_MAX_LINES = 3;
/** A resting title is at least this wide, so a short name stays on one line under a narrow object. */
const LABEL_MIN_WIDTH = 112;
/**
 * Advance widths of the title font, Site Sans (Noto Sans) at weight 650, in em, each class rounded up to its widest
 * member: Latin, Cyrillic and Armenian were measured. Any other character counts as 0.68 em, a capital as 0.85 em.
 */
const GLYPH_WIDTHS: Array<[string, number]> = [
  [' ', .27],
  ['ijl.,:;!\'’լյ', .31],
  ['Ifrt-()[]/"“”ւչշ', .48],
  ['&թֆգդև', .85],
  ['mwMWЖМШЩЫЮжмшщыюфФ№—@%ախպտփԹԽ', 1.08],
];
const GLYPH_EM = new Map(GLYPH_WIDTHS.flatMap(([characters, width]) => [...characters].map((character) => [character, width] as const)));
const LABEL_FONT_SIZE = 14.4;

/** Width of one character of the title, rounded up from the font's own, so an estimate never runs short. */
function glyphWidth(character: string) {
  return (GLYPH_EM.get(character) ?? (character !== character.toLowerCase() ? .85 : .68)) * LABEL_FONT_SIZE;
}

/**
 * How many lines a title takes on a card this wide, breaking between words as the browser does and inside a
 * word only when it is wider than the line (overflow-wrap: anywhere). Never fewer than the browser's lines.
 */
export function labelLineCount(text: string, cardWidth: number) {
  const room = Math.max(1, cardWidth - LABEL_INSET);
  const space = glyphWidth(' ');
  let lines = 1;
  let used = 0;
  for (const word of text.trim().split(/ +/)) {
    const width = [...word].reduce((sum, character) => sum + glyphWidth(character), 0);
    if (used > 0 && used + space + width <= room) {
      used += space + width;
      continue;
    }
    if (used > 0) lines += 1;
    used = 0;
    if (width <= room) {
      used = width;
      continue;
    }
    for (const character of word) {
      const advance = glyphWidth(character);
      if (used > 0 && used + advance > room) {
        lines += 1;
        used = 0;
      }
      used += advance;
    }
  }
  return lines;
}

/** Height of the title row for this many lines; the CSS computes the same from --label-lines. */
export function labelRowHeight(lines: number) {
  return LABEL_PADDING_TOP + LABEL_LINE * lines + LABEL_PADDING_BOTTOM;
}

/** The card width from `minimum` up to `maximum` at which a title first fits in LABEL_MAX_LINES, and its line count there. */
function fitLabel(text: string, minimum: number, maximum: number) {
  let width = minimum;
  while (width < maximum && labelLineCount(text, width) > LABEL_MAX_LINES) width = Math.min(maximum, width + 8);
  return { width, lines: Math.min(LABEL_MAX_LINES, labelLineCount(text, width)) };
}

// Tuning of the scattered plane. See "Placement method" in docs/collage-algorithm.md.
/**
 * A cut-out's visible box gets the area of a square with this share of the nominal footprint as its side:
 * on a phone's two footprints, on a broad plane of six or more, and where a label rests under each object.
 */
const ART_SIDE = .8;
const WIDE_ART_SIDE = .88;
const LABELLED_ART_SIDE = .7;
/** The link rectangle is this share of the cut-out's rotated box, so neighbours can tuck in at the edges. */
const CORE = .78;
/** Under a resting title the link covers more of the cut-out, so neighbours tuck in less; titleRect keeps them off the title itself. */
const LABELLED_CORE = .88;
/** Share of the plane that the rotated boxes fill; sets the height the solver aims for. */
const PACKING = .72;
/** Two rotated boxes may share at most this much of the smaller one: on a phone, and on a broad plane. */
const PAIR_OVERLAP = .16;
const WIDE_PAIR_OVERLAP = .2;
/** All its neighbours together may cover at most this much of one rotated box, as a multiple of the pair limit. */
const TOTAL_OVERLAP = 1.5;
const LAYERS = 8;
const CANDIDATES = 720;
const FIELD_TOP = 10;
const FIELD_BOTTOM = 24;
/** Only so many objects may start in the plane's first strip of this height, so the top is no flat row. */
const LEADING_ROW = 108;
/** Two centres at the same height read as a row: the penalty at no offset, and the offset (px) at which it has fallen to 0.6 of that. */
const ALIGNMENT_WEIGHT = 55;
const ALIGNMENT_SPREAD = 40;
/** Beyond this vertical distance two centres no longer count as aligned (the penalty is under 0.02 there). */
const ALIGNMENT_REACH = 160;
/** Seeded variation of a candidate's score, so equally good spots are not always taken in the same order. */
const SCORE_NOISE = 30;

// The pass that lifts the lowest objects into gaps (fillGaps).
/** How many of the lowest objects it may try to lift. */
const FILL_ROUNDS = 10;
/** A gap counts from this radius, as a share of an object's side. */
const FILL_RADIUS = .35;
/** Grid on which gaps are looked for, in px. */
const FILL_STEP = 16;
/** How many of the widest gaps one object is tried in. */
const FILL_GAPS_TRIED = 4;
/** Where in a gap the object is tried, in steps of 0.4 of the gap's radius: its middle first, then around it. */
const FILL_OFFSETS = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]];
/** Lifting an object may not leave a bare strip taller than this across the whole plane, unless one that tall was there before. */
const FILL_STRIP = 24;

function visibleSize(object: Pick<FieldGeometry, 'intrinsicSize' | 'visibleAlphaBounds'>) {
  return {
    width: Math.max(1, object.intrinsicSize.width * object.visibleAlphaBounds.width),
    height: Math.max(1, object.intrinsicSize.height * object.visibleAlphaBounds.height),
  };
}

/** A placement without its position, plus what the solver needs to keep cut-outs apart. */
type Shape = Omit<CollagePlacement, 'x' | 'y'> & {
  /** Bounding box of the visible cut-out once rotated. */
  boxWidth: number;
  boxHeight: number;
  /** Height of the part of the link rectangle the cut-out is centred in; the rest is the title row. */
  figureHeight: number;
  /** Lines of the resting title, and the height of its row; zero where none rests. */
  labelLines: number;
  labelHeight: number;
};

/** `widest`: how wide a card may grow so that its title fits in LABEL_MAX_LINES; zero where no title rests. */
function shapeOf(object: FieldGeometry, art: { width: number; height: number }, rotation: number, widest: number): Shape {
  const radians = Math.abs(rotation) * Math.PI / 180;
  const boxWidth = art.width * Math.cos(radians) + art.height * Math.sin(radians);
  const boxHeight = art.width * Math.sin(radians) + art.height * Math.cos(radians);
  const core = widest ? LABELLED_CORE : CORE;
  const figureHeight = Math.max(MIN_TARGET, boxHeight * core);
  const width = Math.max(MIN_TARGET, boxWidth * core);
  const label = widest ? fitLabel(object.label, Math.max(width, LABEL_MIN_WIDTH), Math.max(width, LABEL_MIN_WIDTH, widest)) : { width, lines: 0 };
  const labelHeight = label.lines ? labelRowHeight(label.lines) : 0;
  return {
    id: object.id,
    width: label.width,
    height: figureHeight + labelHeight,
    artWidth: art.width,
    artHeight: art.height,
    rotation,
    layer: 1,
    boxWidth,
    boxHeight,
    figureHeight,
    labelLines: label.lines,
    labelHeight,
  };
}

/**
 * Where the lines of a resting title lie on a card at (x, y), inside its row's padding, with 1px to spare: the page
 * rounds rotations and sizes, which can move a cut-out that just touches a title onto it. Null where none rests.
 */
function titleRect(shape: Pick<Shape, 'width' | 'figureHeight' | 'labelLines'>, x: number, y: number): Rect | null {
  if (!shape.labelLines) return null;
  return { x: x + 3, y: y + shape.figureHeight + LABEL_PADDING_TOP - 1, width: shape.width - 6, height: LABEL_LINE * shape.labelLines + 2 };
}

/** The rotated visible box of a shape whose link rectangle starts at (x, y). */
function artBox(shape: Pick<Shape, 'width' | 'boxWidth' | 'boxHeight' | 'figureHeight'>, x: number, y: number): Rect {
  return {
    x: x + (shape.width - shape.boxWidth) / 2,
    y: y + (shape.figureHeight - shape.boxHeight) / 2,
    width: shape.boxWidth,
    height: shape.boxHeight,
  };
}

function intersection(a: Rect, b: Rect) {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

type Metrics = ReturnType<typeof layoutMetrics>;

/** Sizes and overlap grow from a phone's two footprints to a broad plane of six or more. */
function planeTuning({ densityColumns }: Metrics, label: boolean) {
  const roomy = clamp(0, (densityColumns - 2) / 4, 1);
  const pairOverlap = PAIR_OVERLAP + (WIDE_PAIR_OVERLAP - PAIR_OVERLAP) * roomy;
  return {
    side: label ? LABELLED_ART_SIDE : ART_SIDE + (WIDE_ART_SIDE - ART_SIDE) * roomy,
    pairOverlap,
    totalOverlap: pairOverlap * TOTAL_OVERLAP,
  };
}

/** Under 320px: one object after another, each with its title, at a fixed pitch. */
function singleStream(ordered: FieldGeometry[], { gutter, usableWidth, nominalWidth, protectedGap }: Metrics, seed: number) {
  let nextY = 0;
  return ordered.map((object, index) => {
    const weight = clamp(.94, object.visualWeight ?? 1, 1.06);
    const label = fitLabel(object.label, Math.max(MIN_TARGET, Math.min(usableWidth, nominalWidth * (.76 + randomUnit(seed, `${object.id}:width`) * .22) * weight)), usableWidth);
    const { width } = label;
    const labelHeight = labelRowHeight(label.lines);
    const height = Math.max(MIN_TARGET, 260 + randomUnit(seed, `${object.id}:mobile-height`) * 30 + (weight - 1) * 12);
    const scale = 1 + randomUnit(seed, `${object.id}:scale`) * .08;
    const visible = visibleSize(object);
    const fit = Math.min(width * .72 / visible.width, (height - labelHeight) * .8 / visible.height) * scale;
    const rotation = (randomUnit(seed, `${object.id}:rotation`) * 2 - 1) * 4.5;
    const shape = { ...shapeOf(object, { width: visible.width * fit, height: visible.height * fit }, rotation, 0), layer: 1 + Math.floor(randomUnit(seed, `${object.id}:layer`) * LAYERS) };
    const y = Math.max(index * 288 + 8, nextY);
    nextY = y + height + protectedGap;
    return {
      ...shape,
      x: gutter + randomUnit(seed, `${object.id}:mobile-x`) * Math.max(0, usableWidth - width),
      y,
      width,
      height,
      figureHeight: height - labelHeight,
      labelLines: label.lines,
      labelHeight,
    };
  });
}

/** Size, rotation and link rectangle of one object on the scattered plane. */
function scatterShape(object: FieldGeometry, { safeWidth, densityColumns, nominalWidth }: Metrics, seed: number, label: boolean, artSide: number) {
  const visible = visibleSize(object);
  const aspect = visible.width / visible.height;
  const weight = clamp(.94, object.visualWeight ?? 1, 1.06);
  // Equal visible-box area whatever the proportions, so a round, solid object is no bigger than a long, thin one.
  const side = nominalWidth * artSide * (.9 + randomUnit(seed, `${object.id}:width`) * .2) * weight;
  const long = aspect > 2;
  // A long, thin object may run further than a compact one before it is scaled down.
  const maxWidth = densityColumns <= 2 ? safeWidth * (long ? .54 : .45) : nominalWidth * artSide * (long ? 2.1 : 1.7);
  const maxHeight = nominalWidth * artSide * 1.7;
  const fit = Math.min(1, maxWidth / (side * Math.sqrt(aspect)), maxHeight / (side / Math.sqrt(aspect)));
  const art = { width: side * Math.sqrt(aspect) * fit, height: side / Math.sqrt(aspect) * fit };
  const rotation = (randomUnit(seed, `${object.id}:rotation`) * 2 - 1) * (densityColumns <= 2 ? 7 : 8);
  // A card may widen to one footprint so that its title fits in LABEL_MAX_LINES.
  const shape = shapeOf(object, art, rotation, label ? nominalWidth : 0);
  // Small and thin things lie on top of big ones, so where two overlap the big one loses little and the small one nothing.
  const largest = (nominalWidth * artSide * 1.1) ** 2 * 1.2;
  return { ...shape, layer: 1 + Math.floor(LAYERS * (1 - clamp(0, shape.boxWidth * shape.boxHeight / largest, .999))) };
}

type Placed = Shape & Rect & {
  box: Rect;
  title: Rect | null;
  boxArea: number;
  centreX: number;
  centreY: number;
  /** Area of its box that lies under or over its neighbours' boxes. */
  shared: number;
};

/** Two or more footprints: every object looks for its place anywhere on one continuous plane. */
function scatter(ordered: FieldGeometry[], metrics: Metrics, seed: number, label: boolean) {
  const { safeWidth, edge, protectedGap: gap, densityColumns } = metrics;
  const { side, pairOverlap, totalOverlap } = planeTuning(metrics, label);
  const shapes = ordered.map((object) => scatterShape(object, metrics, seed, label, side));
  const filled = shapes.reduce((sum, shape) => sum + shape.boxWidth * shape.boxHeight + shape.width * shape.labelHeight, 0);
  const planeHeight = Math.max(600, filled / ((safeWidth - edge * 2) * PACKING));
  const topCapacity = densityColumns >= 6 ? 3 : 2;
  const placed: Placed[] = [];

  for (const shape of shapes) {
    const { id, width, height } = shape;
    // How far the cut-out's box reaches past its link rectangle, sideways and upwards.
    const overhangX = Math.max(0, (shape.boxWidth - width) / 2);
    const overhangY = Math.max(0, (shape.boxHeight - shape.figureHeight) / 2);
    const minX = edge + overhangX;
    const spanX = Math.max(0, safeWidth - edge - overhangX - width - minX);
    const minY = FIELD_TOP + overhangY;
    const boxArea = shape.boxWidth * shape.boxHeight;
    // Fixed while this object is placed: computed once rather than for each of its candidates.
    const leadingRowFull = placed.filter((placement) => placement.y < LEADING_ROW).length >= topCapacity;
    const createsHorizontalBand = horizontalBandTest(placed, bandCapacity(densityColumns));
    const candidateXUnit = seededSequence(seed, `${id}:candidate-x:`);
    const candidateYUnit = seededSequence(seed, `${id}:candidate-y:`);
    const candidateScoreUnit = seededSequence(seed, `${id}:candidate-score:`);

    let bestX = minX;
    let bestY = Number.NaN;
    let bestScore = Number.POSITIVE_INFINITY;
    candidates: for (let candidateIndex = 0; candidateIndex < CANDIDATES; candidateIndex += 1) {
      const envelopeGrowth = 1 + Math.floor(candidateIndex / 180) * .03;
      const x = minX + candidateXUnit(candidateIndex) * spanX;
      const y = minY + candidateYUnit(candidateIndex) * Math.max(0, planeHeight * envelopeGrowth - height - 20);
      if (y < LEADING_ROW && leadingRowFull) continue;
      const centreX = x + width / 2;
      const centreY = y + height / 2;
      if (createsHorizontalBand(centreY)) continue;
      const box = artBox(shape, x, y);
      const title = titleRect(shape, x, y);

      let nearest = Number.POSITIVE_INFINITY;
      let sharedTotal = 0;
      let alignmentPenalty = 0;
      let crowdingPenalty = 0;
      for (const other of placed) {
        const gapX = Math.max(other.x - (x + width), x - (other.x + other.width));
        const gapY = Math.max(other.y - (y + height), y - (other.y + other.height));
        if (gapX < gap && gapY < gap) continue candidates;
        const shared = intersection(box, other.box);
        if (shared > pairOverlap * Math.min(boxArea, other.boxArea)) continue candidates;
        if (other.shared + shared > totalOverlap * other.boxArea) continue candidates;
        if (coversTitle(box, title, other)) continue candidates;
        sharedTotal += shared;
        const distance = gapX > 0 ? (gapY > 0 ? Math.sqrt(gapX * gapX + gapY * gapY) : gapX) : Math.max(0, gapY);
        nearest = Math.min(nearest, distance);
        // A shared centre line reads as a row, unless the two are at opposite ends of a wide plane.
        const offsetY = Math.abs(centreY - other.centreY);
        if (offsetY < ALIGNMENT_REACH && Math.abs(centreX - other.centreX) < safeWidth * .75) alignmentPenalty += Math.exp(-.5 * (offsetY / ALIGNMENT_SPREAD) ** 2) * ALIGNMENT_WEIGHT;
        crowdingPenalty += Math.max(0, 28 - distance) * .8;
      }
      if (sharedTotal > totalOverlap * boxArea) continue;
      const isolationPenalty = Number.isFinite(nearest) ? Math.max(0, nearest - 36) * 3 : 0;
      const overflowPenalty = Math.max(0, y + height - planeHeight) * 8;
      // The pull towards the top keeps the plane compact: an object takes the highest spot that suits it.
      const score = alignmentPenalty + crowdingPenalty + isolationPenalty + overflowPenalty + y * .35 + candidateScoreUnit(candidateIndex) * SCORE_NOISE;
      if (score < bestScore) {
        bestScore = score;
        bestX = x;
        bestY = y;
      }
    }

    if (!Number.isFinite(bestScore)) {
      // No free spot among the candidates: drop the whole cut-out, label included, into the highest gap that takes it without touching anything.
      const outerWidth = Math.max(width, shape.boxWidth);
      const outerHeight = Math.max(height, (shape.figureHeight + shape.boxHeight) / 2) + overhangY;
      const outers = placed.map((other) => outerRect(other, other.x, other.y));
      const lowestCentre = Math.max(0, ...placed.map((other) => other.centreY));
      for (let fallbackIndex = 0; fallbackIndex < 96; fallbackIndex += 1) {
        const x = minX + randomUnit(seed, `${id}:fallback-x:${fallbackIndex}`) * spanX;
        const outerX = x - overhangX;
        let outerY = lowestOpenY(outerX, outerWidth, outerHeight, leadingRowFull ? LEADING_ROW : FIELD_TOP, outers, gap);
        // Below the lowest centre nothing can form a band, so this ends.
        while (outerY < lowestCentre + BAND_SPAN && createsHorizontalBand(outerY + overhangY + height / 2)) {
          outerY = lowestOpenY(outerX, outerWidth, outerHeight, outerY + 9, outers, gap);
        }
        if (!(outerY + overhangY >= bestY)) {
          bestX = x;
          bestY = outerY + overhangY;
        }
      }
    }

    const box = artBox(shape, bestX, bestY);
    let sharedTotal = 0;
    for (const other of placed) {
      const shared = intersection(box, other.box);
      other.shared += shared;
      sharedTotal += shared;
    }
    placed.push({ ...shape, x: bestX, y: bestY, box, title: titleRect(shape, bestX, bestY), boxArea, centreX: bestX + width / 2, centreY: bestY + height / 2, shared: sharedTotal });
  }
  fillGaps(placed, metrics, { pairOverlap, totalOverlap, topCapacity, gapRadius: metrics.nominalWidth * side * FILL_RADIUS });
  return placed;
}

/** Whether a cut-out's box lies on a neighbour's title, or the neighbour's box on its title. */
function coversTitle(box: Rect, title: Rect | null, other: Pick<Placed, 'box' | 'title'>) {
  return (other.title !== null && intersection(box, other.title) > 0) || (title !== null && intersection(other.box, title) > 0);
}

/** Distance from a point to a rectangle; zero inside it. */
function distanceTo(box: Rect, x: number, y: number) {
  const dx = Math.max(box.x - x, 0, x - box.x - box.width);
  const dy = Math.max(box.y - y, 0, y - box.y - box.height);
  return Math.sqrt(dx * dx + dy * dy);
}

/** Height of the tallest strip across the whole plane that no box reaches into. */
function bareStrip(boxes: Rect[]) {
  const sorted = [...boxes].sort((a, b) => a.y - b.y);
  let covered = sorted[0].y + sorted[0].height;
  let tallest = 0;
  for (const box of sorted) {
    tallest = Math.max(tallest, box.y - covered);
    covered = Math.max(covered, box.y + box.height);
  }
  return tallest;
}

/** The widest empty spots: grid points farther than `least` from every box and from the plane's sides and foot. Widest first. */
function emptySpots(boxes: Rect[], width: number, foot: number, least: number) {
  const spots: Array<{ x: number; y: number; radius: number }> = [];
  for (let y = FILL_STEP; y < foot - least; y += FILL_STEP) {
    if (y <= least) continue;
    // Only boxes that reach this close to the row can rule a point out.
    const near = boxes.filter((box) => box.y - least < y && box.y + box.height + least > y);
    for (let x = FILL_STEP; x < width - least; x += FILL_STEP) {
      if (x <= least || near.some((box) => distanceTo(box, x, y) <= least)) continue;
      let radius = Math.min(x, width - x, y, foot - y);
      for (const box of boxes) radius = Math.min(radius, distanceTo(box, x, y));
      spots.push({ x, y, radius });
    }
  }
  return spots.sort((a, b) => b.radius - a.radius);
}

/**
 * The greedy pass leaves gaps that no later candidate happened to hit. This takes the objects at the foot
 * of the plane, lowest first, and sets each into the widest gap higher up that takes it under the same
 * rules. It closes the largest holes and shortens the field; an object that fits nowhere stays where it was.
 */
function fillGaps(placed: Placed[], { safeWidth, edge, protectedGap: gap, densityColumns }: Metrics, rules: { pairOverlap: number; totalOverlap: number; topCapacity: number; gapRadius: number }) {
  if (placed.length < 2) return;
  const settled = new Set<Placed>();
  const widestStrip = Math.max(FILL_STRIP, bareStrip(placed.map((shape) => shape.box)));
  for (let round = 0; round < FILL_ROUNDS && settled.size < placed.length; round += 1) {
    const mover = placed.reduce<Placed | undefined>((lowest, shape) => (!settled.has(shape) && (!lowest || shape.box.y + shape.box.height > lowest.box.y + lowest.box.height) ? shape : lowest), undefined)!;
    settled.add(mover);
    const others = placed.filter((shape) => shape !== mover);
    const floor = Math.max(...others.map((shape) => shape.box.y + shape.box.height));
    const spots = emptySpots(others.map((shape) => shape.box), safeWidth, floor, rules.gapRadius);
    if (spots.length === 0) break;
    for (const other of others) other.shared = others.reduce((sum, shape) => (shape === other ? sum : sum + intersection(other.box, shape.box)), 0);
    const overhangX = Math.max(0, (mover.boxWidth - mover.width) / 2);
    const overhangY = Math.max(0, (mover.boxHeight - mover.figureHeight) / 2);
    const leadingRowFull = others.filter((shape) => shape.y < LEADING_ROW).length >= rules.topCapacity;
    const createsHorizontalBand = horizontalBandTest(others, bandCapacity(densityColumns));

    let best: { x: number; y: number; shared: number } | undefined;
    const tried: typeof spots = [];
    for (const spot of spots) {
      // Neighbouring grid points describe the same gap: skip those inside one already tried.
      if (tried.some((other) => (other.x - spot.x) ** 2 + (other.y - spot.y) ** 2 < other.radius ** 2)) continue;
      if (tried.push(spot) > FILL_GAPS_TRIED) break;
      for (const [stepX, stepY] of FILL_OFFSETS) {
        const x = clamp(edge + overhangX, spot.x + stepX * spot.radius * .4 - mover.width / 2, Math.max(edge + overhangX, safeWidth - edge - overhangX - mover.width));
        const y = Math.max(FIELD_TOP + overhangY, spot.y + stepY * spot.radius * .4 - mover.figureHeight / 2);
        const box = artBox(mover, x, y);
        const title = titleRect(mover, x, y);
        if (Math.max(y + mover.height, box.y + box.height) > floor) continue;
        if (y < LEADING_ROW && leadingRowFull) continue;
        if (createsHorizontalBand(y + mover.height / 2)) continue;
        let sharedTotal = 0;
        const fits = others.every((other) => {
          const gapX = Math.max(other.x - (x + mover.width), x - (other.x + other.width));
          const gapY = Math.max(other.y - (y + mover.height), y - (other.y + other.height));
          if (gapX < gap && gapY < gap) return false;
          if (coversTitle(box, title, other)) return false;
          const shared = intersection(box, other.box);
          sharedTotal += shared;
          return shared <= rules.pairOverlap * Math.min(mover.boxArea, other.boxArea) && other.shared + shared <= rules.totalOverlap * other.boxArea;
        });
        if (fits && sharedTotal <= rules.totalOverlap * mover.boxArea && (!best || sharedTotal < best.shared)) best = { x, y, shared: sharedTotal };
      }
      if (best) break;
    }
    // Not if it was the bridge to an object lower down, which would be left under a bare strip.
    if (!best || bareStrip([...others.map((shape) => shape.box), artBox(mover, best.x, best.y)]) > widestStrip) continue;
    mover.x = best.x;
    mover.y = best.y;
    mover.box = artBox(mover, best.x, best.y);
    mover.title = titleRect(mover, best.x, best.y);
    mover.centreX = best.x + mover.width / 2;
    mover.centreY = best.y + mover.height / 2;
  }
  for (const shape of placed) shape.shared = placed.reduce((sum, other) => (other === shape ? sum : sum + intersection(shape.box, other.box)), 0);
}

/** Everything a card shows: its link rectangle, title row and the cut-out's rotated box. */
function outerRect(shape: Shape, x: number, y: number): Rect {
  const box = artBox(shape, x, y);
  const left = Math.min(x, box.x);
  const top = Math.min(y, box.y);
  return {
    x: left,
    y: top,
    width: Math.max(x + shape.width, box.x + box.width) - left,
    height: Math.max(y + shape.height, box.y + box.height) - top,
  };
}

/**
 * Lays the field out for a width. `touch` tells whether cards rest with a title under them
 * (see fieldMode), which the solver then keeps clear as part of each link rectangle.
 */
export function createCollageLayout(objects: CollageItem[], containerWidth: number, seed: number, touch = false): CollageLayout {
  const metrics = layoutMetrics(containerWidth);
  const { densityColumns } = metrics;
  const mode = fieldMode({ densityColumns }, touch);
  const ordered = [...objects].sort((a, b) => randomUnit(seed, `${a.id}:order`) - randomUnit(seed, `${b.id}:order`));
  const solved = mode === 'single' ? singleStream(ordered, metrics, seed) : scatter(ordered, metrics, seed, mode === 'touch');
  const bottom = Math.max(0, ...solved.map((shape) => {
    const outer = outerRect(shape, shape.x, shape.y);
    return outer.y + outer.height;
  }));
  return {
    canvasHeight: Math.ceil(bottom + FIELD_BOTTOM),
    densityColumns,
    placements: solved.map(({ id, x, y, width, height, artWidth, artHeight, rotation, layer, labelLines }) => ({ id, x, y, width, height, artWidth, artHeight, rotation, layer, ...(labelLines ? { labelLines } : {}) })),
  };
}

/** Width range of the hover story card; must match `.object-story` in global.css (17rem–22rem). */
const STORY_MIN_WIDTH = 272;
const STORY_MAX_WIDTH = 352;
const STORY_EDGE = 8;

/**
 * Which edge of its object the hover story card hangs from. Centred by default; anchored to the
 * object's left or right edge when a centred card would cross the field's edge, which clips it.
 */
export function storyAlignment(card: { x: number; width: number }, fieldWidth: number): 'start' | 'center' | 'end' {
  const story = Math.min(STORY_MAX_WIDTH, Math.max(card.width, STORY_MIN_WIDTH));
  const centre = card.x + card.width / 2;
  if (centre - story / 2 < STORY_EDGE) return 'start';
  if (centre + story / 2 > fieldWidth - STORY_EDGE) return 'end';
  return 'center';
}

/** The build lays the field out at this width and seed; the visitor's browser then lays it out again. */
export const SERVER_WIDTH = 1024;
export const SERVER_SEED = 20261112;
/** A placeholder circle fills its link rectangle rather than the box an object would, so it reads as a marker. */
export const CIRCLE_SCALE = CORE;

/** Inline styles and attributes of one card, shared by the build's markup and the browser's layout. */
export function cardLayout(object: Pick<FieldGeometry, 'intrinsicSize' | 'visibleAlphaBounds'>, placement: CollagePlacement, fieldWidth: number, index: number) {
  const bounds = object.visibleAlphaBounds;
  // The whole image, sized so that its visible pixels measure artWidth × artHeight and sit in the middle.
  const width = placement.artWidth * object.intrinsicSize.width / visibleSize(object).width;
  const height = width * object.intrinsicSize.height / object.intrinsicSize.width;
  const offsetX = (.5 - (bounds.x + bounds.width / 2)) * width;
  const offsetY = (.5 - (bounds.y + bounds.height / 2)) * height;
  return {
    style: `left:${placement.x}px;top:${placement.y}px;width:${placement.width}px;height:${placement.height}px;z-index:${placement.layer};`
      + `--object-rotation:${placement.rotation.toFixed(2)}deg`
      + (placement.labelLines ? `;--label-lines:${placement.labelLines}` : ''),
    storyAlign: storyAlignment(placement, fieldWidth),
    circleStyle: `width:${(placement.artWidth * CIRCLE_SCALE).toFixed(1)}px;height:${(placement.artHeight * CIRCLE_SCALE).toFixed(1)}px`,
    sizes: `${Math.ceil(width)}px`,
    loading: index < 8 ? 'eager' as const : 'lazy' as const,
    imageStyle: `width:${width.toFixed(1)}px;height:${height.toFixed(1)}px;`
      + `transform:translate(calc(-50% + ${offsetX.toFixed(1)}px), calc(-50% + ${offsetY.toFixed(1)}px))`,
  };
}
