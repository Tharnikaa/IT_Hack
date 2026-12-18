import { IssueCategory, IssuePriority } from '@prisma/client';
import { AI_CLASSIFIER_CATEGORIES, CATEGORY_DEFAULT_PRIORITY } from '../config/algorithms';
import { env } from '../config/env';

export interface ClassificationResult {
  predictedCategory: IssueCategory;
  confidence: number;
  aiSummary: string;
  suggestedPriority: IssuePriority;
  usedFallback: boolean;
}

const KEYWORD_MAP: Array<{ category: IssueCategory; keywords: RegExp; summary: string }> = [
  {
    category: 'PROJECTOR_SMART_BOARD',
    keywords: /\b(projector|smart\s*board|hdmi|screen|display|bulb|flicker|remote|vga)\b/i,
    summary: 'Display or projection equipment malfunction detected from description.',
  },
  {
    category: 'ELECTRICAL',
    keywords: /\b(electric|power|socket|switch|wire|spark|light|bulb|tube|fan|breaker|short\s*circuit|outlet)\b/i,
    summary: 'Electrical power, lighting, or wiring issue detected from description.',
  },
  {
    category: 'FURNITURE_SHORTAGE',
    keywords: /\b(shortage|missing|not\s*enough|need\s*more|extra\s*chair|extra\s*desk|fewer\s*seats|insufficient\s*bench)\b/i,
    summary: 'Insufficient seating or classroom furniture shortage detected.',
  },
  {
    category: 'FURNITURE_DEFECT',
    keywords: /\b(broken|damaged|chair|desk|table|bench|podium|hinge|leg|wobbl|crack)\b/i,
    summary: 'Damaged or defective furniture item detected from description.',
  },
  {
    category: 'AIR_CONDITIONING',
    keywords: /\b(ac|a\/c|air\s*condition|cooling|hvac|thermostat|vent|compressor)\b/i,
    summary: 'Air conditioning or HVAC cooling issue detected from description.',
  },
  {
    category: 'PLUMBING',
    keywords: /\b(water|leak|pipe|tap|flush|sink|drain|plumb|washroom|toilet)\b/i,
    summary: 'Plumbing or water supply/drainage issue detected from description.',
  },
  {
    category: 'INTERNET_NETWORK',
    keywords: /\b(wifi|wi-fi|network|internet|lan|router|ethernet|connectivity)\b/i,
    summary: 'Network or internet connectivity issue detected from description.',
  },
  {
    category: 'CLEANING',
    keywords: /\b(clean|dirty|trash|garbage|spill|dust|stain|odor|smell|sweeping|mop)\b/i,
    summary: 'Cleanliness or housekeeping attention required.',
  },
];

function heuristicFallback(description: string, isSafetyHazard = false): ClassificationResult {
  let predictedCategory: IssueCategory = 'OTHER';
  let aiSummary = 'General campus maintenance issue requiring inspection.';
  let confidence = 0.55;

  for (const rule of KEYWORD_MAP) {
    if (rule.keywords.test(description)) {
      predictedCategory = rule.category;
      aiSummary = rule.summary;
      confidence = 0.72;
      break;
    }
  }

  const suggestedPriority: IssuePriority = isSafetyHazard
    ? 'CRITICAL'
    : CATEGORY_DEFAULT_PRIORITY[predictedCategory];

  return {
    predictedCategory,
    confidence,
    aiSummary,
    suggestedPriority,
    usedFallback: true,
  };
}

/**
 * Classifies a maintenance issue using Gemini Vision API when GEMINI_API_KEY is configured,
 * with a clean keyword/manual fallback on missing key, timeout, or provider error.
 */
export async function classifyMaintenanceIssue(params: {
  description: string;
  locationType?: string;
  facilityName?: string;
  isSafetyHazard?: boolean;
  images?: Array<{ mimeType: string; buffer: Buffer }>;
}): Promise<ClassificationResult> {
  if (!env.geminiApiKey) {
    return heuristicFallback(params.description, params.isSafetyHazard);
  }

  try {
    const prompt = [
      'You are a campus maintenance triage classifier.',
      'Analyze the report context and any attached images, and respond ONLY with valid JSON:',
      '{"category": "<ONE_OF: PROJECTOR_SMART_BOARD | ELECTRICAL | AIR_CONDITIONING | PLUMBING | INTERNET_NETWORK | FURNITURE_SHORTAGE | FURNITURE_DEFECT | CLEANING | OTHER>", "confidence": <0.0-1.0>, "summary": "<concise 1-sentence problem summary>"}',
      `Location type: ${params.locationType ?? 'UNKNOWN'}`,
      params.facilityName ? `Affected facility: ${params.facilityName}` : '',
      `Description: ${params.description}`,
    ]
      .filter(Boolean)
      .join('\n');

    const parts: Array<Record<string, unknown>> = [{ text: prompt }];
    for (const img of params.images ?? []) {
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
        generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      return heuristicFallback(params.description, params.isSafetyHazard);
    }

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const parsed = JSON.parse(rawText) as {
      category?: string;
      confidence?: number;
      summary?: string;
    };

    const category = AI_CLASSIFIER_CATEGORIES.includes(parsed.category as IssueCategory)
      ? (parsed.category as IssueCategory)
      : 'OTHER';

    const confidence =
      typeof parsed.confidence === 'number' && parsed.confidence >= 0 && parsed.confidence <= 1
        ? parsed.confidence
        : 0.8;

    const suggestedPriority: IssuePriority = params.isSafetyHazard
      ? 'CRITICAL'
      : CATEGORY_DEFAULT_PRIORITY[category];

    return {
      predictedCategory: category,
      confidence,
      aiSummary: parsed.summary?.trim() || 'Issue classified by AI vision triage.',
      suggestedPriority,
      usedFallback: false,
    };
  } catch {
    return heuristicFallback(params.description, params.isSafetyHazard);
  }
}
