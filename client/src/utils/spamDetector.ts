import { MaintenanceIssue, SpamStatus, User, UserRole } from '../types';

const MASH_REGEX = /(qwert|asdf|zxcv|hjkl|uiop|sdfg)/;
const REPEAT_REGEX = /([\p{L}\p{N}])\1{4,}/u;
const URL_REGEX = /(?:https?:\/\/|www\.)\S+/gi;
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_REGEX = /(?<!\d)(?:\+?\d[\d\s-]{7,}\d)(?!\d)/g;

const PROFANITY_WORDS = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dick',
  'pussy',
  'cunt',
  'whore',
  'slut',
  'idiot',
  'moron',
  'stupid',
  'bullshit',
  'motherfucker',
  'fucker',
  'dumbass',
  'jackass',
  'crap',
  'damn',
];

const PROFANITY_REGEX = new RegExp(`\\b(${PROFANITY_WORDS.join('|')})\\b`, 'gi');

// Core English + Campus vocabulary for client-side gibberish detection
const COMMON_WORDS = new Set([
  'the', 'be', 'to', 'of', 'and', 'a', 'in', 'that', 'have', 'i', 'it', 'for', 'not', 'on', 'with',
  'he', 'as', 'you', 'do', 'at', 'this', 'but', 'his', 'by', 'from', 'they', 'we', 'say', 'her',
  'she', 'or', 'an', 'will', 'my', 'one', 'all', 'would', 'there', 'their', 'what', 'so', 'up',
  'out', 'if', 'about', 'who', 'get', 'which', 'go', 'me', 'when', 'make', 'can', 'like', 'time',
  'no', 'just', 'him', 'know', 'take', 'people', 'into', 'year', 'your', 'good', 'some', 'could',
  'them', 'see', 'other', 'than', 'then', 'now', 'look', 'only', 'come', 'its', 'over', 'think',
  'also', 'back', 'after', 'use', 'two', 'how', 'our', 'work', 'first', 'well', 'way', 'even',
  'new', 'want', 'because', 'any', 'these', 'give', 'day', 'most', 'us', 'is', 'are', 'was',
  'were', 'been', 'has', 'had', 'does', 'did', 'very', 'need', 'needs', 'needed', 'please',
  'help', 'issue', 'problem', 'broken', 'not', 'working', 'work', 'repair', 'fix', 'fixed',
  'room', 'classroom', 'hall', 'lab', 'corridor', 'washroom', 'toilet', 'restroom', 'floor',
  'building', 'block', 'wing', 'door', 'window', 'wall', 'ceiling', 'roof', 'flooring', 'stairs',
  'staircase', 'lift', 'elevator', 'projector', 'smartboard', 'board', 'screen', 'display',
  'speaker', 'mic', 'microphone', 'audio', 'video', 'hdmi', 'vga', 'cable', 'wire', 'wiring',
  'switch', 'switchboard', 'socket', 'plug', 'power', 'electric', 'electrical', 'light', 'lights',
  'tubelight', 'bulb', 'lamp', 'fan', 'fans', 'ac', 'air', 'conditioning', 'cooler', 'cooling',
  'water', 'leak', 'leaking', 'leakage', 'pipe', 'tap', 'faucet', 'sink', 'drain', 'clogged',
  'blocked', 'seepage', 'overflow', 'bench', 'benches', 'desk', 'desks', 'chair', 'chairs',
  'table', 'tables', 'lectern', 'podium', 'whiteboard', 'blackboard', 'marker', 'duster',
  'curtain', 'curtains', 'blinds', 'lock', 'latch', 'hinge', 'handle', 'wifi', 'network',
  'internet', 'router', 'lan', 'ethernet', 'slow', 'down', 'disconnected', 'flicker',
  'flickering', 'spark', 'sparking', 'smoke', 'smell', 'burning', 'short', 'circuit', 'tripping',
  'noise', 'noisy', 'loud', 'loose', 'damaged', 'cracked', 'missing', 'dirty', 'clean',
  'cleaning', 'dust', 'trash', 'garbage', 'smelly', 'wet', 'slippery', 'hazard', 'unsafe',
  'dangerous', 'urgent', 'today', 'morning', 'afternoon', 'near', 'front', 'back', 'side',
  'left', 'right', 'corner', 'middle', 'inside', 'outside', 'above', 'below', 'since',
  'yesterday', 'hours', 'completely', 'stopped', 'turned', 'off', 'cannot', 'unable', 'open',
  'close', 'stuck', 'jammed', 'heating', 'hot', 'cold', 'warm', 'fan', 'blade', 'remote',
  'first', 'second', 'third', 'fourth', 'fifth', 'ground', 'basement', 'entrance', 'exit',
  'gate', 'main', 'aeronautical', 'engineering', 'mechanical', 'civil', 'computer', 'science',
  'electronics', 'department', 'dept', 'seminar', 'workshop', 'laboratory', 'stage', 'usb',
  'extension', 'battery', 'batteries', 'drinking', 'purifier', 'filter', 'heater', 'geyser',
  'exhaust', 'ventilator', 'pillar', 'beam', 'balcony', 'terrace', 'ramp', 'railing', 'stair',
  'button', 'alarm', 'bell', 'siren', 'extinguisher', 'fire', 'detector', 'camera', 'cctv',
  'modem', 'speed', 'connection', 'connecting', 'connect', 'doesnt', 'wont', 'isnt', 'arent',
  'damage', 'fault', 'faulty', 'defect', 'defective', 'error', 'bad', 'poor', 'much', 'more',
  'less', 'high', 'low', 'sound', 'making', 'coming', 'under', 'behind', 'beside', 'between',
  'there', 'here', 'being', 'will', 'should', 'could', 'must', 'wants', 'getting', 'got',
  'turn', 'turning', 'start', 'started', 'starting', 'stop', 'stopping', 'opened', 'opening',
  'closed', 'closing', 'locked', 'locking', 'jam', 'tight', 'cool', 'aircon', 'conditioner',
  'leaked', 'drip', 'dripping', 'dripped', 'flood', 'flooded', 'flooding', 'choked', 'flush',
  'flushing', 'basin', 'seat', 'cover', 'lid', 'pipes', 'drainage', 'sewage', 'smelling',
  'odor', 'odour', 'stink', 'stinking', 'dusty', 'unclean', 'mess', 'messy', 'bin', 'bins',
  'full', 'empty', 'gone', 'stolen', 'torn', 'ripped', 'crack', 'chipped', 'bent', 'warped',
  'wobbly', 'shaking', 'squeaking', 'creaking', 'stool', 'stools', 'cupboard', 'locker', 'shelf',
  'shelves', 'chalk', 'bulbs', 'tube', 'tubelights', 'led', 'lamps', 'blades', 'regulator',
  'fuse', 'fused', 'trip', 'tripped', 'shock', 'supply', 'outage', 'yes', 'three', 'four',
  'five', 'six', 'seven', 'eight', 'nine', 'ten', 'row', 'column', 'center', 'centre', 'top',
  'bottom', 'edge', 'next', 'opposite', 'dim', 'blurry', 'blank', 'dead', 'hanging', 'falling',
  'shattered', 'peeling', 'rusted', 'burnt', 'melted', 'sparked', 'clog', 'overflowing',
  'foul', 'stain', 'stained', 'damp', 'mold', 'pest', 'insects', 'doorbell', 'hinges', 'glass',
  'mirror', 'tile', 'tiles', 'port', 'panel', 'meter', 'amplifier', 'rack', 'ups', 'generator',
  'annex', 'lecture', 'class',
]);

const stem = (t: string) => t.replace(/(ing|ed|es|s)$/, '');
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export function isMeaninglessText(
  text: string,
  options?: { allowShortCode?: boolean }
): boolean {
  const normalized = normalizeText(text);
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

  const knownCount = latin.filter((t) => COMMON_WORDS.has(t) || COMMON_WORDS.has(stem(t))).length;
  if (knownCount === 0) return true;
  const unknownRatio = (latin.length - knownCount) / latin.length;
  return latin.length >= 2 && unknownRatio >= 0.75;
}

export function normalizeText(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function tokenizeText(normalized: string): string[] {
  return normalized
    .split(/[^\p{L}\p{N}]+/u)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

function normalizeLeet(text: string): string {
  return text
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's');
}

function jaccardSimilarity(a: string[], b: string[]): number {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const x of setA) {
    if (setB.has(x)) intersection++;
  }
  return intersection / (setA.size + setB.size - intersection);
}

export const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'guerrillamail.com',
  'tempmail.com',
  '10minutemail.com',
  'yopmail.com',
  'throwawaymail.com',
  'trashmail.com',
  'fakeinbox.com',
  'getnada.com',
]);

export interface ClientSpamResult {
  blockedError?: string;
  spamScore: number;
  spamStatus: SpamStatus;
  spamReasons: Record<string, number>;
}

const ROLE_LIMITS: Record<UserRole, { hour: number; day: number } | null> = {
  STUDENT: { hour: 5, day: 15 },
  FACULTY: { hour: 10, day: 30 },
  MAINTENANCE_STAFF: { hour: 10, day: 30 },
  DEAN: null,
  HOD: null,
};

export async function detectFaceInDataUrl(dataUrl: string): Promise<boolean> {
  const FaceDetectorCtor = (
    window as unknown as {
      FaceDetector?: new (opts?: { fastMode?: boolean; maxDetectedFaces?: number }) => {
        detect: (image: HTMLImageElement) => Promise<unknown[]>;
      };
    }
  ).FaceDetector;
  if (!FaceDetectorCtor) return false;

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = dataUrl;
    });
    const detector = new FaceDetectorCtor({ fastMode: true, maxDetectedFaces: 5 });
    const faces = await detector.detect(img);
    return Array.isArray(faces) && faces.length > 0;
  } catch {
    return false;
  }
}

export function evaluateClientIssueSpam(params: {
  user: User;
  description: string;
  locationDescription?: string;
  isSafetyHazard: boolean;
  images: string[];
  imageContainsPerson?: boolean;
  existingIssues: MaintenanceIssue[];
}): ClientSpamResult {
  const now = Date.now();
  const normalized = normalizeText(params.description);
  const tokens = tokenizeText(normalized);

  // Stage 1: Hard rules
  if (params.user.reportingBlockedUntil && new Date(params.user.reportingBlockedUntil).getTime() > now) {
    const dateStr = params.user.reportingBlockedUntil.slice(0, 10);
    return {
      blockedError: `Reporting is blocked until ${dateStr}. Please contact the maintenance office.`,
      spamScore: 1,
      spamStatus: 'CONFIRMED_SPAM',
      spamReasons: {},
    };
  }

  if (normalized.length < 10 || tokens.length < 2) {
    return {
      blockedError: 'Description must be at least 10 characters and 2 words.',
      spamScore: 0,
      spamStatus: 'CLEAN',
      spamReasons: {},
    };
  }

  if (isMeaninglessText(params.description)) {
    return {
      blockedError: 'Please enter meaningful words describing the problem.',
      spamScore: 1,
      spamStatus: 'CONFIRMED_SPAM',
      spamReasons: { gibberish: 2 },
    };
  }

  if (params.locationDescription && params.locationDescription.trim()) {
    const parenMatch = params.locationDescription.match(/\(([^)]+)\)\s*$/);
    const spotToCheck = parenMatch ? parenMatch[1] : params.locationDescription;
    if (isMeaninglessText(spotToCheck, { allowShortCode: true })) {
      return {
        blockedError: 'Please enter meaningful words for the specific location spot.',
        spamScore: 1,
        spamStatus: 'CONFIRMED_SPAM',
        spamReasons: { gibberish: 2 },
      };
    }
  }

  if (!params.images || params.images.length === 0) {
    return {
      blockedError: 'Please upload or capture at least one photo of the issue.',
      spamScore: 0,
      spamStatus: 'CLEAN',
      spamReasons: {},
    };
  }

  if (params.imageContainsPerson) {
    return {
      blockedError:
        'Photos containing humans or faces are not allowed. Please upload a photo showing only the maintenance issue.',
      spamScore: 1,
      spamStatus: 'CONFIRMED_SPAM',
      spamReasons: { imageContainsPerson: 1 },
    };
  }

  const limit = ROLE_LIMITS[params.user.role];
  const userIssues = params.existingIssues.filter((i) => i.reportedById === params.user.id);
  const lastHourCount = userIssues.filter(
    (i) => now - new Date(i.createdAt).getTime() < 3600_000
  ).length;
  const lastDayCount = userIssues.filter(
    (i) => now - new Date(i.createdAt).getTime() < 86400_000
  ).length;

  if (limit) {
    if (lastHourCount >= limit.hour) {
      return {
        blockedError: `Hourly report limit (${limit.hour}/hour) reached. Please try again later.`,
        spamScore: 0,
        spamStatus: 'CLEAN',
        spamReasons: {},
      };
    }
    if (lastDayCount >= limit.day) {
      return {
        blockedError: `Daily report limit (${limit.day}/day) reached. Please try again tomorrow.`,
        spamScore: 0,
        spamStatus: 'CLEAN',
        spamReasons: {},
      };
    }
  }

  if (params.user.role === 'DEAN' || params.user.role === 'HOD') {
    return { spamScore: 0, spamStatus: 'CLEAN', spamReasons: {} };
  }

  // Stage 2: Content features
  let gibberish = 0;
  if (REPEAT_REGEX.test(normalized) || MASH_REGEX.test(normalized)) {
    gibberish = 1;
  } else {
    const latin = tokens.filter((t) => /^[a-z]+$/.test(t));
    if (latin.length >= 3 && latin.length / Math.max(1, tokens.length) >= 0.7) {
      const unknown = latin.filter((t) => !COMMON_WORDS.has(t) && !COMMON_WORDS.has(stem(t))).length;
      gibberish = clamp((unknown / latin.length - 0.5) / 0.5, 0, 1);
    }
  }

  const leet = normalizeLeet(normalized);
  const profanityMatches = leet.match(PROFANITY_REGEX);
  const profanity = Math.min(1, (profanityMatches ? profanityMatches.length : 0) / 2);

  const urls = params.description.match(URL_REGEX)?.length ?? 0;
  const emails = params.description.match(EMAIL_REGEX)?.length ?? 0;
  const stripped = params.description.replace(URL_REGEX, ' ').replace(EMAIL_REGEX, ' ');
  const phones = stripped.match(PHONE_REGEX)?.length ?? 0;
  const links = Math.min(1, (urls + emails + phones) / 2);

  const letters = params.description.match(/\p{L}/gu);
  let allCaps = 0;
  if (letters && letters.length >= 15) {
    const upper = params.description.match(/\p{Lu}/gu)?.length ?? 0;
    const ratio = upper / letters.length;
    if (ratio >= 0.7) allCaps = clamp((ratio - 0.7) / 0.3, 0, 1);
  }

  const tooShort = clamp((30 - normalized.length) / 20, 0, 1);

  // Stage 3: Same-user duplicate & image reuse
  const recent24h = userIssues.filter((i) => now - new Date(i.createdAt).getTime() < 86400_000);
  const selfDuplicate = recent24h.some((prev) => {
    const prevNorm = normalizeText(prev.description);
    if (prevNorm === normalized) return true;
    return jaccardSimilarity(tokenizeText(prevNorm), tokens) > 0.8;
  })
    ? 1
    : 0;

  const recent7d = userIssues.filter((i) => now - new Date(i.createdAt).getTime() < 7 * 86400_000);
  const imageReuse =
    params.images.length > 0 &&
    recent7d.some((prev) => prev.images.some((img) => params.images.includes(img)))
      ? 1
      : 0;

  // Stage 4: User behavior
  const confirmedSpamCount = userIssues.filter((i) => i.spamStatus === 'CONFIRMED_SPAM').length;
  const userSpamRate = (confirmedSpamCount + 1) / (userIssues.length + 2);
  const velocity = clamp((lastHourCount - 2) / 3, 0, 1);
  const strikes = params.user.spamStrikes ?? 0;

  // Stage 5: Logistic regression combiner
  const weights: Record<string, number> = {
    userSpamRate: 2.5,
    selfDuplicate: 2.5,
    gibberish: 2.0,
    imageReuse: 2.0,
    profanity: 1.5,
    links: 1.5,
    velocity: 1.5,
    tooShort: 1.0,
    allCaps: 0.8,
  };
  const features: Record<string, number> = {
    userSpamRate,
    selfDuplicate,
    gibberish,
    imageReuse,
    profanity,
    links,
    velocity,
    tooShort,
    allCaps,
  };

  let z = -3.0;
  const reasons: Record<string, number> = {};
  for (const [k, w] of Object.entries(weights)) {
    const contrib = w * (features[k] ?? 0);
    if (contrib !== 0) reasons[k] = Number(contrib.toFixed(2));
    z += contrib;
  }

  let score = 1 / (1 + Math.exp(-z));
  const hasBehavior = selfDuplicate > 0 || imageReuse > 0 || velocity > 0 || strikes > 0;
  if (!hasBehavior) {
    score = Math.min(score, 0.74);
  }

  let decision: SpamStatus =
    score >= 0.75 ? 'QUARANTINED' : score >= 0.4 ? 'FLAGGED' : 'CLEAN';

  if (
    decision === 'QUARANTINED' &&
    (params.isSafetyHazard || params.user.role === 'FACULTY' || params.user.role === 'MAINTENANCE_STAFF')
  ) {
    decision = 'FLAGGED';
  }

  return {
    spamScore: Number(score.toFixed(3)),
    spamStatus: decision,
    spamReasons: reasons,
  };
}
