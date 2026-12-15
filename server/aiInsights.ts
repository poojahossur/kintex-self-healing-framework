import { GoogleGenAI, Type } from '@google/genai';

export interface IncidentEvidenceLog {
  incidentId: string;
  timestamp: string;
  method: string;
  endpoint: string;
  statusCode: number;
  recoveryStatus: string;
  strategyUsed: string;
  attempts: number;
  durationMs: number;
  kintexConnected: boolean;
  probableCause: string;
}

export interface ActivityEvidenceLog {
  timestamp: string;
  incidentId: string;
  stage: string;
  strategy: string;
  attempt: number;
  endpoint: string;
  message: string;
}

export interface FrequentErrorSummaryInput {
  rank: number;
  errorType: string;
  primaryFeature: string;
  affectedFeatures: string[];
  endpoints: string[];
  statusCodes: number[];
  count: number;
  recovered: number;
  unresolved: number;
  failed: number;
  manuallyRestored: number;
  sampleCauses: string[];
  recentIncidents: IncidentEvidenceLog[];
  recentLogs: ActivityEvidenceLog[];
}

export interface AiErrorSuggestion {
  rank: number;
  errorType: string;
  affectedFeature: string;
  occurrences: number;
  severity: 'high' | 'medium' | 'low';
  likelyRootCause: string;
  whyItKeepsHappening: string;
  stepByStepFixes: string[];
  preventiveMeasures: string[];
  evidenceNotes: string;
}

export interface AiAnalysisResponse {
  summary: string;
  suggestions: AiErrorSuggestion[];
}

const DEFAULT_GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.5-flash',
  'gemini-4-hydrogen',
];

function isRetryableModelError(err: unknown): boolean {
  const e = err as { status?: number; statusCode?: number; message?: string };
  const code = e?.statusCode ?? e?.status;
  if (code === 404 || code === 429 || code === 500 || code === 502 || code === 503 || code === 504) {
    return true;
  }
  const msg = String(e?.message ?? '');
  return /503|429|404|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|quota/i.test(msg);
}

function formatGeminiErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; code?: number } };
    if (parsed?.error?.message) {
      return parsed.error.message;
    }
  } catch {
    // Not JSON; return raw message
  }
  return raw || 'Unable to generate AI error suggestions right now.';
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function generateAppErrorSuggestions(params: {
  appId: string;
  appName: string;
  connected: boolean;
  policy: {
    maxRetries: number;
    baseDelayMs: number;
    requestTimeoutMs: number;
    autoRecovery: boolean;
    cacheFallback: boolean;
    imageFallback: boolean;
    circuitBreakerThreshold: number;
  };
  totalIncidents: number;
  recoverySuccessRate: number;
  topErrors: FrequentErrorSummaryInput[];
}): Promise<AiAnalysisResponse> {
  const ai = createGeminiClient();
  if (!ai) {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Please verify your API key in Settings > Secrets.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  const promptPayload = {
    application: {
      appId: params.appId,
      name: params.appName,
      kintexSdkConnected: params.connected,
      currentRecoveryPolicy: params.policy,
      totalIncidents: params.totalIncidents,
      recoverySuccessRatePercent: params.recoverySuccessRate,
    },
    top3MostFrequentErrors: params.topErrors,
  };

  const preferredModel = process.env.GEMINI_MODEL?.trim();
  const modelsToTry = preferredModel
    ? [preferredModel, ...DEFAULT_GEMINI_MODELS.filter((m) => m !== preferredModel)]
    : DEFAULT_GEMINI_MODELS;

  const requestConfig = {
    contents: [
      `Analyze ONLY the top ${params.topErrors.length} most frequently occurring errors for "${params.appName}" (${params.appId}) using the actual incident records and monitoring activity logs below.`,
      'Return one structured analysis object for EACH error in top3MostFrequentErrors (ranked 1..N, preserving exact errorType, affectedFeature, and occurrences).',
      'Requirements:',
      '1. Reference real evidence from the incidents and logs (exact endpoints, HTTP status codes, attempt counts, durations, SDK connected/disconnected state, and failure messages) — NEVER give generic boilerplate advice.',
      '2. Explain the likely root cause of each recurring issue.',
      '3. Clearly explain why the issue keeps happening based on the observed pattern and recovery outcomes.',
      '4. Provide practical, step-by-step instructions to fix the issue permanently in this application.',
      '5. Provide concrete preventive measures (code, server, media/CDN, database, or KinTex SDK policy tuning) to stop the same error from occurring again.',
      '',
      JSON.stringify(promptPayload, null, 2),
    ].join('\n'),
    config: {
      systemInstruction:
        'You are a senior site reliability and full-stack engineer diagnosing a single storefront application from real incident ledgers and SDK activity logs. Every root cause, recurrence explanation, step-by-step fix, and preventive measure must cite concrete evidence from the provided telemetry.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: {
            type: Type.STRING,
            description:
              'A concise 2-sentence evidence-based diagnostic summary citing the application name, top recurring error(s), exact counts, and current recovery posture.',
          },
          suggestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                rank: { type: Type.INTEGER },
                errorType: { type: Type.STRING },
                affectedFeature: { type: Type.STRING },
                occurrences: { type: Type.INTEGER },
                severity: {
                  type: Type.STRING,
                  description: 'One of: high, medium, low',
                },
                likelyRootCause: {
                  type: Type.STRING,
                  description:
                    'Specific root cause grounded in the observed endpoints, status codes, and log messages.',
                },
                whyItKeepsHappening: {
                  type: Type.STRING,
                  description:
                    'Clear explanation of why this error keeps recurring (e.g., transient upstream instability, disconnected SDK leaving errors unretried, missing idempotency/caching, or persistent cluster fault).',
                },
                stepByStepFixes: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description:
                    '3-4 ordered, practical step-by-step engineering actions to permanently resolve this error on the affected endpoints.',
                },
                preventiveMeasures: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description:
                    '2-3 concrete preventive safeguards (monitoring, circuit-breaker/retry thresholds, caching, validation, or CDN fallbacks) to prevent recurrence.',
                },
                evidenceNotes: {
                  type: Type.STRING,
                  description:
                    'Brief citation of the exact incident metrics, endpoints, status codes, and activity log stages observed.',
                },
              },
              required: [
                'rank',
                'errorType',
                'affectedFeature',
                'occurrences',
                'severity',
                'likelyRootCause',
                'whyItKeepsHappening',
                'stepByStepFixes',
                'preventiveMeasures',
                'evidenceNotes',
              ],
            },
          },
        },
        required: ['summary', 'suggestions'],
      },
    },
  };

  let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
  let lastError: unknown = null;

  for (const model of modelsToTry) {
    try {
      response = await ai.models.generateContent({
        model,
        ...requestConfig,
      });
      break;
    } catch (err) {
      lastError = err;
      if (!isRetryableModelError(err)) {
        break;
      }
    }
  }

  if (!response) {
    const e = lastError as { status?: number; statusCode?: number } | null;
    const err = new Error(formatGeminiErrorMessage(lastError)) as Error & { statusCode?: number };
    err.statusCode = e?.statusCode ?? e?.status ?? 503;
    throw err;
  }

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    const err = new Error('Gemini returned an empty diagnostic response.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 502;
    throw err;
  }

  const parsed = JSON.parse(rawText) as AiAnalysisResponse;
  return {
    summary: String(parsed.summary || ''),
    suggestions: Array.isArray(parsed.suggestions)
      ? parsed.suggestions.slice(0, 3).map((s, idx) => ({
          rank: Number(s.rank || idx + 1),
          errorType: String(s.errorType || 'unknown'),
          affectedFeature: String(s.affectedFeature || 'Store API'),
          occurrences: Number(s.occurrences || 0),
          severity:
            s.severity === 'high' || s.severity === 'medium' || s.severity === 'low'
              ? s.severity
              : 'medium',
          likelyRootCause: String(s.likelyRootCause || ''),
          whyItKeepsHappening: String(s.whyItKeepsHappening || ''),
          stepByStepFixes: Array.isArray(s.stepByStepFixes) ? s.stepByStepFixes.map(String) : [],
          preventiveMeasures: Array.isArray(s.preventiveMeasures)
            ? s.preventiveMeasures.map(String)
            : [],
          evidenceNotes: String(s.evidenceNotes || ''),
        }))
      : [],
  };
}
