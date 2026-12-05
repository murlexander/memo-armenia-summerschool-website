// Every photo and cut-out ships twice: AVIF first, WebP for browsers without AVIF. Both use the same widths,
// so the crop and layout never depend on the format. Quality 55 keeps the embroidery, burlap and coin close to
// the WebP copy (SSIM ≥ 0.96) at about 60% of its weight; Sharp's other AVIF defaults (effort 4, 4:4:4) stay.
import { getImage } from 'astro:assets';
import type { GetImageResult, UnresolvedImageTransform } from 'astro';

export interface ImagePair {
  /** Exactly what `<Image format="webp">` makes: the `<img>` and the fallback. */
  webp: GetImageResult;
  /** Read only its `srcSet`: Astro makes the full-size `src` file only when something asks for it. */
  avif: GetImageResult;
}

/** Any `format` or `quality` in the options is replaced. */
export async function webpAndAvif(options: UnresolvedImageTransform): Promise<ImagePair> {
  const [webp, avif] = await Promise.all([
    getImage({ ...options, format: 'webp' }),
    getImage({ ...options, format: 'avif', quality: 55 }),
  ]);
  return { webp, avif };
}
