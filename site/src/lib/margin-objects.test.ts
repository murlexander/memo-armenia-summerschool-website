import assert from 'node:assert/strict';
import test from 'node:test';
import { BAND, CAPTION, claimed, MIN_GAP, MIN_LANE, placeMarginObjects, seededUnit, SIZE, type Lane, type MarginItem, type Rect } from './margin-objects.ts';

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
      assert.ok(placement.size >= SIZE.min && placement.size <= SIZE.max);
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
    for (const bottom of [400, 900]) {
      const placements = placeMarginObjects({ ...base, bottom, seed });
      assert.equal(placements.length, 1);
      assert.ok(placements[0].y + placements[0].size + CAPTION <= bottom);
    }
  }
});

test('an object stands beside its own story when it has one', () => {
  const story = { top: 3000, bottom: 5200 };
  const told: MarginItem[] = [{ id: 'a', story }, { id: 'b', story }, ...items];
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const placements = placeMarginObjects({ ...base, items: told, seed });
    const own = placements.filter(({ id }) => id === 'a' || id === 'b');
    assert.ok(own.length >= 1, `seed ${seed}: the story shows none of its objects`);
    for (const placement of own) {
      const middle = placement.y + placement.size / 2;
      assert.ok(middle >= story.top - 240 && middle <= story.bottom + 240, `seed ${seed}: ${placement.id} at ${middle}`);
    }
  }
});

test('a tall photo at the top of a band sends the object below it, however far', () => {
  // One band, from 160 to 960; a photo fills the margin down to 640.
  const photo: Rect = { x: column + 40, y: 0, width: 300, height: 640 };
  for (let seed = 1; seed <= 20; seed += 1) {
    const placements = placeMarginObjects({ ...base, lanes: [right], bottom: 1300, obstacles: [photo], seed });
    assert.equal(placements.length, 1, `seed ${seed}`);
    assert.ok(!overlaps(claimed(placements[0]), photo));
    assert.ok(placements[0].y >= 640);
  }
});

test('a band keeps the object it showed when the text below it grows', () => {
  const story = { top: 3000, bottom: 5200 };
  const told: MarginItem[] = [{ id: 'a', story }, { id: 'b', story }, ...items];
  const first = placeMarginObjects({ ...base, items: told });
  const kept = new Map(first.map(({ band, id }) => [band, id]));
  // The story moved down past the band that showed its object; without `kept` that band would choose again.
  const moved = told.map((item) => (item.story ? { ...item, story: { top: 9000, bottom: 9800 } } : item));
  const again = placeMarginObjects({ ...base, items: moved, bottom: 12600, kept });
  assert.deepEqual(again.slice(0, first.length).map(({ band, id }) => [band, id]), first.map(({ band, id }) => [band, id]));
  assert.notDeepEqual(placeMarginObjects({ ...base, items: moved, bottom: 12600 }).map(({ id }) => id).slice(0, first.length), first.map(({ id }) => id));
  // A kept object that is gone leaves its band to another.
  const without = placeMarginObjects({ ...base, kept: new Map([[0, 'gone']]) });
  assert.equal(without[0].band, 0);
});

test('when the objects run out the rest of the text stays bare', () => {
  const placements = placeMarginObjects({ ...base, items: items.slice(0, 2) });
  assert.equal(placements.length, 2);
});
