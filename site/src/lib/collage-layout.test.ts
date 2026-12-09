import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { cardLayout, createCollageLayout, layoutMetrics, MIN_TARGET, randomUnit, seededSequence, storyAlignment, type CollageItem, type CollagePlacement } from './collage-layout.ts';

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
    '390:223': 'ea547b1d06c21d56d19621c2d2fe4d61e4f7a306d9e216225e772b5ae757afa8',
    '390:71391': '7f83dafabf499fc1c229bba07ec7f9a82737c214b9c5b6303b85c492ac2a631e',
    '390:44109': 'bb4fb0929fece17d0385c67443cbfead4d5fdc8e38a8eae04035477cef7abcda',
    '768:223': 'd69091d717b55fe8f5d1503f6d59eb0b4ca21c724e91e9636169564067c54fff',
    '768:71391': '50f9e4ae521ea8f5651930e9bf8a34d633a221ea93f66eab41a47e192209f536',
    '768:44109': '7a068ae779f26ce18e8a9bd0ebbe9386ce4faa6f56555d28f6cda55e56adaffa',
    '1024:223': 'b62c55437322ca4353a7a372907e575669e8709de2b121ee7c54f05a4a45d972',
    '1024:71391': '59a901079471f6e313f624548cfc6492cffc720cb7c3219b3d7f27f43d9cbeb6',
    '1024:44109': 'a25c1a0b9a938ddc2fb88e5b5c3d12e1330b88422ff71218f054c1fb21134f81',
    '1440:223': '9b08dba17efb7fa64a0934c39acd39b47cd63e319c132952c95be931d60081cb',
    '1440:71391': 'd0ef6971fb3f5e65bed39af4b60e3b73dd58cdb87595b6444be76de9c33bd400',
    '1440:44109': '3f0a4088aaa6433f3846ed3dc3ab4c81ddf332f167944da159079b2a7af50d01',
    '1920:223': '2f8086706a6ff74ff361a26850bda672c7c020b7920d1faf02bae24d0261355b',
    '1920:71391': 'e71288f25394c77474fd251d54ef4f3a860c77de00e494e83aabe5dd3bb20df8',
    '1920:44109': '5fe9e29f7ee9b99dbfdef4b3a7cbd6b7cdefa0e5a77f13172e4dc81a99e8260e',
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

test('preserves seeded object order while density increases with screen width', () => {
  const widths = [320, 390, 768, 1024, 1440, 1920, 2560];
  const layouts = widths.map((width) => createCollageLayout(objects, width, 44109));
  const objectOrder = layouts[0].placements.map(({ id }) => id);
  for (const layout of layouts.slice(1)) {
    assert.deepEqual(layout.placements.map(({ id }) => id), objectOrder);
  }
  for (let index = 1; index < layouts.length; index += 1) {
    assert.ok(layouts[index].densityColumns >= layouts[index - 1].densityColumns);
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
