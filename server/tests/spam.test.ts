import { IssueStatus } from '@prisma/client';
import sharp from 'sharp';
import request from 'supertest';
import { createApp } from '../src/app';
import { signRegisterFormToken, verifyRegisterFormToken } from '../src/routes/auth.routes';
import { canTransitionIssue } from '../src/services/issue.service';
import {
  computeAllCaps,
  computeGibberish,
  computeLinks,
  computeProfanity,
  computeTooShort,
  isMeaninglessText,
} from '../src/services/spam/contentFeatures';
import { computeDHash, hammingDistance } from '../src/services/spam/duplicateAndImage';
import {
  assertIssueImagesValid,
  detectHumansOrFacesWithGemini,
} from '../src/services/spam/imageModeration';
import {
  buildNaiveBayesStateFromDocs,
  getNaiveBayesTokens,
  scoreNaiveBayes,
} from '../src/services/spam/naiveBayes';
import { computeAutoReleaseAt } from '../src/services/spam/spamReview.service';
import {
  computeSpamScore,
  decideSpamStatus,
  evaluateIssueSpam,
  SpamFeatures,
} from '../src/services/spam/spamScorer';
import {
  computeTextHash,
  normalizeText,
  tokenizeText,
} from '../src/services/spam/textNormalizer';

describe('Spam Detection Pipeline (spam.md)', () => {
  describe('Stage 2 – Content Features', () => {
    it('detects repeated characters, keyboard mash, URLs/phones, ALL CAPS, and leet-speak profanity', () => {
      const repNorm = normalizeText('aaaaaa broken fan');
      expect(computeGibberish(tokenizeText(repNorm), repNorm)).toBe(1);

      const mashNorm = normalizeText('asdfgh jkl broken');
      expect(computeGibberish(tokenizeText(mashNorm), mashNorm)).toBe(1);

      expect(computeLinks('Check https://spam.example.com or call +91 9876543210')).toBe(1);
      expect(computeAllCaps('PROJECTOR IS COMPLETELY BROKEN IN ROOM')).toBe(1);
      expect(computeProfanity(normalizeText('This 5h1t projector is @sshole'))).toBe(1);
      expect(computeTooShort(normalizeText('short msg!'))).toBe(1);
    });

    it('does not penalize punctuation-only repetition ("!!!!!") as gibberish', () => {
      const norm = normalizeText('The projector in room CSB-101 is broken!!!!!');
      expect(computeGibberish(tokenizeText(norm), norm)).toBe(0);
    });

    it('does not score Tamil script against the English dictionary', () => {
      const norm = normalizeText('வகுப்பறை மின்விசிறி வேலை செய்யவில்லை');
      expect(computeGibberish(tokenizeText(norm), norm)).toBe(0);
      expect(isMeaninglessText('வகுப்பறை மின்விசிறி வேலை செய்யவில்லை')).toBe(false);
    });

    it('rejects meaningless gibberish words while allowing valid descriptions and room codes', () => {
      expect(isMeaninglessText('loiyk.bv,jhbv')).toBe(true);
      expect(isMeaninglessText('loiyk.bv,jhbv', { allowShortCode: true })).toBe(true);
      expect(isMeaninglessText('asdfgh jklzxcv')).toBe(true);
      expect(isMeaninglessText('Projector is not working in room 101')).toBe(false);
      expect(isMeaninglessText('AE-101', { allowShortCode: true })).toBe(false);
      expect(isMeaninglessText('Near podium HDMI port', { allowShortCode: true })).toBe(false);
    });
  });

  describe('Stage 3 – Text Hash & Perceptual Image Hash (dHash)', () => {
    it('matches normalized text hash across case and punctuation differences', () => {
      const h1 = computeTextHash('Projector is NOT working in CSB-101!');
      const h2 = computeTextHash('  projector is not working in csb101  ');
      expect(h1).toBe(h2);
    });

    it('catches resized and re-compressed copies via dHash (Hamming <= 5) while distinguishing different images', async () => {
      // Create a 64x64 horizontal gradient image
      const width = 64;
      const height = 64;
      const bufA = Buffer.alloc(width * height * 3);
      const bufB = Buffer.alloc(width * height * 3);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const idx = (y * width + x) * 3;
          const vA = Math.floor((x / width) * 255);
          bufA[idx] = vA;
          bufA[idx + 1] = vA;
          bufA[idx + 2] = vA;

          // Opposite gradient + checkerboard for a distinct image
          const vB = 255 - vA;
          bufB[idx] = vB;
          bufB[idx + 1] = (y % 8 < 4 ? vB : 0);
          bufB[idx + 2] = vB;
        }
      }

      const origJpeg = await sharp(bufA, { raw: { width, height, channels: 3 } })
        .jpeg({ quality: 95 })
        .toBuffer();
      const resizedJpeg = await sharp(origJpeg)
        .resize(32, 32)
        .jpeg({ quality: 45 })
        .toBuffer();
      const distinctPng = await sharp(bufB, { raw: { width, height, channels: 3 } })
        .png()
        .toBuffer();

      const hashOrig = await computeDHash(origJpeg);
      const hashResized = await computeDHash(resizedJpeg);
      const hashDistinct = await computeDHash(distinctPng);

      expect(hammingDistance(hashOrig, hashResized)).toBeLessThanOrEqual(5);
      expect(hammingDistance(hashOrig, hashDistinct)).toBeGreaterThan(5);
    });
  });

  describe('Stage 5 – Logistic Regression Combiner & Safeguards', () => {
    const baseClean: SpamFeatures = {
      userSpamRate: 1 / 12, // 10 prior clean reports -> ~0.083
      selfDuplicate: 0,
      gibberish: 0,
      imageReuse: 0,
      nb: 0,
      profanity: 0,
      links: 0,
      velocity: 0,
      tooShort: 0,
      allCaps: 0,
    };

    it('reproduces the four worked examples from spam.md §7.1', () => {
      // 1. Normal report, clean text -> ~0.06 CLEAN
      const ex1 = computeSpamScore(baseClean);
      expect(ex1.score).toBeCloseTo(0.06, 2);
      expect(
        decideSpamStatus({
          rawScore: ex1.score,
          features: baseClean,
          spamStrikes: 0,
          role: 'STUDENT',
          isSafetyHazard: false,
        }).decision
      ).toBe('CLEAN');

      // 2. Brand-new account (userSpamRate = 0.5) -> ~0.15 CLEAN
      const f2 = { ...baseClean, userSpamRate: 0.5 };
      const ex2 = computeSpamScore(f2);
      expect(ex2.score).toBeCloseTo(0.15, 2);
      expect(
        decideSpamStatus({
          rawScore: ex2.score,
          features: f2,
          spamStrikes: 0,
          role: 'STUDENT',
          isSafetyHazard: false,
        }).decision
      ).toBe('CLEAN');

      // 3. Gibberish + too short -> ~0.55 FLAGGED
      const f3 = { ...baseClean, gibberish: 1, tooShort: 1 };
      const ex3 = computeSpamScore(f3);
      expect(ex3.score).toBeCloseTo(0.55, 2);
      expect(
        decideSpamStatus({
          rawScore: ex3.score,
          features: f3,
          spamStrikes: 0,
          role: 'STUDENT',
          isSafetyHazard: false,
        }).decision
      ).toBe('FLAGGED');

      // 4. Gibberish + too short + selfDuplicate -> ~0.94 QUARANTINED
      const f4 = { ...f3, selfDuplicate: 1 };
      const ex4 = computeSpamScore(f4);
      expect(ex4.score).toBeCloseTo(0.94, 2);
      expect(
        decideSpamStatus({
          rawScore: ex4.score,
          features: f4,
          spamStrikes: 0,
          role: 'STUDENT',
          isSafetyHazard: false,
        }).decision
      ).toBe('QUARANTINED');
    });

    it('enforces text-only cap (0.74), safety-hazard cap, Faculty/Staff cap, and Admin bypass', () => {
      const highTextOnly: SpamFeatures = {
        ...baseClean,
        gibberish: 1,
        profanity: 1,
        links: 1,
        tooShort: 1,
        allCaps: 1,
      };
      const { score } = computeSpamScore(highTextOnly);
      expect(score).toBeGreaterThan(0.75);

      const textOnlyDecision = decideSpamStatus({
        rawScore: score,
        features: highTextOnly,
        spamStrikes: 0,
        role: 'STUDENT',
        isSafetyHazard: false,
      });
      expect(textOnlyDecision.finalScore).toBeLessThanOrEqual(0.74);
      expect(textOnlyDecision.decision).toBe('FLAGGED');

      // With behavioral evidence (selfDuplicate = 1), safety hazard and Faculty/Staff cap at FLAGGED
      const withBehavior = { ...highTextOnly, selfDuplicate: 1 };
      expect(
        decideSpamStatus({
          rawScore: 0.95,
          features: withBehavior,
          spamStrikes: 0,
          role: 'STUDENT',
          isSafetyHazard: true,
        }).decision
      ).toBe('FLAGGED');

      expect(
        decideSpamStatus({
          rawScore: 0.95,
          features: withBehavior,
          spamStrikes: 0,
          role: 'FACULTY',
          isSafetyHazard: false,
        }).decision
      ).toBe('FLAGGED');

      expect(
        decideSpamStatus({
          rawScore: 0.95,
          features: withBehavior,
          spamStrikes: 0,
          role: 'ADMIN',
          isSafetyHazard: false,
        }).decision
      ).toBe('CLEAN');
    });
  });

  describe('Naive Bayes & Auto-Release & State Machine', () => {
    it('stays disabled below label minimums and scores signed [-1, 1] once ready', () => {
      const notReady = buildNaiveBayesStateFromDocs(['spam test'], ['valid projector report']);
      expect(notReady.state.ready).toBe(false);
      expect(scoreNaiveBayes(getNaiveBayesTokens('spam test'), notReady.state)).toBe(0);

      const spamDocs = Array.from({ length: 50 }, () => 'buy crypto free money click link');
      const validDocs = Array.from(
        { length: 200 },
        () => 'projector flickering classroom switchboard broken'
      );
      const ready1 = buildNaiveBayesStateFromDocs(spamDocs, validDocs);
      const ready2 = buildNaiveBayesStateFromDocs(spamDocs, validDocs);

      expect(ready1.state.ready).toBe(true);
      expect(ready1.rows).toEqual(ready2.rows); // idempotent

      const validScore = scoreNaiveBayes(
        getNaiveBayesTokens('projector flickering in classroom'),
        ready1.state
      );
      const spamScoreVal = scoreNaiveBayes(
        getNaiveBayesTokens('buy crypto free money'),
        ready1.state
      );
      expect(validScore).toBeLessThan(0);
      expect(spamScoreVal).toBeGreaterThan(0);
    });

    it('computes auto-release timing as min(24h, 25% of SLA)', () => {
      const t0 = new Date('2026-12-18T00:00:00.000Z');
      expect((computeAutoReleaseAt(t0, 'CRITICAL').getTime() - t0.getTime()) / 3600_000).toBe(1);
      expect((computeAutoReleaseAt(t0, 'HIGH').getTime() - t0.getTime()) / 3600_000).toBe(6);
      expect((computeAutoReleaseAt(t0, 'MEDIUM').getTime() - t0.getTime()) / 3600_000).toBe(18);
      expect((computeAutoReleaseAt(t0, 'LOW').getTime() - t0.getTime()) / 3600_000).toBe(24);
    });

    it('allows ADMIN transition REJECTED -> PENDING for upheld appeals', () => {
      expect(canTransitionIssue(IssueStatus.REJECTED, IssueStatus.PENDING, 'ADMIN')).toBe(true);
      expect(canTransitionIssue(IssueStatus.REJECTED, IssueStatus.PENDING, 'ASSIGNED_STAFF')).toBe(
        false
      );
    });
  });

  describe('Registration Spam Guards', () => {
    const app = createApp();

    it('validates signed form fill-time tokens (>= 3s)', () => {
      const now = Date.now();
      const tooFastToken = signRegisterFormToken(now - 1000);
      const validToken = signRegisterFormToken(now - 4000);

      expect(verifyRegisterFormToken(tooFastToken, now)).toBe(false);
      expect(verifyRegisterFormToken(validToken, now)).toBe(true);
      expect(verifyRegisterFormToken('tampered.token', now)).toBe(false);
    });

    it('rejects honeypot, fast fill-time, and disposable emails with 400', async () => {
      const validOldToken = signRegisterFormToken(Date.now() - 5000);

      const honeypotRes = await request(app).post('/api/auth/register').send({
        fullName: 'Bot User',
        email: 'bot@campus360.edu',
        password: 'Password@123',
        website: 'http://spam.com',
        formToken: validOldToken,
      });
      expect(honeypotRes.status).toBe(400);

      const fastToken = signRegisterFormToken(Date.now() - 500);
      const fastRes = await request(app).post('/api/auth/register').send({
        fullName: 'Fast User',
        email: 'fast@campus360.edu',
        password: 'Password@123',
        formToken: fastToken,
      });
      expect(fastRes.status).toBe(400);

      const dispRes = await request(app).post('/api/auth/register').send({
        fullName: 'Temp Email',
        email: 'someone@mailinator.com',
        password: 'Password@123',
        formToken: validOldToken,
      });
      expect(dispRes.status).toBe(400);
      expect(dispRes.body.code).toBe('DISPOSABLE_EMAIL_NOT_ALLOWED');
    });
  });

  describe('Stage 1 – Photo Required & Human/Face Moderation', () => {
    const sampleImage = {
      mimeType: 'image/jpeg',
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    };

    it('rejects issue evaluation when no photo is uploaded (422 IMAGE_REQUIRED)', async () => {
      await expect(
        evaluateIssueSpam({
          userId: '00000000-0000-0000-0000-000000000001',
          description: 'Projector is not working in room CSB-101',
          isSafetyHazard: false,
          imageBuffers: [],
        })
      ).rejects.toMatchObject({
        statusCode: 422,
        code: 'IMAGE_REQUIRED',
      });
    });

    it('rejects photos containing humans or faces (422 IMAGE_CONTAINS_PERSON)', async () => {
      await expect(
        assertIssueImagesValid([sampleImage], {
          detector: async () => ({
            containsHumanOrFace: true,
            reason: 'A person face is visible in the frame.',
            checkedBy: 'gemini',
          }),
        })
      ).rejects.toMatchObject({
        statusCode: 422,
        code: 'IMAGE_CONTAINS_PERSON',
      });
    });

    it('accepts photos with no humans or faces and fails open when vision is unconfigured', async () => {
      await expect(
        assertIssueImagesValid([sampleImage], {
          detector: async () => ({
            containsHumanOrFace: false,
            checkedBy: 'gemini',
          }),
        })
      ).resolves.toBeUndefined();

      if (!process.env.GEMINI_API_KEY) {
        const res = await detectHumansOrFacesWithGemini([sampleImage]);
        expect(res).toEqual({ containsHumanOrFace: false, checkedBy: 'skipped' });
      }
    });

    it('POST /api/issues/check-photo returns 400 when no image is provided and 200 with an image', async () => {
      const app = createApp();
      const emptyRes = await request(app).post('/api/issues/check-photo');
      expect(emptyRes.status).toBe(400);
      expect(emptyRes.body.code).toBe('IMAGE_REQUIRED');

      const okRes = await request(app)
        .post('/api/issues/check-photo')
        .attach('images', sampleImage.buffer, { filename: 'test.jpg', contentType: 'image/jpeg' });
      expect(okRes.status).toBe(200);
      expect(typeof okRes.body.containsHumanOrFace).toBe('boolean');
    });
  });
});
