import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { cardLayout, createCollageLayout, layoutMetrics, MIN_TARGET, randomUnit, readingOrder, seededSequence, storyAlignment, type CollageItem, type CollagePlacement } from './collage-layout.ts';

// Visible proportions (width / height) from a tall bottle to a folding rule, like the real cut-outs.
const ASPECTS = [1, .7, 1.3, .5, 2, 1.1, .32, 3.1, .9, 1.8, 7.9];

const makeObjects = (count: number, digits = 4): CollageItem[] => Array.from({ length: count }, (_, index) => {
  const aspect = ASPECTS[index % ASPECTS.length];
  // A cut-out with transparent padding, off-centre for every third object.
  const bounds = index % 3 === 0 ? { x: .05, y: .2, width: .7, height: .75 } : { x: .1, y: .1, width: .8, height: .8 };
  return {
    id: `o${String(index + 1).padStart(digits, '0')}`,
    visualWeight: .9 + (index % 7) * .03,
    intrinsicSize: { width: Math.round(1200 * Math.sqrt(aspect) / bounds.width), height: Math.round(1200 / Math.sqrt(aspect) / bounds.height) },
    visibleAlphaBounds: bounds,
  };
});

const objects = makeObjects(30);

/**
 * The overlap limits at a width, derived from the footprint count as the solver does: two cut-outs may share at most
 * 16% of the smaller box on two footprints, rising to 20% at six or more; all neighbours together may cover at most
 * one and a half times that share of one box.
 */
function overlapLimits(width: number) {
  const roomy = Math.min(1, Math.max(0, (layoutMetrics(width).densityColumns - 2) / 4));
  const pair = .16 + (.2 - .16) * roomy;
  return { pair, total: pair * 1.5 };
}

type Rect = { x: number; y: number; width: number; height: number };
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
const shared = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
  * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** Bounding box of the rotated visible cut-out, as the browser draws it: centred on the card. */
function drawnBox(placement: CollagePlacement): Rect {
  const radians = Math.abs(placement.rotation) * Math.PI / 180;
  const width = placement.artWidth * Math.cos(radians) + placement.artHeight * Math.sin(radians);
  const height = placement.artWidth * Math.sin(radians) + placement.artHeight * Math.cos(radians);
  return { x: placement.x + (placement.width - width) / 2, y: placement.y + (placement.height - height) / 2, width, height };
}

test('the solved geometry is pinned', () => {
  const set = makeObjects(36, 3);
  // SHA-256 of JSON.stringify(createCollageLayout(...)). Covers every placement, visual trait, ordering and
  // canvas size, beyond the collision constraints. Replace these only for a deliberate change to the
  // arrangement, and say why in the commit.
  const baseline: Record<string, string> = {
    '300:223': '8ad8b2661c67f41ccb4c917044eb5439763755fd6d77effc670f9a601711ef5f',
    '300:71391': 'ec0b3e1fbe0af7c57ec429f7919cf489557b8daa4b24045d32459de1fa81a923',
    '300:44109': '2f6723f041e9acc7a4eac935c8fafe36ade38fa1ce8cece30ab8c05cdc0bf312',
    '390:223': 'bb81b5c9aef24f90d5709cb10c7476c1e6cc941a0c426fd6c052448431afd254',
    '390:71391': '0201d48e4e5ad8ac5bd83ebf82f95c263bf0cadac89c014d06453adad760f62b',
    '390:44109': 'a9e9dfb17fc61c02e0c35ea7a025e4e4ad46e0e06c416b46da6a6c900a360cdc',
    '768:223': '8e7b5150b71dd642c14e7b37e885c7aba21779b9956c3715cdde5a386544ab86',
    '768:71391': '8def48db168c40873f49162e6a05dc11244d6f4772ba0689b8e1b9c2dcc900ca',
    '768:44109': '02264c205b42b0745bd5e65af6cc8fd550cf4904f42554f7dd24ce70f33c2e07',
    '1024:223': 'e7ab6b6721f91ab80930efc1f8d54c8d8bfc2adfc53f3da18099668c8bb9aeac',
    '1024:71391': '7bf9f00638cad54d7808174ec1f3bde7958ecdb94de35d696b8ed2d341597617',
    '1024:44109': 'c59ca1b1476020fcc49e7fdd15319f308b3e6131186f6c0d5e1eccaa6138d1d3',
    '1440:223': '8800d98197f3533b6e181072213d01c90980e7647e3e405e7cc0c48052188f3e',
    '1440:71391': '71171f86ff6706de1f3991e52b029dbf3586d53a094873f5e7bf5587f961cbdf',
    '1440:44109': '4206a83bfb7f4498d4f2705d04c2c9fb36d11b5936785473433c56fc5d49be45',
    '1920:223': '948931adb5280424cca3d7d0c3ccb52dec6324b077d7b1345aa565fc3b256937',
    '1920:71391': '6ab8a2e7003f7f96991017374fafd0e73dd31d8dfe0955f30b7c6ed98ee47819',
    '1920:44109': 'ad6409f2c9c82df27a1fe9e986143b557121c39c9888a54e00f8fcc0965a42e9',
  };
  for (const [key, expected] of Object.entries(baseline)) {
    const [width, seed] = key.split(':');
    const actual = createHash('sha256').update(JSON.stringify(createCollageLayout(set, Number(width), Number(seed)))).digest('hex');
    assert.equal(actual, expected, `changed geometry at width:seed ${key}`);
  }
});

test('cached candidate prefixes preserve the original seeded random values', () => {
  for (const seed of [0, 223, 71391, 0xffffffff]) {
    for (const prefix of ['o001:candidate-x:', 'o036:candidate-y:', 'p-unknown:candidate-score:']) {
      const sequence = seededSequence(seed, prefix);
      for (const index of [0, 1, 9, 10, 99, 100, 719]) {
        assert.equal(sequence(index), randomUnit(seed, `${prefix}${index}`), `${seed}/${prefix}${index}`);
      }
    }
  }
});

test('is deterministic for a seed and reshuffles for a new seed', () => {
  const first = createCollageLayout(objects, 1200, 4132);
  const repeat = createCollageLayout(objects, 1200, 4132);
  const changed = createCollageLayout(objects, 1200, 9831);
  assert.deepEqual(first, repeat);
  assert.notDeepEqual(first.placements.map(({ id }) => id), changed.placements.map(({ id }) => id));
});

const SWEEP_SEEDS = [71391, 223, 44109];

for (const count of [1, 5, 14, 30, 100]) {
  test(`keeps every protected target and cut-out visible and separate across the width sweep (${count} objects)`, () => {
    const set = makeObjects(count);
    const step = count === 30 ? 16 : count === 100 ? 80 : 48;
    for (const seed of SWEEP_SEEDS) {
      for (let width = 280; width <= 2560; width += step) {
        const at = `at ${width}px, seed ${seed}`;
        const layout = createCollageLayout(set, width, seed);
        const limits = overlapLimits(width);
        assert.equal(layout.placements.length, set.length, `missing placement ${at}`);
        assert.equal(new Set(layout.placements.map(({ id }) => id)).size, set.length, `duplicate placement ${at}`);
        const boxes = layout.placements.map(drawnBox);
        layout.placements.forEach((placement, index) => {
          assert.ok(placement.width >= MIN_TARGET && placement.height >= MIN_TARGET, `small target ${at}`);
          assert.ok(placement.x >= 0 && placement.x + placement.width <= width + .001, `horizontal clipping ${at}`);
          assert.ok(placement.y >= 0 && placement.y + placement.height <= layout.canvasHeight, `vertical clipping ${at}`);
          const box = boxes[index];
          assert.ok(box.x >= 0 && box.x + box.width <= width + .001, `cut-out past the side ${at}`);
          assert.ok(box.y >= 0 && box.y + box.height <= layout.canvasHeight, `cut-out past the top or bottom ${at}`);
        });
        for (let left = 0; left < layout.placements.length; left += 1) {
          let covered = 0;
          for (let right = 0; right < layout.placements.length; right += 1) {
            if (right === left) continue;
            assert.equal(overlaps(layout.placements[left], layout.placements[right]), false, `targets overlap ${at}`);
            if (layout.densityColumns === 1) continue;
            const smaller = Math.min(boxes[left].width * boxes[left].height, boxes[right].width * boxes[right].height);
            assert.ok(shared(boxes[left], boxes[right]) <= limits.pair * smaller + .001, `two cut-outs pile up ${at}`);
            covered += shared(boxes[left], boxes[right]);
          }
          assert.ok(covered <= limits.total * boxes[left].width * boxes[left].height + .001, `a cut-out is buried ${at}`);
        }
      }
    }
  });
}

test('reading order runs top to bottom in row bands and left to right inside each band', () => {
  const at = (id: string, x: number, y: number) => ({ id, x, y });
  const placements = [at('right-top', 200, 5), at('left-top', 100, 0), at('middle-top', 0, 30), at('right-low', 50, 60), at('left-low', 10, 90)];
  assert.deepEqual(readingOrder(placements, 60).map(({ id }) => id), ['middle-top', 'left-top', 'right-top', 'left-low', 'right-low']);
});

test('lists placements in visual reading order while density increases with screen width', () => {
  const widths = [320, 390, 768, 1024, 1440, 1920, 2560];
  const layouts = widths.map((width) => createCollageLayout(objects, width, 44109));
  for (let index = 0; index < layouts.length; index += 1) {
    const layout = layouts[index];
    const bandHeight = layoutMetrics(widths[index]).nominalWidth * .5;
    assert.deepEqual(layout.placements.map(({ id }) => id), readingOrder(layout.placements, bandHeight).map(({ id }) => id));
    if (index > 0) assert.ok(layout.densityColumns >= layouts[index - 1].densityColumns);
  }
});

test('matches the reference density audit points', () => {
  const expected: Array<[number, number]> = [[320, 2], [360, 2], [390, 2], [768, 3], [1024, 4], [1440, 6], [1920, 8]];
  for (const [width, columns] of expected) {
    assert.equal(layoutMetrics(width).densityColumns, columns, `density at ${width}px`);
  }
});

test('keeps the plane compact instead of limiting wide screens to object pairs', () => {
  const mobile = createCollageLayout(objects, 390, 71391);
  const desktop = createCollageLayout(objects, 1440, 71391);
  const wide = createCollageLayout(objects, 1920, 71391);
  assert.ok(mobile.canvasHeight < 9000);
  assert.ok(desktop.canvasHeight < 2200);
  assert.ok(wide.canvasHeight < 1800);
});

test('keeps the plane from resolving into horizontal bands', () => {
  for (const width of [768, 802, 1024, 1440, 1920]) {
    for (const seed of [223, 71391, 44109]) {
      const layout = createCollageLayout(objects, width, seed);
      const centres = layout.placements.map((placement) => placement.y + placement.height / 2).sort((a, b) => a - b);
      // Three centres may share a 72px band; a broad plane of seven or more footprints takes four.
      const capacity = layout.densityColumns >= 7 ? 4 : 3;
      for (let index = 0; index + capacity < centres.length; index += 1) {
        assert.ok(centres[index + capacity] - centres[index] >= 72, `horizontal band at ${width}px for seed ${seed}`);
      }
      const topCapacity = layout.densityColumns >= 6 ? 3 : 2;
      assert.ok(layout.placements.filter((placement) => placement.y < 108).length <= topCapacity, `flat leading row at ${width}px for seed ${seed}`);
    }
  }
});

/** Radius of the largest empty disc between the first cut-out's top and the last one's bottom, centres on an 8px grid. */
function largestHole(placements: CollagePlacement[], width: number) {
  const boxes = placements.map(drawnBox);
  const top = Math.min(...boxes.map((box) => box.y));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  let best = 0;
  for (let y = top; y <= bottom; y += 8) {
    for (let x = 0; x <= width; x += 8) {
      let distance = Math.min(x, width - x, y - top, bottom - y);
      for (const box of boxes) {
        if (distance <= best) break;
        distance = Math.min(distance, Math.hypot(Math.max(box.x - x, 0, x - box.x - box.width), Math.max(box.y - y, 0, y - box.y - box.height)));
      }
      best = Math.max(best, distance);
    }
  }
  return best;
}

test('fills the gaps: no empty hole more than 1.2 footprints across on tablets and laptops', () => {
  // Without the gap-filling pass the worst of these 40 seeds leaves a hole 1.38 footprints across at 768px and 1.52 at 1024px.
  for (const width of [768, 1024]) {
    const limit = .6 * layoutMetrics(width).nominalWidth;
    for (let index = 1; index <= 40; index += 1) {
      const seed = index * 7919;
      assert.ok(largestHole(createCollageLayout(objects, width, seed).placements, width) <= limit, `empty hole at ${width}px for seed ${seed}`);
    }
  }
});

test('sizes the image so that its visible pixels, not the transparent padding, take the solved size', () => {
  const placement = { id: 'o1', x: 100, y: 50, width: 120, height: 90, artWidth: 200, artHeight: 200, rotation: 3, layer: 2 };
  // Visible part is the middle 500×500 px of a 1000×500 image; drawn 200×200, so the whole image is 400×200.
  const centred = cardLayout({ intrinsicSize: { width: 1000, height: 500 }, visibleAlphaBounds: { x: .25, y: 0, width: .5, height: 1 } }, placement, 1400, 0);
  assert.equal(centred.imageStyle, 'width:400.0px;height:200.0px;transform:translate(calc(-50% + 0.0px), calc(-50% + 0.0px))');
  assert.equal(centred.style, 'left:100px;top:50px;width:120px;height:90px;z-index:2;--object-rotation:3.00deg');
  // A dense phone screen takes the copy for 2×: two thirds of the drawn width.
  assert.equal(centred.sizes, '(max-width: 719px) and (min-resolution: 2.5dppx) calc(400px * 2 / 3), 400px');
  // Visible part is the top-left quarter: the image is shifted so that quarter sits on the card's centre.
  const offCentre = cardLayout({ intrinsicSize: { width: 100, height: 100 }, visibleAlphaBounds: { x: 0, y: 0, width: .5, height: .5 } }, placement, 1400, 0);
  assert.equal(offCentre.imageStyle, 'width:400.0px;height:400.0px;transform:translate(calc(-50% + 100.0px), calc(-50% + 100.0px))');
});

test("an object's scale multiplies the size the rules give it, at every width", () => {
  for (const width of [300, 390, 1440]) {
    const plain = createCollageLayout(objects, width, 77).placements.find(({ id }) => id === 'o0007')!;
    const smaller = createCollageLayout(objects.map((object) => (object.id === 'o0007' ? { ...object, scale: .8 } : object)), width, 77)
      .placements.find(({ id }) => id === 'o0007')!;
    assert.ok(Math.abs(smaller.artWidth / plain.artWidth - .8) < .01, `${width}: ${smaller.artWidth} vs ${plain.artWidth}`);
    assert.ok(Math.abs(smaller.artHeight / plain.artHeight - .8) < .01, `${width}: ${smaller.artHeight} vs ${plain.artHeight}`);
  }
});

test('keeps the hover story card inside the field', () => {
  assert.equal(storyAlignment({ x: 600, width: 120 }, 1400), 'center');
  // A centred 272px card under a narrow object at the left edge would start left of the field.
  assert.equal(storyAlignment({ x: 10, width: 120 }, 1400), 'start');
  assert.equal(storyAlignment({ x: 1270, width: 120 }, 1400), 'end');
});
