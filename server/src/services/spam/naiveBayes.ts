import { prisma } from '../../config/db';
import { SPAM } from '../../config/spam';
import { clamp, normalizeText, tokenizeText } from './textNormalizer';

export interface NaiveBayesState {
  ready: boolean;
  priorLogOdds: number;
  S: number; // total spam token df sum
  H: number; // total ham token df sum
  V: number; // vocabulary size
  spamDf: Map<string, number>;
  hamDf: Map<string, number>;
}

let modelState: NaiveBayesState = {
  ready: false,
  priorLogOdds: 0,
  S: 0,
  H: 0,
  V: 0,
  spamDf: new Map(),
  hamDf: new Map(),
};

export function getNaiveBayesTokens(text: string): string[] {
  return tokenizeText(normalizeText(text)).filter((t) => t.length >= 2);
}

/**
 * Score tokenized text using the in-memory binarized Naive Bayes model.
 * Returns a signed feature in [-1, 1], or 0 when the model is not ready.
 */
export function scoreNaiveBayes(tokens: string[], state: NaiveBayesState = modelState): number {
  if (!state.ready || state.V === 0) return 0;

  let llr = state.priorLogOdds;
  for (const t of new Set(tokens)) {
    const s = state.spamDf.get(t);
    const h = state.hamDf.get(t);
    if (s === undefined && h === undefined) continue;
    llr +=
      Math.log(((s ?? 0) + 1) / (state.S + state.V)) -
      Math.log(((h ?? 0) + 1) / (state.H + state.V));
  }

  const clampedLlr = clamp(llr, -8, 8);
  const probSpam = 1 / (1 + Math.exp(-clampedLlr));
  return 2 * (probSpam - 0.5);
}

/**
 * Build a NaiveBayesState from document arrays (exported for unit tests and retraining).
 */
export function buildNaiveBayesStateFromDocs(
  spamDocs: string[],
  validDocs: string[]
): { state: NaiveBayesState; rows: Array<{ token: string; spamDf: number; hamDf: number }> } {
  const ready =
    spamDocs.length >= SPAM.naiveBayes.minSpamDocs &&
    validDocs.length >= SPAM.naiveBayes.minValidDocs;

  const spamCounts = new Map<string, number>();
  const hamCounts = new Map<string, number>();

  for (const doc of spamDocs) {
    for (const t of new Set(getNaiveBayesTokens(doc))) {
      spamCounts.set(t, (spamCounts.get(t) ?? 0) + 1);
    }
  }

  for (const doc of validDocs) {
    for (const t of new Set(getNaiveBayesTokens(doc))) {
      hamCounts.set(t, (hamCounts.get(t) ?? 0) + 1);
    }
  }

  const allTokens = new Set([...spamCounts.keys(), ...hamCounts.keys()]);
  const rows: Array<{ token: string; spamDf: number; hamDf: number }> = [];
  const spamDf = new Map<string, number>();
  const hamDf = new Map<string, number>();
  let S = 0;
  let H = 0;

  for (const token of allTokens) {
    const s = spamCounts.get(token) ?? 0;
    const h = hamCounts.get(token) ?? 0;
    if (s + h < SPAM.naiveBayes.minTokenDf) continue;
    rows.push({ token, spamDf: s, hamDf: h });
    spamDf.set(token, s);
    hamDf.set(token, h);
    S += s;
    H += h;
  }

  const rawPrior =
    spamDocs.length + validDocs.length > 0
      ? spamDocs.length / (spamDocs.length + validDocs.length)
      : 0.5;
  const clampedPrior = clamp(rawPrior, SPAM.naiveBayes.minPrior, SPAM.naiveBayes.maxPrior);
  const priorLogOdds = Math.log(clampedPrior / (1 - clampedPrior));

  return {
    state: {
      ready,
      priorLogOdds,
      S,
      H,
      V: rows.length,
      spamDf,
      hamDf,
    },
    rows,
  };
}

/**
 * Load persisted spam_tokens into memory (called on startup and after retraining).
 */
export async function loadNaiveBayesModel(): Promise<boolean> {
  const [spamDocsCount, validDocsCount, tokens] = await Promise.all([
    prisma.maintenanceIssue.count({ where: { spamStatus: 'CONFIRMED_SPAM' } }),
    prisma.maintenanceIssue.count({
      where: {
        OR: [
          { status: { in: ['RESOLVED', 'CLOSED'] }, spamStatus: { not: 'CONFIRMED_SPAM' } },
          { spamStatus: 'CLEAN', spamReviewedAt: { not: null } },
        ],
      },
    }),
    prisma.spamToken.findMany(),
  ]);

  const ready =
    spamDocsCount >= SPAM.naiveBayes.minSpamDocs &&
    validDocsCount >= SPAM.naiveBayes.minValidDocs &&
    tokens.length > 0;

  const spamDf = new Map<string, number>();
  const hamDf = new Map<string, number>();
  let S = 0;
  let H = 0;

  for (const row of tokens) {
    spamDf.set(row.token, row.spamDf);
    hamDf.set(row.token, row.hamDf);
    S += row.spamDf;
    H += row.hamDf;
  }

  const rawPrior =
    spamDocsCount + validDocsCount > 0 ? spamDocsCount / (spamDocsCount + validDocsCount) : 0.5;
  const clampedPrior = clamp(rawPrior, SPAM.naiveBayes.minPrior, SPAM.naiveBayes.maxPrior);

  modelState = {
    ready,
    priorLogOdds: Math.log(clampedPrior / (1 - clampedPrior)),
    S,
    H,
    V: tokens.length,
    spamDf,
    hamDf,
  };

  return ready;
}

/**
 * Nightly job: recompute token document frequencies from all labeled issues,
 * rewrite spam_tokens in one transaction, and reload the in-memory model.
 */
export async function retrainNaiveBayes(): Promise<{
  ready: boolean;
  spamDocs: number;
  validDocs: number;
  vocabSize: number;
}> {
  const [spamIssues, validIssues] = await Promise.all([
    prisma.maintenanceIssue.findMany({
      where: { spamStatus: 'CONFIRMED_SPAM' },
      select: { description: true },
    }),
    prisma.maintenanceIssue.findMany({
      where: {
        OR: [
          { status: { in: ['RESOLVED', 'CLOSED'] }, spamStatus: { not: 'CONFIRMED_SPAM' } },
          { spamStatus: 'CLEAN', spamReviewedAt: { not: null } },
        ],
      },
      select: { description: true },
    }),
  ]);

  const { state, rows } = buildNaiveBayesStateFromDocs(
    spamIssues.map((i) => i.description),
    validIssues.map((i) => i.description)
  );

  await prisma.$transaction(async (tx) => {
    await tx.spamToken.deleteMany({});
    if (rows.length > 0) {
      await tx.spamToken.createMany({ data: rows });
    }
  });

  modelState = state;
  return {
    ready: state.ready,
    spamDocs: spamIssues.length,
    validDocs: validIssues.length,
    vocabSize: state.V,
  };
}

export function setNaiveBayesStateForTest(state: NaiveBayesState): void {
  modelState = state;
}
