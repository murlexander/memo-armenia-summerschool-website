import assert from 'node:assert/strict';
import test from 'node:test';
import { outsideStories, type StoryBlock } from './longread.ts';
import { BAND, CAPTION, claimed, DRIFT, MIN_GAP, MIN_LANE, placeMarginObjects, seededUnit, SIZE, SIZE_CAP, sizeRange, type Lane, type MarginItem, type Rect } from './margin-objects.ts';

// A text column 700 wide and 12000 tall, a margin strip on each side.
const column = 700;
const right: Lane = { side: 'right', x: column + 40, width: 300 };
const left: Lane = { side: 'left', x: -340, width: 260 };
const items: MarginItem[] = Array.from({ length: 30 }, (_, index) => ({ id: `o${index}` }));
const base = { items, lanes: [left, right], top: 0, bottom: 12000, obstacles: [] as Rect[], seed: 7 };
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('seededUnit is stable and spread over [0, 1)', () => {
  assert.equal(seededUnit(1, 'a'), seededUnit(1, 'a'));
  assert.notEqual(seededUnit(1, 'a'), seededUnit(2, 'a'));
  const values = Array.from({ length: 400 }, (_, index) => seededUnit(99, String(index)));
  assert.ok(values.every((value) => value >= 0 && value < 1));
  assert.ok(Math.abs(values.reduce((sum, value) => sum + value, 0) / values.length - 0.5) < 0.06);
});

test('about one object per band, each inside a lane and clear of the text', () => {
  for (const seed of [1, 2, 3, 20261208, 4294967295]) {
    const placements = placeMarginObjects({ ...base, seed });
    const bands = Math.floor(12000 / BAND);
    assert.ok(placements.length >= bands - 1 && placements.length <= bands + 1, `seed ${seed}: ${placements.length} objects`);
    assert.equal(new Set(placements.map(({ id }) => id)).size, placements.length, 'no object twice');
    for (const placement of placements) {
      const lane = placement.side === 'left' ? left : right;
      assert.ok(placement.x >= lane.x && placement.x + placement.size <= lane.x + lane.width + 1, 'inside its lane');
      assert.ok(placement.x + placement.size <= 0 || placement.x >= column, 'beside the text, never over it');
      const sizes = sizeRange(lane.width);
      assert.ok(placement.size >= Math.floor(sizes.min) && placement.size <= Math.ceil(sizes.max), `size ${placement.size}`);
      // Near the text: within DRIFT of the lane's inner side.
      const fromText = placement.side === 'left' ? lane.x + lane.width - (placement.x + placement.size) : placement.x - lane.x;
      assert.ok(fromText >= -1 && fromText <= DRIFT + 1, `drift ${fromText}`);
      assert.ok(Math.abs(placement.rotation) <= 9);
      assert.ok(placement.y >= 0 && placement.y + placement.size + CAPTION <= 12000);
    }
    const byHeight = [...placements].sort((a, b) => a.y - b.y);
    byHeight.slice(1).forEach((placement, index) => {
      assert.ok(placement.y - (byHeight[index].y + byHeight[index].size) >= MIN_GAP - 1, 'objects keep their distance');
    });
  }
});

test('the same seed gives the same places; another seed gives others', () => {
  assert.deepEqual(placeMarginObjects(base), placeMarginObjects(base));
  assert.notDeepEqual(placeMarginObjects(base), placeMarginObjects({ ...base, seed: 8 }));
});

test('with both margins free the objects change sides', () => {
  const sides = placeMarginObjects(base).map(({ side }) => side);
  assert.ok(sides.includes('left') && sides.includes('right'));
  sides.slice(1).forEach((side, index) => assert.notEqual(side, sides[index]));
});

test('nothing stands on a photo in the margin, and other bands keep their places', () => {
  const free = placeMarginObjects({ ...base, lanes: [right] });
  const target = free[3];
  const photo: Rect = { x: column + 40, y: target.y - 60, width: 300, height: 380 };
  const around = placeMarginObjects({ ...base, lanes: [right], obstacles: [photo] });
  for (const placement of around) assert.ok(!overlaps(claimed(placement), photo));
  // Only the band the photo stands in changes.
  const moved = free.filter((placement, index) => around[index]?.y !== placement.y || around[index]?.x !== placement.x);
  assert.ok(moved.length <= 1, `${moved.length} objects moved`);
});

test('a band with no free place stays empty', () => {
  const wall: Rect = { x: column, y: 0, width: 400, height: 12000 };
  assert.deepEqual(placeMarginObjects({ ...base, lanes: [right], obstacles: [wall] }), []);
});

test('a margin narrower than the smallest lane holds nothing; a narrow one makes the objects smaller', () => {
  assert.deepEqual(placeMarginObjects({ ...base, lanes: [{ side: 'right', x: column + 40, width: MIN_LANE - 1 }] }), []);
  const narrow = placeMarginObjects({ ...base, lanes: [{ side: 'right', x: column + 40, width: MIN_LANE }] });
  assert.ok(narrow.length > 0);
  for (const placement of narrow) {
    assert.ok(placement.size <= MIN_LANE);
    assert.ok(placement.x >= column + 40 && placement.x + placement.size <= column + 40 + MIN_LANE);
  }
});

test('a short text gets its one object, never past its end; a very short one gets none', () => {
  assert.deepEqual(placeMarginObjects({ ...base, bottom: 300 }), []);
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    for (const bottom of [440, 900]) {
      const placements = placeMarginObjects({ ...base, bottom, seed });
      assert.equal(placements.length, 1);
      assert.ok(placements[0].y + placements[0].size + CAPTION <= bottom);
    }
  }
});

test('an object is as large as its margin allows, and small margins keep the small sizes', () => {
  assert.deepEqual(sizeRange(MIN_LANE), { min: SIZE.min, max: SIZE.max });
  assert.deepEqual(sizeRange(SIZE.max / 0.75), { min: SIZE.min, max: SIZE.max });
  assert.equal(sizeRange(240).max, 180);
  assert.equal(sizeRange(300).max, SIZE_CAP);
  assert.equal(sizeRange(2000).max, SIZE_CAP);
  assert.ok(Math.abs(sizeRange(300).min / sizeRange(300).max - SIZE.min / SIZE.max) < 1e-9);

  const sizesIn = (width: number) => [1, 2, 3, 4].flatMap((seed) => placeMarginObjects({ ...base, lanes: [{ side: 'right', x: column + 40, width }], seed }).map(({ size }) => size));
  const narrow = sizesIn(170);
  const roomy = sizesIn(300);
  assert.ok(narrow.every((size) => size >= SIZE.min && size <= SIZE.max));
  assert.ok(roomy.every((size) => size >= 142 && size <= SIZE_CAP));
  // Still a little variety in a roomy margin.
  assert.ok(Math.max(...roomy) - Math.min(...roomy) > 30);
});

test('no margin object belongs to a project a story names', () => {
  const blocks: StoryBlock[] = [{ ids: ['p001', 'p002'] }, { ids: ['p004'] }, { ids: ['p002', 'p007'] }];
  const settled = ['p001', 'p002', 'p003', 'p004', 'p005', 'p006', 'p007', 'p008'];
  const allowed = outsideStories(settled, blocks);
  assert.deepEqual(allowed, ['p003', 'p005', 'p006', 'p008']);
  const named = new Set(blocks.flatMap(({ ids }) => ids));
  for (const seed of [1, 2, 3, 4, 5]) {
    const placements = placeMarginObjects({ ...base, items: allowed.map((id) => ({ id })), seed });
    // Fewer objects than bands: every one is placed, none twice, and the rest of the text stays bare.
    assert.equal(placements.length, allowed.length);
    for (const { id } of placements) assert.ok(!named.has(id), `${id} is in a story`);
  }
  assert.deepEqual(outsideStories(settled, []), settled);
  assert.deepEqual(outsideStories(['p001', 'p004'], blocks), []);
  assert.deepEqual(placeMarginObjects({ ...base, items: [] }), []);
});

test('a tall photo at the top of a band sends the object below it, however far', () => {
  // One band; a photo fills the margin from the top of the text down to 640.
  const photo: Rect = { x: column + 40, y: 0, width: 300, height: 640 };
  for (let seed = 1; seed <= 20; seed += 1) {
    const placements = placeMarginObjects({ ...base, lanes: [right], bottom: 1300, obstacles: [photo], seed });
    assert.equal(placements.length, 1, `seed ${seed}`);
    assert.ok(!overlaps(claimed(placements[0]), photo));
    assert.ok(placements[0].y >= 640);
  }
});

test('a band keeps the object it showed when the text grows or the window changes', () => {
  const first = placeMarginObjects(base);
  const kept = new Map(first.map(({ band, id }) => [band, id]));
  // Fewer objects to choose from would change every band's draw; `kept` holds them.
  const fewer = items.filter((item, index) => index % 2 === 0 || [...kept.values()].includes(item.id));
  const again = placeMarginObjects({ ...base, items: fewer, bottom: 12600, kept });
  assert.deepEqual(again.slice(0, first.length).map(({ band, id }) => [band, id]), first.map(({ band, id }) => [band, id]));
  assert.notDeepEqual(placeMarginObjects({ ...base, items: fewer, bottom: 12600 }).map(({ id }) => id).slice(0, first.length), first.map(({ id }) => id));
  // A kept object that is gone leaves its band to another.
  const without = placeMarginObjects({ ...base, kept: new Map([[0, 'gone']]) });
  assert.equal(without[0].band, 0);
});

test('when the objects run out the rest of the text stays bare', () => {
  const placements = placeMarginObjects({ ...base, items: items.slice(0, 2) });
  assert.equal(placements.length, 2);
});
