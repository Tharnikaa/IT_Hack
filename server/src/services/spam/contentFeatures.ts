import englishWords from 'an-array-of-english-words';
import { prisma } from '../../config/db';
import { SPAM } from '../../config/spam';
import { clamp, normalizeLeet, normalizeText, tokenizeText } from './textNormalizer';

const MASH_REGEX = /(qwert|asdf|zxcv|hjkl|uiop|sdfg)/;
const REPEAT_REGEX = /([\p{L}\p{N}])\1{4,}/u; // letters/digits only, so "!!!!!" is fine
const URL_REGEX = /(?:https?:\/\/|www\.)\S+/gi;
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_REGEX = /(?<!\d)(?:\+?\d[\d\s-]{7,}\d)(?!\d)/g;

const baseDictionary = new Set<string>([
  ...(englishWords as string[]),
  ...SPAM.campusVocabulary,
]);

let dynamicDictionary = new Set<string>(baseDictionary);

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PROFANITY_REGEX = new RegExp(
  `\\b(${SPAM.profanityWords.map(escapeRegex).join('|')})\\b`,
  'gi'
);

const stem = (t: string): string => t.replace(/(ing|ed|es|s)$/, '');

export function getDictionary(): Set<string> {
  return dynamicDictionary;
}

/**
 * Refresh the in-memory dictionary with tokens appearing in >= 3 resolved/closed issues.
 */
export async function refreshCampusDictionary(): Promise<number> {
  const resolved = await prisma.maintenanceIssue.findMany({
    where: { status: { in: ['RESOLVED', 'CLOSED'] } },
    select: { description: true },
    take: 5000,
  });

  const docFreq = new Map<string, number>();
  for (const row of resolved) {
    const tokens = new Set(tokenizeText(normalizeText(row.description)));
    for (const tok of tokens) {
      if (/^[a-z]{2,}$/.test(tok)) {
        docFreq.set(tok, (docFreq.get(tok) ?? 0) + 1);
      }
    }
  }

  const nextDict = new Set<string>(baseDictionary);
  let added = 0;
  for (const [tok, df] of docFreq.entries()) {
    if (df >= 3 && !nextDict.has(tok)) {
      nextDict.add(tok);
      added++;
    }
  }
  dynamicDictionary = nextDict;
  return added;
}

export function computeGibberish(
  tokens: string[],
  normalizedText: string,
  dict: Set<string> = dynamicDictionary
): number {
  if (REPEAT_REGEX.test(normalizedText) || MASH_REGEX.test(normalizedText)) {
    return 1;
  }
  if (tokens.length === 0) return 0;

  const latin = tokens.filter((t) => /^[a-z]+$/.test(t));
  if (latin.length < 3 || latin.length / tokens.length < 0.7) {
    return 0; // non-Latin or too little Latin text to judge fairly
  }

  const unknownCount = latin.filter((t) => !dict.has(t) && !dict.has(stem(t))).length;
  const unknownRatio = unknownCount / latin.length;
  return clamp((unknownRatio - 0.5) / 0.5, 0, 1);
}

export function isMeaninglessText(
  rawText: string,
  options?: { allowShortCode?: boolean; dict?: Set<string> }
): boolean {
  const dict = options?.dict ?? dynamicDictionary;
  const normalized = normalizeText(rawText);
  const tokens = tokenizeText(normalized);
  if (tokens.length === 0) return true;
  if (REPEAT_REGEX.test(normalized) || MASH_REGEX.test(normalized)) return true;

  const latin = tokens.filter((t) => /^[a-z]+$/.test(t));
  if (latin.length === 0 || latin.length / tokens.length < 0.7) {
    return false;
  }

  if (
    options?.allowShortCode &&
    tokens.some((t) => /\d/.test(t)) &&
    latin.every((t) => t.length <= 3)
  ) {
    return false;
  }

  const knownCount = latin.filter((t) => dict.has(t) || dict.has(stem(t))).length;
  if (knownCount === 0) return true;
  const unknownRatio = (latin.length - knownCount) / latin.length;
  return latin.length >= 2 && unknownRatio >= 0.75;
}

export function computeProfanity(normalizedText: string): number {
  const leetNormalized = normalizeLeet(normalizedText);
  const matches = leetNormalized.match(PROFANITY_REGEX);
  const count = matches ? matches.length : 0;
  return Math.min(1, count / 2);
}

export function computeLinks(rawText: string): number {
  const urls = rawText.match(URL_REGEX)?.length ?? 0;
  const emails = rawText.match(EMAIL_REGEX)?.length ?? 0;
  // Strip URLs and emails before counting phone numbers to avoid double counting
  const stripped = rawText.replace(URL_REGEX, ' ').replace(EMAIL_REGEX, ' ');
  const phones = stripped.match(PHONE_REGEX)?.length ?? 0;
  return Math.min(1, (urls + emails + phones) / 2);
}

export function computeAllCaps(rawText: string): number {
  const letters = rawText.match(/\p{L}/gu);
  if (!letters || letters.length < 15) return 0;
  const upperCount = rawText.match(/\p{Lu}/gu)?.length ?? 0;
  const ratio = upperCount / letters.length;
  if (ratio < 0.7) return 0;
  return clamp((ratio - 0.7) / 0.3, 0, 1);
}

export function computeTooShort(normalizedText: string): number {
  return clamp((30 - normalizedText.length) / 20, 0, 1);
}

export interface ContentFeatures {
  gibberish: number;
  profanity: number;
  links: number;
  allCaps: number;
  tooShort: number;
}

export function extractContentFeatures(
  rawDescription: string,
  normalizedText: string,
  tokens: string[],
  dict: Set<string> = dynamicDictionary
): ContentFeatures {
  return {
    gibberish: computeGibberish(tokens, normalizedText, dict),
    profanity: computeProfanity(normalizedText),
    links: computeLinks(rawDescription),
    allCaps: computeAllCaps(rawDescription),
    tooShort: computeTooShort(normalizedText),
  };
}
