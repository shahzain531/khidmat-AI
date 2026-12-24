import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { intelligenceRouter } from './server/routes/intelligence.js';
import { KARACHI_DISTRICTS } from './server/schemas.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '128kb' }));

// Lightweight in-memory sliding-window rate limiter for /api/* routes (no extra dependency)
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 120;
const rateBuckets = new Map<string, { count: number; windowStart: number }>();

function apiRateLimiter(req: Request, res: Response, next: NextFunction) {
  if (req.path === '/health') {
    next();
    return;
  }
  const now = Date.now();
  const key = req.ip || 'unknown';
  let bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.windowStart >= RATE_LIMIT_WINDOW_MS) {
    bucket = { count: 1, windowStart: now };
    rateBuckets.set(key, bucket);
  } else {
    bucket.count += 1;
  }

  // Opportunistic cleanup to keep map bounded
  if (rateBuckets.size > 1000) {
    for (const [k, v] of rateBuckets) {
      if (now - v.windowStart >= RATE_LIMIT_WINDOW_MS) {
        rateBuckets.delete(k);
      }
    }
  }

  if (bucket.count > RATE_LIMIT_MAX_REQUESTS) {
    res.status(429).json({
      error: 'Too many requests. Please wait a minute and try again.',
    });
    return;
  }
  next();
}

app.use('/api', apiRateLimiter);
app.use('/api/intelligence', intelligenceRouter);

// Shared server-side Gemini client (API key remains strictly server-side)
const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
};

const AssistantRequestSchema = z.object({
  message: z.string().trim().min(1).max(1200),
  language: z.enum(['auto', 'en', 'ur', 'roman_ur']).default('auto'),
  role: z.enum(['beneficiary', 'volunteer', 'organization', 'admin']).default('beneficiary'),
  includeDraft: z.boolean().default(false),
  knownOrgs: z
    .array(
      z.object({
        name: z.string().max(120),
        district: z.string().max(40),
        verified: z.boolean(),
      }),
    )
    .max(20)
    .optional(),
  history: z
    .array(
      z.object({
        sender: z.enum(['user', 'assistant']),
        text: z.string().max(1500),
      }),
    )
    .max(10)
    .optional(),
});

const TriageRequestSchema = z.object({
  category: z.enum(['food', 'medicine', 'education', 'shelter', 'financial', 'emergency']),
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().min(10).max(1200),
  district: z.enum(KARACHI_DISTRICTS),
  householdSize: z.number().int().min(1).max(20),
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'khidmat-ai' });
});

app.post('/api/assistant', async (req: Request, res: Response) => {
  const parsed = AssistantRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Please enter a valid message (under 1,200 characters).',
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'The AI Welfare Assistant is not configured yet. Please check your GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const { message, language, role, history, includeDraft, knownOrgs } = parsed.data;

  const languageRule =
    language === 'ur'
      ? 'Respond clearly in polite, natural Urdu script (اردو).'
      : language === 'roman_ur'
        ? 'Respond clearly in respectful, easy-to-read Roman Urdu.'
        : language === 'en'
          ? 'Respond clearly in warm, plain English.'
          : 'Detect the language of the user message (English, Urdu script, or Roman Urdu) and reply in the same language.';

  const orgContext =
    knownOrgs && knownOrgs.length > 0
      ? `Only registered organizations from our live database (do NOT invent any others): ${knownOrgs
          .map((o) => `${o.name} (${o.district}, ${o.verified ? 'Verified' : 'Pending review'})`)
          .join('; ')}.`
      : 'No live organization list was supplied in this turn. Do NOT invent organization names, helplines, or stock availability.';

  const systemInstruction = [
    'You are the Khidmat AI Welfare Assistant for Karachi, Pakistan.',
    `You are assisting a user with role: ${role}.`,
    languageRule,
    'Your purpose is to help Karachi residents and welfare teams navigate Food, Medical, Education, Shelter, Financial Assistance, and Emergency support.',
    orgContext,
    'STRICT POLICY: You must NEVER reject, deny, or disqualify any assistance request. Always state that sensitive eligibility and final approval decisions are reviewed by verified human caseworkers.',
    'PRIVACY: Never ask users for CNIC numbers, bank details, passwords, or private home addresses in chat.',
    'Keep answers practical, concise (2–4 short paragraphs or bullet points), and locally relevant to Karachi districts (Korangi, Lyari, Orangi, Malir, Gulshan, Saddar, Central, Keamari).',
  ].join('\n');

  const priorContext =
    history && history.length > 0
      ? history
          .slice(-6)
          .map((turn) => `${turn.sender === 'user' ? 'User' : 'Assistant'}: ${turn.text}`)
          .join('\n')
      : '';

  const fullInput = priorContext
    ? `Recent conversation:\n${priorContext}\n\nLatest user message:\n${message}`
    : message;

  try {
    if (includeDraft) {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `${fullInput}\n\nAlso extract a structured assistance request draft if the user is describing a need. If key details (category, district, householdSize, title, description) are missing, list them in missingFields and ask politely for them in reply.`,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string' },
              hasRequestDraft: { type: 'boolean' },
              requestDraft: {
                type: 'object',
                properties: {
                  category: {
                    type: 'string',
                    enum: ['food', 'medicine', 'education', 'shelter', 'financial', 'emergency'],
                  },
                  title: { type: 'string' },
                  description: { type: 'string' },
                  district: {
                    type: 'string',
                    enum: [...KARACHI_DISTRICTS],
                  },
                  area: { type: 'string' },
                  householdSize: { type: 'integer' },
                  urgency: {
                    type: 'string',
                    enum: ['low', 'medium', 'high', 'critical'],
                  },
                  missingFields: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                  readyToSubmit: { type: 'boolean' },
                },
                required: [
                  'category',
                  'title',
                  'description',
                  'district',
                  'householdSize',
                  'urgency',
                  'missingFields',
                  'readyToSubmit',
                ],
              },
            },
            required: ['reply', 'hasRequestDraft'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'The assistant returned an empty response.' });
        return;
      }

      const parsedJson = JSON.parse(raw) as {
        reply: string;
        hasRequestDraft: boolean;
        requestDraft?: {
          category: string;
          title: string;
          description: string;
          district: string;
          area?: string;
          householdSize: number;
          urgency: string;
          missingFields: string[];
          readyToSubmit: boolean;
        };
      };

      res.json({
        reply: parsedJson.reply,
        requestDraft: parsedJson.hasRequestDraft ? parsedJson.requestDraft : undefined,
      });
      return;
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: fullInput,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const reply = interaction.output_text?.trim();
    if (!reply) {
      res.status(502).json({
        error: 'The assistant returned an empty response. Please try again.',
      });
      return;
    }

    res.json({ reply });
  } catch (err) {
    console.error('Assistant error:', err instanceof Error ? err.message : 'Unknown error');
    res.status(502).json({
      error:
        'Unable to reach the AI Welfare Assistant right now. Please try again in a moment.',
    });
  }
});

app.post('/api/triage', async (req: Request, res: Response) => {
  const parsed = TriageRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid assistance request payload.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'AI triage service is unavailable until GEMINI_API_KEY is configured.',
    });
    return;
  }

  const { category, title, description, district, householdSize } = parsed.data;

  const prompt = [
    'Prepare a brief, compassionate human-review intake note for a Karachi community welfare request.',
    'Do NOT reject or judge the applicant. Always set requiresHumanVerification to true.',
    `Category: ${category}`,
    `District: ${district}`,
    `Household Size: ${householdSize}`,
    `Title: ${title}`,
    `Description: ${description}`,
  ].join('\n');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'You are an assistive intake coordinator for Khidmat AI in Karachi. Produce structured guidance to help human caseworkers route requests faster. Never deny or disqualify any request.',
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            suggestedUrgency: {
              type: 'string',
              enum: ['low', 'medium', 'high', 'critical'],
            },
            summaryNote: {
              type: 'string',
              description: 'Concise 1-2 sentence intake note for the human caseworker.',
            },
            recommendedResourceType: {
              type: 'string',
              description: 'Recommended kit or service type (e.g., Monthly Family Ration).',
            },
            requiresHumanVerification: {
              type: 'boolean',
            },
          },
          required: [
            'suggestedUrgency',
            'summaryNote',
            'recommendedResourceType',
            'requiresHumanVerification',
          ],
        },
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      res.status(502).json({ error: 'Empty triage response.' });
      return;
    }

    const result = JSON.parse(raw) as {
      suggestedUrgency: string;
      summaryNote: string;
      recommendedResourceType: string;
      requiresHumanVerification: boolean;
    };

    // Enforce human-in-the-loop guarantee server-side
    result.requiresHumanVerification = true;
    res.json(result);
  } catch (err) {
    console.error('Triage error:', err instanceof Error ? err.message : 'Unknown error');
    res.status(502).json({ error: 'Unable to generate intake note right now.' });
  }
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use('/src/assets', express.static(path.resolve(distDir, 'src/assets')));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Khidmat AI server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
