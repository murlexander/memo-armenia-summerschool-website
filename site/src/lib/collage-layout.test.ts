import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { cardLayout, createCollageLayout, fieldMode, LABEL_MAX_LINES, labelLineCount, labelRowHeight, layoutMetrics, MIN_TARGET, randomUnit, seededSequence, storyAlignment, type CollageItem, type CollagePlacement } from './collage-layout.ts';

// Visible proportions (width / height) from a tall bottle to a folding rule, like the real cut-outs.
const ASPECTS = [1, .7, 1.3, .5, 2, 1.1, .32, 3.1, .9, 1.8, 7.9];
// Titles from 5 to 34 characters in the three languages, like the real ones (5–32).
const TITLES = ['Щепка', 'Красная нитка', 'Шерстяная варежка с вышитым узором', 'Folding rule', 'Մեխ', 'Жёлтая зажигалка',
  'Broken plate with blue paint', 'Ժանգոտ բանալի', 'Молоток', 'Мешковина со старой фотографией', 'Wire star', 'Ծաղկավոր թաշկինակ', 'Обломок стены'];

const makeObjects = (count: number, digits = 4): CollageItem[] => Array.from({ length: count }, (_, index) => {
  const aspect = ASPECTS[index % ASPECTS.length];
  // A cut-out with transparent padding, off-centre for every third object.
  const bounds = index % 3 === 0 ? { x: .05, y: .2, width: .7, height: .75 } : { x: .1, y: .1, width: .8, height: .8 };
  return {
    id: `o${String(index + 1).padStart(digits, '0')}`,
    label: TITLES[index % TITLES.length],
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

/** Height of a card's title row as the CSS draws it from --label-lines: .6rem of padding and 1.125rem a line. */
const titleRow = (placement: CollagePlacement) => (placement.labelLines ? 9.6 + 18 * placement.labelLines : 0);

/** Bounding box of the rotated visible cut-out, as the browser draws it: centred on the card, above the title row. */
function drawnBox(placement: CollagePlacement): Rect {
  const radians = Math.abs(placement.rotation) * Math.PI / 180;
  const width = placement.artWidth * Math.cos(radians) + placement.artHeight * Math.sin(radians);
  const height = placement.artWidth * Math.sin(radians) + placement.artHeight * Math.cos(radians);
  const figureHeight = placement.height - titleRow(placement);
  return { x: placement.x + (placement.width - width) / 2, y: placement.y + (figureHeight - height) / 2, width, height };
}

/** The lines of a card's title: under the figure, inside the row's .35rem top and .25rem side padding. */
function titleLines(placement: CollagePlacement): Rect | null {
  if (!placement.labelLines) return null;
  return { x: placement.x + 4, y: placement.y + placement.height - titleRow(placement) + 5.6, width: placement.width - 8, height: 18 * placement.labelLines };
}

test('the solved geometry is pinned', () => {
  const set = makeObjects(36, 3);
  // SHA-256 of JSON.stringify(createCollageLayout(...)). Covers every placement, visual trait, ordering and
  // canvas size, beyond the collision constraints. Replace these only for a deliberate change to the
  // arrangement, and say why in the commit.
  const baseline: Record<string, string> = {
    '300:223': 'bca883a4d571e6fdf46d4a59649c06017fe64256358fdcc7b16aff2e8f9380d8',
    '300:71391': 'e908a20eea40565a3151e6781c886211ace6f6d0e69b64abdca3ca0033e42587',
    '300:44109': 'd610f6269a8438241d83e6b3021e068948aeea5c6fcc9275d6cf789edb2c5e83',
    '390:223': 'ea547b1d06c21d56d19621c2d2fe4d61e4f7a306d9e216225e772b5ae757afa8',
    '390:71391': '7f83dafabf499fc1c229bba07ec7f9a82737c214b9c5b6303b85c492ac2a631e',
    '390:44109': 'bb4fb0929fece17d0385c67443cbfead4d5fdc8e38a8eae04035477cef7abcda',
    '768:223': 'd69091d717b55fe8f5d1503f6d59eb0b4ca21c724e91e9636169564067c54fff',
    '768:71391': '50f9e4ae521ea8f5651930e9bf8a34d633a221ea93f66eab41a47e192209f536',
    '768:44109': '7a068ae779f26ce18e8a9bd0ebbe9386ce4faa6f56555d28f6cda55e56adaffa',
    '1440:223': '9b08dba17efb7fa64a0934c39acd39b47cd63e319c132952c95be931d60081cb',
    '1440:71391': 'd0ef6971fb3f5e65bed39af4b60e3b73dd58cdb87595b6444be76de9c33bd400',
    '1440:44109': '3f0a4088aaa6433f3846ed3dc3ab4c81ddf332f167944da159079b2a7af50d01',
    '1920:223': '2f8086706a6ff74ff361a26850bda672c7c020b7920d1faf02bae24d0261355b',
    '1920:71391': 'e71288f25394c77474fd251d54ef4f3a860c77de00e494e83aabe5dd3bb20df8',
    '1920:44109': '5fe9e29f7ee9b99dbfdef4b3a7cbd6b7cdefa0e5a77f13172e4dc81a99e8260e',
    '768:223:touch': '09ab48b825d93372cfbb98f1934467a285cd2aaa9d7e6c014e9fe5232601621f',
    '1024:223:touch': '22087bcd8e54963a18642d3a5f3bf3bf0f954774083a6ab5ed8219cbc7204034',
    '768:71391:touch': '056a7f3ece427f944493837fc88bfb79725c10471924d3d7ef618e0cf4166d10',
    '1024:71391:touch': '8797466aba9c1c10f0cf9625255683b5b2f13b0b6f39310abb3f26236349de8d',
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

const SWEEP_SEEDS = [71391, 223, 44109];

for (const count of [1, 5, 14, 30, 100]) {
  for (const touch of [false, true]) {
    test(`keeps every protected target, cut-out and title visible and separate across the width sweep (${count} objects, ${touch ? 'touch' : 'fine pointer'})`, () => {
      const set = makeObjects(count);
      const titleOf = new Map(set.map((object) => [object.id, object.label]));
      const step = count === 30 ? 16 : count === 100 ? 80 : 48;
      for (const seed of SWEEP_SEEDS) {
        for (let width = 280; width <= 2560; width += step) {
          const at = `at ${width}px, seed ${seed}`;
          const layout = createCollageLayout(set, width, seed, touch);
          const mode = fieldMode(layout, touch);
          const labelled = mode === 'single' || mode === 'touch';
          const limits = overlapLimits(width);
          assert.equal(layout.placements.length, set.length, `missing placement ${at}`);
          assert.equal(new Set(layout.placements.map(({ id }) => id)).size, set.length, `duplicate placement ${at}`);
          const boxes = layout.placements.map(drawnBox);
          const titles = layout.placements.map(titleLines);
          layout.placements.forEach((placement, index) => {
            assert.ok(placement.width >= MIN_TARGET && placement.height >= MIN_TARGET, `small target ${at}`);
            assert.ok(placement.x >= 0 && placement.x + placement.width <= width + .001, `horizontal clipping ${at}`);
            assert.ok(placement.y >= 0 && placement.y + placement.height <= layout.canvasHeight, `vertical clipping ${at}`);
            const box = boxes[index];
            assert.ok(box.x >= 0 && box.x + box.width <= width + .001, `cut-out past the side ${at}`);
            assert.ok(box.y >= 0 && box.y + box.height <= layout.canvasHeight, `cut-out past the top or bottom ${at}`);
            if (!labelled) {
              assert.equal(placement.labelLines, undefined, `a title row without a resting title ${at}`);
              return;
            }
            // The row holds the lines the estimate gives the title at the card's width, so no title runs past its card.
            // Only a card already as wide as it may grow cuts a longer title short.
            const estimate = labelLineCount(titleOf.get(placement.id)!, placement.width);
            assert.equal(placement.labelLines, Math.min(LABEL_MAX_LINES, estimate), `title row and title disagree ${at}`);
            if (estimate > LABEL_MAX_LINES) assert.ok(placement.width >= (mode === 'single' ? layoutMetrics(width).usableWidth : layoutMetrics(width).nominalWidth) - .001, `a title is cut short on a card that could widen ${at}`);
            assert.ok(placement.height - titleRow(placement) >= MIN_TARGET - .001, `title row leaves no figure ${at}`);
          });
          for (let left = 0; left < layout.placements.length; left += 1) {
            let covered = 0;
            for (let right = 0; right < layout.placements.length; right += 1) {
              if (right === left) continue;
              assert.equal(overlaps(layout.placements[left], layout.placements[right]), false, `targets overlap ${at}`);
              const title = titles[left];
              if (title) assert.equal(shared(title, boxes[right]), 0, `a cut-out lies on a neighbour's title ${at}`);
              if (mode === 'single') continue;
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
}

test('estimates a title\'s lines as the browser wraps it', () => {
  // 118px leaves 88px beside the arrow: room for «Красная» but not «Красная нитка».
  assert.equal(labelLineCount('Щепка', 118), 1);
  assert.equal(labelLineCount('Красная нитка', 118), 2);
  assert.equal(labelLineCount('Красная нитка', 220), 1);
  // A word wider than the line breaks inside it.
  assert.equal(labelLineCount('Фотоаппаратфотоаппарат', 118), 3);
  assert.equal(labelRowHeight(1), 27.6);
});

test('widens a card for a long title up to one footprint and clamps what still does not fit', () => {
  const [short, long] = makeObjects(2);
  const overlong = { ...long, label: 'Мешковина со старой фотографией, двумя пуговицами, прищепкой и обрывком шерстяной нитки' };
  for (const width of [768, 1024]) {
    const layout = createCollageLayout([{ ...short, label: 'Мешковина со старой фотографией' }, overlong], width, 223, true);
    const { nominalWidth } = layoutMetrics(width);
    const [first, second] = layout.placements[0].id === short.id ? layout.placements : [...layout.placements].reverse();
    assert.ok(first.labelLines! <= LABEL_MAX_LINES, `a 31-character title fits in ${LABEL_MAX_LINES} lines at ${width}px`);
    assert.equal(second.labelLines, LABEL_MAX_LINES, `an overlong title takes the most lines at ${width}px`);
    assert.ok(second.width <= Math.max(nominalWidth, MIN_TARGET) + .001, `an overlong title widens its card past one footprint at ${width}px`);
    assert.ok(cardLayout(overlong, second, width, 1).style.endsWith(`--label-lines:${LABEL_MAX_LINES}`));
  }
});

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
  const centred = cardLayout({ intrinsicSize: { width: 1000, height: 500 }, visibleAlphaBounds: { x: .25, y: 0, width: .5, height: 1 } }, placement, 1400, 0);
  assert.equal(centred.imageStyle, 'width:400.0px;height:200.0px;transform:translate(calc(-50% + 0.0px), calc(-50% + 0.0px))');
  assert.equal(centred.style, 'left:100px;top:50px;width:120px;height:90px;z-index:2;--object-rotation:3.00deg');
  // Visible part is the top-left quarter: the image is shifted so that quarter sits on the card's centre.
  const offCentre = cardLayout({ intrinsicSize: { width: 100, height: 100 }, visibleAlphaBounds: { x: 0, y: 0, width: .5, height: .5 } }, placement, 1400, 0);
  assert.equal(offCentre.imageStyle, 'width:400.0px;height:400.0px;transform:translate(calc(-50% + 100.0px), calc(-50% + 100.0px))');
});

test('keeps the hover story card inside the field', () => {
  assert.equal(storyAlignment({ x: 600, width: 120 }, 1400), 'center');
  // A centred 272px card under a narrow object at the left edge would start left of the field.
  assert.equal(storyAlignment({ x: 10, width: 120 }, 1400), 'start');
  assert.equal(storyAlignment({ x: 1270, width: 120 }, 1400), 'end');
});
