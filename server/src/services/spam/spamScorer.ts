import { SpamStatus, UserRole } from '@prisma/client';
import { SPAM } from '../../config/spam';
import { extractContentFeatures } from './contentFeatures';
import { checkImageReuse, checkSelfDuplicate, computeDHash } from './duplicateAndImage';
import { assertIssueImagesValid, HumanFaceDetector } from './imageModeration';
import { getNaiveBayesTokens, scoreNaiveBayes } from './naiveBayes';
import { computeTextHash, normalizeText, tokenizeText } from './textNormalizer';
import { assertUserCanReport, getUserBehaviorFeatures } from './userBehavior';

export interface SpamFeatures {
  userSpamRate: number;
  selfDuplicate: number;
  gibberish: number;
  imageReuse: number;
  nb: number;
  profanity: number;
  links: number;
  velocity: number;
  tooShort: number;
  allCaps: number;
}

export function computeSpamScore(features: SpamFeatures): {
  score: number;
  reasons: Record<string, number>;
} {
  const reasons: Record<string, number> = {};
  let z = SPAM.weights.bias;

  for (const [name, weight] of Object.entries(SPAM.weights.features)) {
    const val = features[name as keyof SpamFeatures] ?? 0;
    const contribution = weight * val;
    if (contribution !== 0) {
      reasons[name] = Number(contribution.toFixed(2));
    }
    z += contribution;
  }

  return {
    score: 1 / (1 + Math.exp(-z)),
    reasons,
  };
}

/**
 * Apply decision thresholds and fail-open safeguards (spam.md §7.2 & §7.3).
 */
export function decideSpamStatus(params: {
  rawScore: number;
  features: SpamFeatures;
  spamStrikes: number;
  role: UserRole;
  isSafetyHazard: boolean;
}): { finalScore: number; decision: SpamStatus } {
  if (params.role === 'ADMIN') {
    return { finalScore: 0, decision: 'CLEAN' };
  }

  const hasBehavioralEvidence =
    params.features.selfDuplicate > 0 ||
    params.features.imageReuse > 0 ||
    params.features.velocity > 0 ||
    params.spamStrikes > 0;

  let finalScore = params.rawScore;
  if (!hasBehavioralEvidence) {
    finalScore = Math.min(finalScore, SPAM.thresholds.textOnlyCap);
  }

  let decision: SpamStatus;
  if (finalScore >= SPAM.thresholds.quarantine) {
    decision = 'QUARANTINED';
  } else if (finalScore >= SPAM.thresholds.flag) {
    decision = 'FLAGGED';
  } else {
    decision = 'CLEAN';
  }

  // Safeguard 2 & 3: Safety hazards and Faculty/Staff are never quarantined automatically
  if (
    decision === 'QUARANTINED' &&
    (params.isSafetyHazard || params.role === 'FACULTY' || params.role === 'MAINTENANCE_STAFF')
  ) {
    decision = 'FLAGGED';
  }

  return { finalScore: Number(finalScore.toFixed(3)), decision };
}

export interface SpamEvaluationResult {
  textHash: string;
  imagePhashes: string[];
  spamScore: number | null;
  spamStatus: SpamStatus;
  spamReasons: Record<string, number> | null;
}

/**
 * Full Stages 1-5 evaluation for POST /api/issues.
 */
export async function evaluateIssueSpam(params: {
  userId: string;
  description: string;
  locationDescription?: string;
  isSafetyHazard: boolean;
  imageBuffers?: Array<{ mimeType: string; buffer: Buffer }>;
  skipImageModeration?: boolean;
  imageDetector?: HumanFaceDetector;
}): Promise<SpamEvaluationResult> {
  const normalizedText = normalizeText(params.description);
  const tokens = tokenizeText(normalizedText);
  const textHash = computeTextHash(params.description);

  if (!params.skipImageModeration) {
    await assertIssueImagesValid(params.imageBuffers, { detector: params.imageDetector });
  }

  // Stage 1 always runs (unless SPAM.mode === 'OFF')
  let userCtx = { role: 'STUDENT' as UserRole, spamStrikes: 0 };
  if (SPAM.mode !== 'OFF') {
    userCtx = await assertUserCanReport(
      params.userId,
      normalizedText,
      tokens,
      params.description,
      params.locationDescription
    );
  }

  // Compute dHashes for REPORTED images regardless of mode so history builds up
  const imagePhashes: string[] = [];
  if (params.imageBuffers && params.imageBuffers.length > 0) {
    for (const img of params.imageBuffers) {
      try {
        imagePhashes.push(await computeDHash(img.buffer));
      } catch {
        // Non-fatal: if sharp cannot hash a malformed buffer, skip phash
      }
    }
  }

  if (SPAM.mode === 'OFF' || userCtx.role === 'ADMIN') {
    return {
      textHash,
      imagePhashes,
      spamScore: null,
      spamStatus: 'CLEAN',
      spamReasons: null,
    };
  }

  // Stages 2, 3, 4
  const content = extractContentFeatures(params.description, normalizedText, tokens);
  const [selfDuplicate, imageReuse, behavior] = await Promise.all([
    checkSelfDuplicate(params.userId, params.description, textHash),
    checkImageReuse(params.userId, imagePhashes),
    getUserBehaviorFeatures(params.userId, userCtx.spamStrikes),
  ]);

  const nb = scoreNaiveBayes(getNaiveBayesTokens(params.description));

  const features: SpamFeatures = {
    userSpamRate: behavior.userSpamRate,
    selfDuplicate,
    gibberish: content.gibberish,
    imageReuse,
    nb,
    profanity: content.profanity,
    links: content.links,
    velocity: behavior.velocity,
    tooShort: content.tooShort,
    allCaps: content.allCaps,
  };

  const { score, reasons } = computeSpamScore(features);
  const { finalScore, decision } = decideSpamStatus({
    rawScore: score,
    features,
    spamStrikes: behavior.spamStrikes,
    role: userCtx.role,
    isSafetyHazard: params.isSafetyHazard,
  });

  // Apply rollout mode (SHADOW -> always CLEAN; FLAG_ONLY -> cap QUARANTINED to FLAGGED)
  let effectiveStatus: SpamStatus = decision;
  if (SPAM.mode === 'SHADOW') {
    effectiveStatus = 'CLEAN';
  } else if (SPAM.mode === 'FLAG_ONLY' && effectiveStatus === 'QUARANTINED') {
    effectiveStatus = 'FLAGGED';
  }

  return {
    textHash,
    imagePhashes,
    spamScore: finalScore,
    spamStatus: effectiveStatus,
    spamReasons: {
      ...reasons,
      ...(SPAM.mode !== 'FULL' && decision !== effectiveStatus ? { _shadowDecision: decision === 'QUARANTINED' ? 2 : 1 } : {}),
    },
  };
}
