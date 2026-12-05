import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { cardLayout, createCollageLayout, fieldMode, LABEL_HEIGHT, layoutMetrics, MIN_TARGET, randomUnit, seededSequence, storyAlignment, type CollageItem, type CollagePlacement } from './collage-layout.ts';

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
/** The largest share of the smaller cut-out's box that two cut-outs may have in common (WIDE_PAIR_OVERLAP in the solver). */
const MOST_SHARED = .2;
/** The largest share of one cut-out's box that all its neighbours together may cover (TOTAL_OVERLAP times the above). */
const MOST_COVERED = MOST_SHARED * 1.5;

type Rect = { x: number; y: number; width: number; height: number };
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
const shared = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
  * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** Bounding box of the rotated visible cut-out, as the browser draws it: centred on the card, above the label row. */
function drawnBox(placement: CollagePlacement, labelled: boolean): Rect {
  const radians = Math.abs(placement.rotation) * Math.PI / 180;
  const width = placement.artWidth * Math.cos(radians) + placement.artHeight * Math.sin(radians);
  const height = placement.artWidth * Math.sin(radians) + placement.artHeight * Math.cos(radians);
  const figureHeight = placement.height - (labelled ? LABEL_HEIGHT : 0);
  return { x: placement.x + (placement.width - width) / 2, y: placement.y + (figureHeight - height) / 2, width, height };
}

test('the solved geometry is pinned', () => {
  const set = makeObjects(36, 3);
  // SHA-256 of JSON.stringify(createCollageLayout(...)). Covers every placement, visual trait, ordering and
  // canvas size, beyond the collision constraints. Replace these only for a deliberate change to the
  // arrangement, and say why in the commit.
  const baseline: Record<string, string> = {
    '300:223': '1129bc0cef6818f371900f07d22d0ba8bdc3a480b9917e28437aa5e29f76503b',
    '300:71391': 'fd6189b994cd172b7a8fe640c09b37fca4f78e8359f713972d6821c67bd07eb9',
    '300:44109': '18fc40661bda87522fbf0d60e8cb4b82528cfde475f2403487e4f4148d069b65',
    '390:223': '19a7bd275f75d13387757e02218d3951641490954b867c4bc20bf90ac88ce91a',
    '390:71391': '5d3a3f2688533607318cddcec0ff9414f87cfc95f985f08424ce4f3f9d1f2531',
    '390:44109': 'f97d3a2817b3f8ce954951963359c70403f19c3b451a454aa8fd5d7d576ef6d8',
    '768:223': '118dfed715be907159426fea9160dd00164412b789616f78b71950183fed1b0a',
    '768:71391': '757e96ab8dd8aef971f7027b05e0eadb6141fbeae100ef719e8a383e2408f95a',
    '768:44109': '872aa827c3c962674239374ca47d4b8201121dba34ed4859ca997ae89ac310a4',
    '1440:223': '6c34a7a18bfbfd2f9a3fd0b1758e3ed8b23af6831bf4d4ce307d04f28c8d7909',
    '1440:71391': '0cd3d497a923ff29169a2e57f7b385c53b8dcdb93783454513d9b44143e6eba0',
    '1440:44109': '582a2fe89de5184bbe2aacab8978907e4b8e59e3781c06f21b54afaace4c4ba6',
    '1920:223': '2bd941d056f349bd6c3b7c7d23fcce095d9232e526841478eb2ce162ce381420',
    '1920:71391': 'b298ce53df9a1b16389853aaf552877deed4af8ead90b1c1318f07af8ade5937',
    '1920:44109': 'b535b53900b491059a100386e3270d374c74e977db036d37d4457175171b6679',
    '768:223:touch': '48b02152210c14b7d40743ef01944ec9a9910f395a85b73744e9bcfd297375aa',
    '1024:223:touch': 'eb1491d4713c87824db7ee2f2572781829c8865528c2822780219ba0a1d697bf',
    '768:71391:touch': '60b5b23ac41c2118dc10103f4f85be343d2e537a7afe5c09765aae96d337fbfd',
    '1024:71391:touch': 'e08456cadcb7b16ef7432bb0d5c8a8727a368ddd1bb17c302524e460903d15fa',
  };
  for (const [key, expected] of Object.entries(baseline)) {
    const [width, seed, touch] = key.split(':');
    const actual = createHash('sha256').update(JSON.stringify(createCollageLayout(set, Number(width), Number(seed), touch === 'touch'))).digest('hex');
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

for (const count of [1, 5, 14, 30, 100]) {
  for (const touch of [false, true]) {
    test(`keeps every protected target and cut-out visible and separate across the width sweep (${count} objects, ${touch ? 'touch' : 'fine pointer'})`, () => {
      const set = makeObjects(count);
      const step = count === 30 ? 16 : 48;
      for (let width = 280; width <= 2560; width += step) {
        const layout = createCollageLayout(set, width, 71391, touch);
        const mode = fieldMode(layout, touch);
        const labelled = mode === 'single' || mode === 'touch';
        assert.equal(layout.placements.length, set.length, `missing placement at ${width}px`);
        assert.equal(new Set(layout.placements.map(({ id }) => id)).size, set.length, `duplicate placement at ${width}px`);
        const boxes = layout.placements.map((placement) => drawnBox(placement, labelled));
        layout.placements.forEach((placement, index) => {
          assert.ok(placement.width >= MIN_TARGET && placement.height >= MIN_TARGET, `small target at ${width}px`);
          assert.ok(placement.x >= 0 && placement.x + placement.width <= width + .001, `horizontal clipping at ${width}px`);
          assert.ok(placement.y >= 0 && placement.y + placement.height <= layout.canvasHeight, `vertical clipping at ${width}px`);
          const box = boxes[index];
          assert.ok(box.x >= 0 && box.x + box.width <= width + .001, `cut-out past the side at ${width}px`);
          assert.ok(box.y >= 0 && box.y + box.height <= layout.canvasHeight, `cut-out past the top or bottom at ${width}px`);
        });
        for (let left = 0; left < layout.placements.length; left += 1) {
          let covered = 0;
          for (let right = 0; right < layout.placements.length; right += 1) {
            if (right === left) continue;
            assert.equal(overlaps(layout.placements[left], layout.placements[right]), false, `targets overlap at ${width}px`);
            if (mode === 'single') continue;
            const smaller = Math.min(boxes[left].width * boxes[left].height, boxes[right].width * boxes[right].height);
            assert.ok(shared(boxes[left], boxes[right]) <= MOST_SHARED * smaller + .001, `two cut-outs pile up at ${width}px`);
            covered += shared(boxes[left], boxes[right]);
          }
          assert.ok(covered <= MOST_COVERED * boxes[left].width * boxes[left].height + .001, `a cut-out is buried at ${width}px`);
        }
      }
    });
  }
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

test('sizes the image so that its visible pixels, not the transparent padding, take the solved size', () => {
  const placement = { id: 'o1', x: 100, y: 50, width: 120, height: 90, artWidth: 200, artHeight: 200, rotation: 3, layer: 2 };
  // Visible part is the middle 500×500 px of a 1000×500 image; drawn 200×200, so the whole image is 400×200.
  const centred = cardLayout({ id: 'o1', intrinsicSize: { width: 1000, height: 500 }, visibleAlphaBounds: { x: .25, y: 0, width: .5, height: 1 } }, placement, 1400, 0);
  assert.equal(centred.imageStyle, 'width:400.0px;height:200.0px;transform:translate(calc(-50% + 0.0px), calc(-50% + 0.0px))');
  assert.equal(centred.style, 'left:100px;top:50px;width:120px;height:90px;z-index:2;--object-rotation:3.00deg');
  // Visible part is the top-left quarter: the image is shifted so that quarter sits on the card's centre.
  const offCentre = cardLayout({ id: 'o1', intrinsicSize: { width: 100, height: 100 }, visibleAlphaBounds: { x: 0, y: 0, width: .5, height: .5 } }, placement, 1400, 0);
  assert.equal(offCentre.imageStyle, 'width:400.0px;height:400.0px;transform:translate(calc(-50% + 100.0px), calc(-50% + 100.0px))');
});

test('keeps the hover story card inside the field', () => {
  assert.equal(storyAlignment({ x: 600, width: 120 }, 1400), 'center');
  // A centred 272px card under a narrow object at the left edge would start left of the field.
  assert.equal(storyAlignment({ x: 10, width: 120 }, 1400), 'start');
  assert.equal(storyAlignment({ x: 1270, width: 120 }, 1400), 'end');
});
