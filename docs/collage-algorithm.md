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
- the localized object label (the title that rests under it on touch screens), story, project title and alternative text;
- the image with its smaller candidate, the pixel size of the original cut-out, and the normalized bounding box of its visible pixels;
- an optional visual weight between 0.94 and 1.06, which no content supplies yet.

In the team preview a project without a settled object takes a place as a circle: grey when its object is uncertain, red when none is known. The solver treats a circle as a square cut-out.

Every object is one semantic link. Its link rectangle is at least `48 × 48` CSS pixels, and no two link rectangles overlap. The cut-out is larger than its link rectangle and is centred on it.

## Card modes

The measured width and the pointer decide how a card looks (`fieldMode`):

| Mode | When | Card |
| --- | --- | --- |
| `single` | under 320 px wide | one object after another, each with its title and ↗ under it |
| `compact` | touch screen, two footprints (320 px up to about 611 px) | the object alone: no title, no arrow, no hover card |
| `touch` | touch screen, three footprints or more | the object with its title and ↗ under it |
| `fine` | mouse or trackpad | the object alone; hover and focus show its story |

## Placement method

1. **Seed.** The browser draws a fresh seed for each visit and keeps it in session storage. Returning with Back restores the previous seed, so the field looks as the visitor left it. Every random value comes from `hash(seed, object ID, property)`, so resizing or adding one object does not scramble the others.
2. **Footprints.** The solver counts how many footprints of roughly `184–198` px fit into the width inside its gutters, up to eight, and never fewer than two once `288` px are usable. The count sets object size and the tuning below. It is not a set of columns, and positions are continuous.
3. **Size.** Every object gets the same visible area whatever its proportions, so a round plate is no bigger than a long knife. The visible box has the area of a square whose side is a share of the footprint: 0.8 on two footprints, rising to 0.88 at six or more, and 0.7 where a title rests under each object. The seed varies the side by ±10%. A box is scaled down when it would be wider than 45% of a phone's width (54% for an object more than twice as wide as tall), or more than 1.7 times that side on wider planes (2.1 times for a long object), or taller than 1.7 times that side.
4. **Rotation and layer.** The seed turns each cut-out by up to 7° on two footprints and 8° on wider planes. The solver then works with the bounding box of the turned cut-out, which is what a visitor sees. Smaller boxes lie on higher layers, so where two objects overlap the small one stays whole and the large one loses little.
5. **Link rectangle.** The link rectangle is the middle 78% of the box. Where a title rests under the object it is the middle 88%, at least 112 px wide, plus a title row sized for that title. The solver estimates the title's lines at the card's width from the advance widths of the title font, rounded up per class of characters, so the estimate never runs short. A card whose title would take more than three lines widens until it fits in three, up to one footprint (the whole usable width in the single stream). The row is `.6rem` of padding plus `1.125rem` a line; the card passes its line count to the CSS as `--label-lines`, which sets the row and clamps the title to that many lines. The clamp cuts a title short only if the font ever runs wider than the estimate, or a title is too long for three lines on a card one footprint wide.
6. **Order.** The seed sets the order in which objects are placed. That order is also the reading and tab order.
7. **Candidates.** Each object tries 720 seeded positions anywhere on the plane. The plane's target height follows from the boxes filling 72% of it. A position is rejected when:
   - its link rectangle, title included, comes within 4–9 px of another;
   - its box would lie on a neighbour's title lines, or a neighbour's box on its own (with 1 px to spare, because the page rounds rotations and sizes);
   - its box would share more than 16% of the smaller box with any one neighbour, a limit that rises with the footprint count to 20% at six or more;
   - all neighbours together would cover more than one and a half times that share of any one box, its own included;
   - it would put more than three centres within 72 px of height (four at seven footprints or more), which reads as a row;
   - it would start in the first 108 px when two objects already do (three at six footprints or more).
8. **Score.** Among the positions left, the lowest score wins. The score adds a penalty for sharing a centre line with a nearby object, for crowding closer than 28 px, for standing more than 36 px from every neighbour, and for running past the target height. It also adds a pull towards the top, which keeps the plane compact, and a little seeded noise.
9. **No free position.** If every candidate is rejected, the object drops into the highest place where its whole card touches nothing.
10. **Gap filling.** The steps above leave holes that no later candidate happened to hit. A last pass takes up to ten objects from the foot of the plane, lowest first, and sets each into the widest empty spot higher up that accepts it under the rules of step 7. It skips a move that would leave a bare strip across the whole plane.
11. **Height.** The field is as tall as its lowest card plus 24 px. Narrow screens get a taller field. Nothing is hidden and nothing scrolls sideways. Every cut-out's box stays inside the field.

Under 320 px the plane is a single stream: objects follow each other at a pitch of about 288 px and are turned by up to 4.5°.

The build renders the field at 1024 px with a fixed seed and hides it until the script has laid it out for the visitor's screen. If the script does not run, the server layout appears after three seconds with working links.

The seed keeps the order and each object's size and rotation for the whole visit. Resizing solves the plane again for the new width, and returning to a width restores its arrangement.

## Interaction

- With a mouse or trackpad nothing rests under the objects. Hover and keyboard focus lift the active object above its neighbours, straighten it, enlarge it by 3.5% and deepen its shadow over `190 ms`. A small card under the object shows its name and story. Nothing else moves.
- On a touch screen the first tap follows the link. Tablets show each object's title and ↗ at rest, without a capsule, border or fill. Phones with two footprints show the objects alone.
- Keyboard focus draws an outline around the link rectangle in every mode.
- Objects do not move on their own.
- Reduced motion removes the transitions and keeps focus, contrast and order.

## Hard constraints

At every supported width: every object appears exactly once; there is no horizontal scroll; no link rectangle, title or cut-out box crosses the field's edge; link rectangles never overlap; targets are at least `48 × 48` CSS pixels; no pair of boxes and no object's neighbours together exceed the shares in step 7; no title runs past its card and no neighbour's box lies on it; hover and focus never reorder the layout.

A cut-out's own box reaches 6% of its height below the figure, into the top of its own title row, so a tall object can touch the first line of its own title.

The overlap limits count bounding boxes, not ink. A sparse cut-out, such as a bent wire, can lose more of its visible pixels than its box share suggests when a neighbour lies on the corner where its ink is. The solver has no measure of where an object's ink sits.

## Reference widths

| Width | Footprints | Result |
| --- | --- | --- |
| Under 320 px | 1 | Single stream with titles |
| 320, 360, 390, 440 px | 2 | Loose two-dimensional scatter; objects alone |
| 768 px | 3 | Scatter; on touch, a title under each object |
| 1024 px | 4 | Scatter |
| 1440 px | 6 | Broad plane, larger objects, overlap up to 20% |
| 1920 px | 8 | Broad plane, four centres may share a band |

These follow from the footprint count, not from device breakpoints. On two footprints two objects often sit side by side, because two fit across the screen. The alignment penalty and the band rule keep those pairs from stacking into rows.

## Verification gates

- `collage-layout.test.ts` sweeps widths from `280` through `2560` px (every 16 px for 30 objects, every 48 px for 1, 5 and 14, every 80 px for 100) with seeds 71391, 223 and 44109, each with a fine pointer and with touch. It fails on a missing or duplicate object, a small or clipped target, overlapping link rectangles, a cut-out past the field's edge, a pair or an object over its overlap share at that width (16% and 24% on two footprints, rising to 20% and 30% at six or more), a title row that disagrees with its title's estimated lines, a title cut short on a card that could still widen, a title row that leaves less than 48 px for the figure, or a cut-out on a neighbour's title. The test titles run from 5 to 34 characters in Russian, English and Armenian.
- The same file checks the horizontal bands and the first row at 768, 802, 1024, 1440 and 1920 px for seeds 223, 71391 and 44109, with a fine pointer.
- It also pins the solved geometry for a set of widths and seeds. A change to the solver that moves anything fails there, and the commit that updates the hashes says why.
- Playwright runs at `1440 × 900` and at `360 × 780` with touch, and resizes within a test. It checks that every object is a separate link that resolves, that Back returns to the same field, that resizing keeps order and focus, and that the server layout works without JavaScript. At `768 × 1024` and `1024 × 1366` with touch it checks in the real font that every title is shown in full and stays inside its card.
- For a visual change, compare same-seed screenshots at 440, 390, 768 and 1440 px before and after.
- Before the public launch, test recognition with at least three people, including one older or less web-confident visitor. A visitor should recognise an object as a link to a project within roughly three seconds. On a phone the objects carry no title, so the instruction before the field has to do that work.
