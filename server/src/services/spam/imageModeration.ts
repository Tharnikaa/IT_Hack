import { env } from '../../config/env';
import { SPAM } from '../../config/spam';
import { UnprocessableError } from '../../utils/errors';

export interface HumanFaceDetectionResult {
  containsHumanOrFace: boolean;
  reason?: string;
  checkedBy: 'gemini' | 'skipped';
}

export type HumanFaceDetector = (
  images: Array<{ mimeType: string; buffer: Buffer }>
) => Promise<HumanFaceDetectionResult>;

/**
 * Uses Gemini Vision API (when GEMINI_API_KEY is configured) to check whether
 * any uploaded maintenance photo contains a human, person, selfie, or face.
 * Fails open when GEMINI_API_KEY is not set or the vision request fails.
 */
export async function detectHumansOrFacesWithGemini(
  images: Array<{ mimeType: string; buffer: Buffer }>
): Promise<HumanFaceDetectionResult> {
  if (images.length === 0 || !env.geminiApiKey) {
    return { containsHumanOrFace: false, checkedBy: 'skipped' };
  }

  try {
    const prompt = [
      'You are an image moderation filter for a campus facility maintenance reporting system.',
      'Inspect all attached images and determine whether ANY image shows a human, person, selfie, portrait, or visible human face (including partial faces or people in frame).',
      'Respond ONLY with valid JSON:',
      '{"containsHumanOrFace": <true|false>, "reason": "<concise 1-sentence explanation>"}',
    ].join('\n');

    const parts: Array<Record<string, unknown>> = [{ text: prompt }];
    for (const img of images) {
      parts.push({
        inline_data: {
          mime_type: img.mimeType,
          data: img.buffer.toString('base64'),
        },
      });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      env.geminiModel
    )}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { temperature: 0.0, responseMimeType: 'application/json' },
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      return { containsHumanOrFace: false, checkedBy: 'skipped' };
    }

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const parsed = JSON.parse(rawText) as {
      containsHumanOrFace?: boolean;
      reason?: string;
    };

    return {
      containsHumanOrFace: Boolean(parsed.containsHumanOrFace),
      reason: typeof parsed.reason === 'string' ? parsed.reason.trim() : undefined,
      checkedBy: 'gemini',
    };
  } catch {
    return { containsHumanOrFace: false, checkedBy: 'skipped' };
  }
}

/**
 * Stage 1 Image Hard Rules:
 * 1. At least one photo is required -> 422 IMAGE_REQUIRED
 * 2. Photos must not contain humans or faces -> 422 IMAGE_CONTAINS_PERSON
 */
export async function assertIssueImagesValid(
  images?: Array<{ mimeType: string; buffer: Buffer }>,
  options?: {
    requirePhoto?: boolean;
    detector?: HumanFaceDetector;
  }
): Promise<void> {
  const requirePhoto = options?.requirePhoto ?? SPAM.image.requirePhoto;
  if (requirePhoto && (!images || images.length === 0)) {
    throw new UnprocessableError(
      'Please upload at least one photo of the issue.',
      'IMAGE_REQUIRED'
    );
  }

  if (SPAM.image.blockHumansAndFaces && images && images.length > 0) {
    const detector = options?.detector ?? detectHumansOrFacesWithGemini;
    const result = await detector(images);
    if (result.containsHumanOrFace) {
      throw new UnprocessableError(
        'Photos containing humans or faces are not allowed. Please upload a photo showing only the maintenance issue.',
        'IMAGE_CONTAINS_PERSON',
        result.reason ? { reason: result.reason } : undefined
      );
    }
  }
}
