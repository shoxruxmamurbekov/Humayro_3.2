import express from 'express';
import dotenv from 'dotenv';
import serverless from 'serverless-http';
import { getLiveNewsFeed, searchNews, getCacheStats, getTrendingHotspots } from '../../server/newsService.ts';
import { synthesizeNews, generateArticle } from '../../server/aiService.ts';
import { getAiProviderInfo, getAiProviderManagerSummary, saveAiProviderSettings, testAiProviderConnection } from '../../server/aiProviderManager.ts';
import { getRequiredAdminSecret, timingSafeAdminCheck } from '../../server/security.ts';
import { consumeQuota, getQuotaStatus, setQuotaBackend } from '../../server/quotaService.ts';
import { createBlobsQuotaBackend } from '../../server/quotaBlobsBackend.ts';
import { setCacheBackend } from '../../server/sharedCache.ts';
import { createBlobsKvBackend } from '../../server/blobsKvBackend.ts';
import { getRegionLive, getRegionVideos } from '../../server/regionService.ts';
import type { SupportedLanguage, SystemMetrics } from '../../src/types/index.ts';
import { mcpHandler } from '../../server/mcpServer.ts';
import { generalApiLimiter, aiApiLimiter, mcpApiLimiter } from '../../server/rateLimit.ts';
import { securityHeaders } from '../../server/securityHeaders.ts';

dotenv.config();

// On Netlify, quota counts are shared across all function instances via Netlify Blobs.
// Outside Netlify (or if Blobs cannot start), quota falls back to per-process memory.
if (process.env.NETLIFY) {
  try {
    setQuotaBackend(createBlobsQuotaBackend());
    setCacheBackend(createBlobsKvBackend());
  } catch (err) {
    console.warn('[quota] Netlify Blobs unavailable, using memory:', err);
  }
}

const app = express();
app.set('trust proxy', 1);
app.use(securityHeaders);
const ADMIN_SECRET = getRequiredAdminSecret();
let totalSearches = 0;
let aiRequests = 0;
let failedRequests = 0;

const ALL_SUPPORTED_LANGUAGES: SupportedLanguage[] = ['uz','kk','ky','tg','tk','az','tr','ar','fa','en','ru','ko'];

app.use(express.json());
app.use(generalApiLimiter);
app.use('/ai', aiApiLimiter);

const getLang = (raw: unknown): SupportedLanguage => {
  const value = typeof raw === 'string' ? raw : 'uz';
  return ALL_SUPPORTED_LANGUAGES.includes(value as SupportedLanguage) ? value as SupportedLanguage : 'uz';
};

app.get('/health', (_req, res) => res.json({ status: 'ok', product: 'Violet Sun 3.2', uptime: 0 }));

app.get('/user/quota', async (req, res) => {
  const quota = await getQuotaStatus(req);
  res.json({ success: true, quota });
});

// MCP server (public URL: /api/mcp). Each person connects their own AI for personal digests.
app.all('/mcp', mcpApiLimiter, mcpHandler);

app.get('/news/feed', async (req, res) => {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const lang = getLang(req.query.lang);
    const articles = await getLiveNewsFeed(lang, category);
    res.json({ success: true, articles, count: articles.length, lang, updatedAt: new Date().toISOString() });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to retrieve news feed', articles: [] });
  }
});

// Live per-region news + weather (must mirror server.ts; previously missing here, causing 404 on Netlify)
app.get('/region/:key/live', async (req, res) => {
  try {
    const data = await getRegionLive(req.params.key, getLang(req.query.lang));
    if (!data) return res.status(404).json({ success: false, error: 'Unknown region' });
    res.json({ success: true, lang: getLang(req.query.lang), ...data });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to retrieve live region data' });
  }
});

// Live YouTube videos for the selected region
app.get('/region/:key/videos', async (req, res) => {
  try {
    const data = await getRegionVideos(req.params.key, getLang(req.query.lang));
    if (!data) return res.status(404).json({ success: false, error: 'Unknown region' });
    res.json({ success: true, lang: getLang(req.query.lang), ...data });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to retrieve region videos' });
  }
});

app.get('/news/trending', async (req, res) => {
  try {
    const lang = getLang(req.query.lang);
    const hotspots = getTrendingHotspots(lang);
    const articles = await getLiveNewsFeed(lang);
    const topViral = [...articles]
      .sort((a, b) => ((b.trendScore || 70) + (b.isTrending ? 25 : 0)) - ((a.trendScore || 70) + (a.isTrending ? 25 : 0)))
      .slice(0, 8);
    res.json({ success: true, hotspots, topViral, totalActiveArticles: articles.length });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to load trending data' });
  }
});

app.get('/news/search', async (req, res) => {
  totalSearches++;
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const lang = getLang(req.query.lang);
    const articles = await searchNews(q, category, lang);
    res.json({ success: true, query: q, articles, count: articles.length });
  } catch {
    res.status(500).json({ success: false, error: 'Search failed', articles: [] });
  }
});

app.post('/ai/synthesize', async (req, res) => {
  const quota = await consumeQuota(req);
  if (!quota.allowed) {
    return res.status(429).json({ success: false, error: quota.error || 'Daily query quota reached.', quota });
  }
  aiRequests++;
  try {
    const { query, lang } = req.body;
    if (!query || typeof query !== 'string' || !query.trim()) return res.status(400).json({ success: false, error: 'Query is required', quota });
    const result = await synthesizeNews(query.trim(), getLang(lang));
    res.json({ success: true, data: result, quota });
  } catch {
    failedRequests++;
    res.status(500).json({ success: false, error: 'Free AI capacity is temporarily busy. Please try again later.', quota });
  }
});

app.post('/ai/article', async (req, res) => {
  const quota = await consumeQuota(req);
  if (!quota.allowed) {
    return res.status(429).json({ success: false, error: quota.error || 'Daily query quota reached.', quota });
  }
  aiRequests++;
  try {
    const { topic, region, lang } = req.body;
    if (!topic || typeof topic !== 'string') return res.status(400).json({ success: false, error: 'Topic is required', quota });
    const article = await generateArticle(topic.trim(), region, getLang(lang));
    res.json({ success: true, data: article, quota });
  } catch {
    failedRequests++;
    res.status(500).json({ success: false, error: 'Failed to synthesize article brief', quota });
  }
});

app.get('/admin/metrics', async (req, res) => {
  // Header only: query-string tokens leak into logs, history and Referer headers.
  const token = req.headers['x-admin-token'];
  if (!timingSafeAdminCheck(token, ADMIN_SECRET)) return res.status(401).json({ success: false, error: 'Unauthorized admin access' });

  const aiInfo = await getAiProviderInfo();
  const cacheStats = getCacheStats();
  const articles = await getLiveNewsFeed();
  const metrics: SystemMetrics = {
    totalSearches, aiRequests, failedRequests,
    cachedQueries: cacheStats.cachedKeys,
    uptimeSeconds: 0,
    primaryProvider: aiInfo.primary,
    fallbackProvider: aiInfo.fallback,
    geminiConfigured: aiInfo.geminiReady,
    groqConfigured: aiInfo.groqReady,
    openRouterConfigured: aiInfo.openRouterReady,
    feedCount: articles.length,
    lastIngestedAt: new Date().toISOString()
  };
  res.json({ success: true, metrics });
});

// Admin-only AI Provider Manager endpoints.
app.get('/admin/ai-settings', async (req, res) => {
  const token = req.headers['x-admin-token'];
  if (!timingSafeAdminCheck(token, ADMIN_SECRET)) return res.status(401).json({ success: false, error: 'Unauthorized admin access' });
  try {
    const settings = await getAiProviderManagerSummary();
    res.json({ success: true, settings });
  } catch {
    res.status(503).json({ success: false, error: 'AI settings storage is unavailable.' });
  }
});

app.put('/admin/ai-settings', async (req, res) => {
  const token = req.headers['x-admin-token'];
  if (!timingSafeAdminCheck(token, ADMIN_SECRET)) return res.status(401).json({ success: false, error: 'Unauthorized admin access' });
  try {
    const settings = await saveAiProviderSettings(req.body);
    res.json({ success: true, settings });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const clientMessage = message.includes('AI_SETTINGS_ENCRYPTION_KEY')
      ? 'API keys cannot be stored yet. Configure AI_SETTINGS_ENCRYPTION_KEY (at least 32 characters) in the server environment.'
      : message.includes('storage') || message.includes('persistent')
        ? 'AI settings storage is unavailable. Check Netlify Blobs configuration.'
        : 'AI settings were not accepted. Check provider, model ID, and API key fields.';
    res.status(400).json({ success: false, error: clientMessage });
  }
});

app.post('/admin/ai-settings/test', async (req, res) => {
  const token = req.headers['x-admin-token'];
  if (!timingSafeAdminCheck(token, ADMIN_SECRET)) return res.status(401).json({ success: false, error: 'Unauthorized admin access' });
  try {
    const result = await testAiProviderConnection(req.body?.provider, req.body?.apiKey, req.body?.model);
    res.json({ success: true, result });
  } catch {
    res.status(400).json({ success: false, error: 'Choose a supported provider and valid model ID.' });
  }
});

export const handler = serverless(app);