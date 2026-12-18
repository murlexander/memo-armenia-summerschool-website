// Translation fallback: Russian is the source. Missing pieces stay null; empty Russian fields stay empty,
// so placeholders only mark real gaps. Pure, so the unit tests run in plain Node.

/** A translated field: the translation when written, null while the source has text, '' when the source is empty. */
export function translatedText(own: string | undefined, source: string): string | null {
  return source.trim() ? own ?? null : own ?? '';
}
