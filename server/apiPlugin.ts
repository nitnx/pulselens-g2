import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'

interface JsonBody {
  [key: string]: unknown
}

async function readJsonBody(req: IncomingMessage): Promise<JsonBody> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (!raw) return {}
  return JSON.parse(raw) as JsonBody
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(payload))
}

async function fetchJsonWithTimeout<T>(url: string, init?: RequestInit, timeoutMs = 6000): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const resp = await fetch(url, { ...init, signal: controller.signal })
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} from ${url}`)
    }
    return (await resp.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

interface PolymarketRaw {
  id?: string
  question?: string
  outcomes?: string
  outcomePrices?: string
  volume24hr?: number
  liquidity?: string
  slug?: string
}

interface HyperliquidMetaResponse {
  0: { universe: Array<{ name: string; maxLeverage?: number }> }
  1: Array<{
    markPx?: string
    prevDayPx?: string
    funding?: string
    openInterest?: string
    dayNtlVlm?: string
  }>
}

interface GitHubPrRaw {
  number?: number
  title?: string
  user?: { login?: string }
  html_url?: string
  created_at?: string
  draft?: boolean
}

function parseJsonStringArray(raw?: string): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.map(String) : []
  } catch {
    return []
  }
}

async function handleLiveFeeds(reqUrl: string, res: ServerResponse): Promise<void> {
  const parsed = new URL(reqUrl, 'http://localhost')
  const repo = parsed.searchParams.get('repo')?.trim() || 'even-realities/evenhub-templates'

  const [pmResult, hlResult, ghResult] = await Promise.allSettled([
    fetchJsonWithTimeout<PolymarketRaw[]>(
      'https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=12&order=volume24hr&ascending=false',
    ),
    fetchJsonWithTimeout<HyperliquidMetaResponse>('https://api.hyperliquid.xyz/info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'metaAndAssetCtxs' }),
    }),
    fetchJsonWithTimeout<GitHubPrRaw[]>(
      `https://api.github.com/repos/${encodeURIComponent(repo.split('/')[0] ?? 'even-realities')}/${encodeURIComponent(repo.split('/')[1] ?? 'evenhub-templates')}/pulls?state=open&per_page=3`,
      { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'PulseLens-G2' } },
    ),
  ])

  const polymarket =
    pmResult.status === 'fulfilled'
      ? pmResult.value
          .map(m => {
            const outcomes = parseJsonStringArray(m.outcomes)
            const prices = parseJsonStringArray(m.outcomePrices).map(Number)
            const yesPrice = prices[0] ?? 0.5
            return {
              id: m.id ?? '',
              question: m.question ?? 'Market',
              outcomes,
              prices,
              yesCents: Math.round(yesPrice * 100),
              volume24hr: Number(m.volume24hr ?? 0),
              slug: m.slug ?? '',
            }
          })
          // Prefer non-trivial active odds first, fallback to top volume
          .sort((a, b) => {
            const aLive = a.yesCents >= 5 && a.yesCents <= 95 ? 1 : 0
            const bLive = b.yesCents >= 5 && b.yesCents <= 95 ? 1 : 0
            if (aLive !== bLive) return bLive - aLive
            return b.volume24hr - a.volume24hr
          })
          .slice(0, 4)
      : []

  const hyperliquid: Array<{
    symbol: string
    markPx: number
    prevDayPx: number
    changePct: number
    fundingPctAnnual: number
    dayNtlVlm: number
  }> = []

  if (hlResult.status === 'fulfilled') {
    const universe = hlResult.value[0]?.universe ?? []
    const ctxs = hlResult.value[1] ?? []
    const watch = new Set(['BTC', 'ETH', 'SOL', 'ARB', 'DOGE'])
    universe.forEach((asset, idx) => {
      if (!watch.has(asset.name)) return
      const ctx = ctxs[idx]
      if (!ctx) return
      const markPx = Number(ctx.markPx ?? 0)
      const prevDayPx = Number(ctx.prevDayPx ?? markPx)
      const changePct = prevDayPx > 0 ? ((markPx - prevDayPx) / prevDayPx) * 100 : 0
      const fundingHourly = Number(ctx.funding ?? 0)
      hyperliquid.push({
        symbol: asset.name,
        markPx,
        prevDayPx,
        changePct,
        fundingPctAnnual: fundingHourly * 24 * 365 * 100,
        dayNtlVlm: Number(ctx.dayNtlVlm ?? 0),
      })
    })
  }

  const github =
    ghResult.status === 'fulfilled'
      ? ghResult.value.slice(0, 3).map(pr => ({
          number: pr.number ?? 0,
          title: pr.title ?? 'Open Pull Request',
          author: pr.user?.login ?? 'contributor',
          url: pr.html_url ?? '',
          draft: Boolean(pr.draft),
        }))
      : []

  sendJson(res, 200, {
    fetchedAt: new Date().toISOString(),
    sources: {
      polymarket: pmResult.status === 'fulfilled' ? 'live' : 'offline',
      hyperliquid: hlResult.status === 'fulfilled' ? 'live' : 'offline',
      github: ghResult.status === 'fulfilled' ? 'live' : 'offline',
    },
    polymarket,
    hyperliquid,
    github,
  })
}

async function handleTelegramSend(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const body = await readJsonBody(req)
    const botToken = String(body.botToken ?? '').trim()
    const chatId = String(body.chatId ?? '').trim()
    const text = String(body.text ?? '').trim()
    if (!botToken || !chatId || !text) {
      sendJson(res, 400, { ok: false, error: 'botToken, chatId, and text are required' })
      return
    }
    const tg = await fetchJsonWithTimeout<{ ok: boolean; description?: string }>(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
      },
      7000,
    )
    sendJson(res, tg.ok ? 200 : 502, tg)
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) })
  }
}

async function handleWebhookSend(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const body = await readJsonBody(req)
    const url = String(body.url ?? '').trim()
    if (!url || !/^https?:\/\//i.test(url)) {
      sendJson(res, 400, { ok: false, error: 'Valid http(s) webhook URL required' })
      return
    }
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body.payload ?? { source: 'PulseLens G2' }),
    })
    sendJson(res, resp.ok ? 200 : 502, { ok: resp.ok, status: resp.status })
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) })
  }
}

function attachRoutes(middlewares: {
  use: (fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void
}): void {
  middlewares.use((req, res, next) => {
    const url = req.url ?? ''
    if (url.startsWith('/api/health')) {
      sendJson(res, 200, { ok: true, service: 'pulselens-g2', ts: new Date().toISOString() })
      return
    }
    if (url.startsWith('/api/live-feeds')) {
      void handleLiveFeeds(url, res)
      return
    }
    if (url.startsWith('/api/telegram/send') && req.method === 'POST') {
      void handleTelegramSend(req, res)
      return
    }
    if (url.startsWith('/api/webhook/send') && req.method === 'POST') {
      void handleWebhookSend(req, res)
      return
    }
    next()
  })
}

export function pulseLensApiPlugin(): Plugin {
  return {
    name: 'pulselens-api-plugin',
    configureServer(server) {
      attachRoutes(server.middlewares)
    },
    configurePreviewServer(server) {
      attachRoutes(server.middlewares)
    },
  }
}
