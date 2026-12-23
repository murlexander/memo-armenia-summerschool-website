// The `sizes` of a project's cover in a tile (FOUND, «Другие проекты студии»). A cover is cropped square at build time
// (ProjectTile.astro) and shown 1.11 times the tile's width, so 5% stays out at each edge (global.css,
// .catalogue-photo). So the file it asks for is that zoomed square at the screen's density: on a phone with a 3×
// screen, the density of 2× (as phoneAt2x in density.ts). Each grid's tile width is worked out below from its CSS,
// screen width by screen width; change them together.
/** The zoom of a cover in its square (global.css, .catalogue-photo img). */
const COVER_ZOOM = 1.11;

/** From a screen width up (px), the tile's width as a CSS length; the last step, from 0, is the phone's. */
type TileStep = readonly [minWidth: number, width: string];

/** Steps from 720px up are a tablet's or a computer's; below it a phone's, where a 3× screen takes the 2× file. */
export function tileSizes(steps: readonly TileStep[]): string {
  if (steps.at(-1)?.[0] !== 0) throw new Error('tileSizes needs a last step from 0');
  const zoomed = (width: string) => `${width.replace(/^calc\(/, '(')} * ${COVER_ZOOM}`;
  return steps.flatMap(([minWidth, width]) => {
    const from = minWidth > 0 ? `(min-width: ${minWidth}px)` : '';
    if (minWidth >= 720) return [`${from} calc(${zoomed(width)})`];
    const dense = minWidth > 0 ? `${from} and ${DENSE}` : DENSE;
    return [`${dense} calc(${zoomed(width)} * 2 / 3)`, `${from} calc(${zoomed(width)})`.trim()];
  }).join(', ');
}

/** density.ts: a phone with a 3× screen takes the image a 2× screen would. */
const DENSE = '(min-resolution: 2.5dppx)';

/**
 * FOUND (.catalogue): auto-fill columns of at least clamp(9rem, 20vw, 15rem) with gaps of clamp(1rem, 3vw, 2.5rem),
 * across the page less a gutter of clamp(1rem, 4vw, 4rem) on each side; each tile takes an equal share. Up to 1332px
 * that is four columns from 694px, three from 504px and two below; from 1333px the gap is 40px and a fifth column
 * comes at 1479px; from 1600px the gutters are 64px and another column comes every 280px.
 */
export const catalogueSizes = tileSizes([
  [2608, 'calc(11.111vw - 49.78px)'],
  [2328, 'calc(12.5vw - 51px)'],
  [2048, 'calc(14.286vw - 52.57px)'],
  [1768, 'calc(16.667vw - 54.67px)'],
  [1600, 'calc(20vw - 57.6px)'],
  [1479, 'calc(18.4vw - 32px)'],
  [1333, 'calc(23vw - 30px)'],
  [694, '20.75vw'],
  [504, '28.67vw'],
  [0, 'calc(46vw - 8px)'],
]);

/**
 * A project page's «Другие проекты студии» (.project-related-list): auto-fill columns of at least clamp(9rem, 14vw,
 * 12rem) with 1.5rem gaps across the page, which is at most 100rem wide; a row that would leave one tile alone holds
 * fewer, each as wide. Below 720px one row that scrolls, its tiles min(42%, 12rem) of the column.
 */
export const relatedSizes = tileSizes([
  [1728, '208px'],
  [1617, 'calc(14.286vw - 38.86px)'],
  [1600, 'calc(16.667vw - 41.33px)'],
  [1383, 'calc(15.333vw - 20px)'],
  [887, 'calc(18.4vw - 19.2px)'],
  [720, 'calc(23vw - 18px)'],
  [497, '12rem'],
  [400, '38.64vw'],
  [0, 'calc(42vw - .84rem)'],
]);

/**
 * A project page's main photo (.main-photo): half the page from 900px, at most 40rem, and the whole page less its
 * gutters below that. An upright one is cut to the same zoomed square as the project's cover (MainPhoto.astro).
 */
export const mainPhotoSizes = '(min-width: 900px) min(640px, 50vw), calc(100vw - 2rem)';
export const squareMainPhotoSizes = `(min-width: 900px) calc(min(640px, 50vw) * ${COVER_ZOOM}), calc((100vw - 2rem) * ${COVER_ZOOM})`;

/** The square sizes a cover is cut at, up to the photo's shorter side. */
export function coverWidths(width: number, height: number): number[] {
  const side = Math.min(width, height);
  const widths = [240, 320, 400, 480, 600, 720].filter((candidate) => candidate <= side);
  return widths.length > 0 ? widths : [side];
}

/** The sizes a square main photo is cut at; a photo too small for the largest also comes at its full side. */
export function squareMainPhotoWidths(width: number, height: number): number[] {
  const largest = Math.min(width, height, 1440);
  return [...[480, 720, 960, 1200].filter((candidate) => candidate < largest), largest];
}
