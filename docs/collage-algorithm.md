# Responsive collage algorithm

This is the contract for the LOST object field on the home page. The solver is `site/src/lib/collage-layout.ts`. `site/src/components/ObjectField.astro` renders it and lays it out again in the browser. One solver serves every width: phone, tablet and desktop are the same plane at different sizes, not separate designs.

## Experience target

- The collection is a loose field of found cut-outs with no hierarchy, not a grid or catalogue.
- A visitor can make out every object. Cut-outs may touch and tuck under each other at the edges, but none is buried.
- The field has no rows, lanes or repeated pair rhythm, and a new visit arranges it differently.
- Every object is one direct link to a participant project, and every object is present at every width.
- The look stays light, warm and slightly grainy.
- The instruction to choose an object appears once before the field.

## Object descriptor

The build passes these fields for every object (`FieldObject`):

- a stable ID and the localized project URL;
- the localized object label, the object's one text (part of the link's accessible name and its hover card), project title and alternative text;
- the image with its smaller candidate, the pixel size of the original cut-out, and the normalized bounding box of its visible pixels;
- an optional visual weight between 0.94 and 1.06, which no content supplies yet.

In the team preview a project without a settled object takes a place as a circle: grey when its object is uncertain, red when none is known. The solver treats a circle as a square cut-out.

Every object is one semantic link. Its link rectangle is at least `48 × 48` CSS pixels, and no two link rectangles overlap. The cut-out is larger than its link rectangle and is centred on it.

## Cards

Every card is the cut-out alone, at every width and with any pointer: no visible title, no arrow (Alex, 2026-12-05). The object's name, with its project, is the link's accessible name in visually hidden text. With a mouse or trackpad, hover and keyboard focus also show the object's text in a small card. The pointer changes nothing in the layout: one width and seed give the same field on a phone, a tablet and a desktop.

## Placement method

1. **Seed.** The browser draws a fresh seed for each visit and keeps it in session storage. Returning with Back restores the previous seed, so the field looks as the visitor left it. Every random value comes from `hash(seed, object ID, property)`, so resizing or adding one object does not scramble the others.
2. **Footprints.** The solver counts how many footprints of roughly `184–198` px fit into the width inside its gutters, up to eight, and never fewer than two once `288` px are usable. The count sets object size and the tuning below. It is not a set of columns, and positions are continuous.
3. **Size.** Every object gets the same visible area whatever its proportions, so a round plate is no bigger than a long knife. The visible box has the area of a square whose side is a share of the footprint: 0.8 on two footprints, rising to 0.88 at six or more. The seed varies the side by ±10%. A box is scaled down when it would be wider than 45% of a phone's width (54% for an object more than twice as wide as tall), or more than 1.7 times that side on wider planes (2.1 times for a long object), or taller than 1.7 times that side. Last, an object's optional `scale` (0.5 to 1.5) multiplies its size, a hand correction for an object the equal-area rule makes look too big or too small.
4. **Rotation and layer.** The seed turns each cut-out by up to 7° on two footprints and 8° on wider planes. The solver then works with the bounding box of the turned cut-out, which is what a visitor sees. Smaller boxes lie on higher layers, so where two objects overlap the small one stays whole and the large one loses little.
5. **Link rectangle.** The link rectangle is the middle 78% of the box, and at least `48 × 48` px.
6. **Order.** The seed sets the order in which objects are placed. The reading and tab order follow what the visitor sees: row bands run from top to bottom, and inside each band objects run from left to right. A band starts with its topmost object and holds the objects whose top edges lie less than half a footprint below it.
7. **Candidates.** Each object tries 720 seeded positions anywhere on the plane. The plane's target height follows from the boxes filling 72% of it. A position is rejected when:
   - its link rectangle comes within 4–9 px of another;
   - its box would share more than 16% of the smaller box with any one neighbour, a limit that rises with the footprint count to 20% at six or more;
   - all neighbours together would cover more than one and a half times that share of any one box, its own included;
   - it would put more than three centres within 72 px of height (four at seven footprints or more), which reads as a row;
   - it would start in the first 108 px when two objects already do (three at six footprints or more).
8. **Score.** Among the positions left, the lowest score wins. The score adds a penalty for sharing a centre line with a nearby object, for crowding closer than 28 px, for standing more than 36 px from every neighbour, and for running past the target height. It also adds a pull towards the top, which keeps the plane compact, and a little seeded noise.
9. **No free position.** If every candidate is rejected, the object drops into the highest place where neither its link rectangle nor its box touches anything.
10. **Gap filling.** The steps above leave holes that no later candidate happened to hit. A last pass takes up to ten objects from the foot of the plane, lowest first, and sets each into the widest empty spot higher up that accepts it under the rules of step 7. It skips a move that would leave a bare strip across the whole plane.
11. **Height.** The field is as tall as its lowest card plus 24 px. Narrow screens get a taller field. Nothing is hidden and nothing scrolls sideways. Every cut-out's box stays inside the field.

Under 320 px the plane is a single stream: objects follow each other at a pitch of about 288 px and are turned by up to 4.5°.

The build renders the field at 1024 px with a fixed seed and hides it until the script has laid it out for the visitor's screen. If the script fails, the server layout appears after three seconds with working links. With JavaScript off, a screen up to 1040 px wide (1024 plus a scrollbar) shows the same cards wrapping in reading order instead, so none lies past the screen's edge.

The seed keeps the placement order and each object's size and rotation for the whole visit. Resizing solves the plane again for the new width and puts the links in the new reading order without taking focus away; returning to a width restores its arrangement.

## Interaction

- Nothing rests under the objects. With a mouse or trackpad (`(hover: hover) and (pointer: fine)`), hover and keyboard focus lift the active object above its neighbours, straighten it, enlarge it by 3.5% and deepen its shadow over `190 ms`. A small card under the object shows its text. The pointer can move onto the card, and Escape hides it until the pointer or focus leaves. Nothing else moves.
- On a touch screen the first tap follows the link, and no card appears.
- Keyboard focus lifts the object and draws an outline around the link rectangle on any device.
- Objects do not move on their own.
- Reduced motion removes the transitions and keeps focus, contrast and order.

## Hard constraints

At every supported width: every object appears exactly once; there is no horizontal scroll; no link rectangle or cut-out box crosses the field's edge; link rectangles never overlap; targets are at least `48 × 48` CSS pixels; no pair of boxes and no object's neighbours together exceed the shares in step 7; hover and focus never reorder the layout. Without JavaScript every link lies inside the screen.

The overlap limits count bounding boxes, not ink. A sparse cut-out, such as a bent wire, can lose more of its visible pixels than its box share suggests when a neighbour lies on the corner where its ink is. The solver has no measure of where an object's ink sits.

## Reference widths

| Width | Footprints | Result |
| --- | --- | --- |
| Under 320 px | 1 | Single stream |
| 320, 360, 390, 440 px | 2 | Loose two-dimensional scatter |
| 768 px | 3 | Scatter |
| 1024 px | 4 | Scatter |
| 1440 px | 6 | Broad plane, larger objects, overlap up to 20% |
| 1920 px | 8 | Broad plane, four centres may share a band |

These follow from the footprint count, not from device breakpoints. On two footprints two objects often sit side by side, because two fit across the screen. The alignment penalty and the band rule keep those pairs from stacking into rows.

## Verification gates

- `collage-layout.test.ts` sweeps widths from `280` through `2560` px (every 16 px for 30 objects, every 48 px for 1, 5 and 14, every 80 px for 100) with seeds 71391, 223 and 44109. It fails on a missing or duplicate object, a small or clipped target, overlapping link rectangles, a cut-out past the field's edge, or a pair or an object over its overlap share at that width (16% and 24% on two footprints, rising to 20% and 30% at six or more).
- The same file checks the horizontal bands and the first row at 768, 802, 1024, 1440 and 1920 px for seeds 223, 71391 and 44109.
- It also pins the solved geometry for a set of widths and seeds. A change to the solver that moves anything fails there, and the commit that updates the hashes says why.
- Playwright runs at `1440 × 900` and at `360 × 780` with touch, and resizes within a test. It checks that every object is a separate link that resolves, that the links follow visual reading order, that Back returns to the same field, that resizing keeps focus and returning to a width restores its reading order, and that the server layout works without JavaScript. At `360 × 780` with touch and JavaScript off it checks that every link lies inside the screen.
- For a visual change, compare same-seed screenshots at 440, 390, 768 and 1440 px before and after.
- Before the public launch, test recognition with at least three people, including one older or less web-confident visitor. A visitor should recognise an object as a link to a project within roughly three seconds. The objects carry no title at any width, so the instruction before the field has to do that work.
