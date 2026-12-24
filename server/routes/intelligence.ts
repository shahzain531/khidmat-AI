import { Router, type Request, type Response } from 'express';
import {
  DispatchRequestSchema,
  DuplicateScreenSchema,
  ExpiryAlertsSchema,
  ForecastRequestSchema,
  MatchRequestSchema,
  UnmetNeedsSchema,
} from '../schemas.js';
import {
  detectUnmetNeeds,
  evaluateInventoryAlerts,
  rankResourceMatches,
  rankVolunteerDispatch,
  screenDuplicateRequest,
} from '../services/matchingEngine.js';
import { generateDemandForecast } from '../services/forecastService.js';

export const intelligenceRouter = Router();

intelligenceRouter.get('/capabilities', (_req: Request, res: Response) => {
  res.json({
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    mlServiceConfigured: Boolean(process.env.ML_SERVICE_URL?.trim()),
    humanReviewEnforced: true,
    engines: {
      urduAssistant: Boolean(process.env.GEMINI_API_KEY?.trim()),
      resourceMatching: true,
      volunteerDispatch: true,
      duplicateScreening: true,
      unmetNeedsDetection: true,
      expiryAndWaitingListAlerts: true,
      demandForecastingMode: process.env.ML_SERVICE_URL?.trim()
        ? 'sklearn_ml_service_with_baseline_fallback'
        : 'baseline_moving_average',
      gisHeatmapMode: 'schematic_district_coordinates',
    },
  });
});

intelligenceRouter.post('/match', (req: Request, res: Response) => {
  const parsed = MatchRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid resource matching payload.' });
    return;
  }
  const matches = rankResourceMatches(parsed.data);
  res.json({ matches, requiresHumanApproval: true });
});

intelligenceRouter.post('/dispatch', (req: Request, res: Response) => {
  const parsed = DispatchRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid volunteer dispatch payload.' });
    return;
  }
  const candidates = rankVolunteerDispatch(parsed.data);
  res.json({ candidates });
});

intelligenceRouter.post('/screen-duplicate', (req: Request, res: Response) => {
  const parsed = DuplicateScreenSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid duplicate screening payload.' });
    return;
  }
  const screening = screenDuplicateRequest(parsed.data);
  res.json(screening);
});

intelligenceRouter.post('/unmet-needs', (req: Request, res: Response) => {
  const parsed = UnmetNeedsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid unmet-needs payload.' });
    return;
  }
  const insights = detectUnmetNeeds(parsed.data);
  res.json({ insights });
});

intelligenceRouter.post('/expiry-alerts', (req: Request, res: Response) => {
  const parsed = ExpiryAlertsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid expiry alerts payload.' });
    return;
  }
  const result = evaluateInventoryAlerts(parsed.data);
  res.json(result);
});

intelligenceRouter.post('/forecast', async (req: Request, res: Response) => {
  const parsed = ForecastRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid demand forecast payload.' });
    return;
  }
  const forecast = await generateDemandForecast(parsed.data);
  res.json(forecast);
});
