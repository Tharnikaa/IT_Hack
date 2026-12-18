import crypto from 'crypto';

/**
 * Unicode NFKC normalization, lowercasing, and whitespace collapsing.
 */
export function normalizeText(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Split normalized text into word/number tokens using Unicode letter/number boundaries.
 */
export function tokenizeText(normalizedText: string): string[] {
  return normalizedText
    .split(/[^\p{L}\p{N}]+/u)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

/**
 * Map common leet-speak substitutions to plain Latin letters for profanity matching.
 */
export function normalizeLeet(text: string): string {
  return text
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's');
}

/**
 * Compute deterministic SHA-256 hash of normalized description (punctuation stripped).
 */
export function computeTextHash(description: string): string {
  const norm = normalizeText(description)
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return crypto.createHash('sha256').update(norm).digest('hex');
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}
