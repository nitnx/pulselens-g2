import type { SignalCard, SignalCategory, SignalTrack } from './types'

const URGENCY_KEYWORDS: Array<[RegExp, number]> = [
  [/\b(urgent|asap|critical|prod|outage|down|deadline|alert|triggered)\b/i, 24],
  [/\b(approve|merge|review|ci passed|standup|reschedule|confirm)\b/i, 16],
  [/\b(cross|spike|breakout|funding|whale|swing)\b/i, 14],
  [/\b(fyi|newsletter|digest|promo|later)\b/i, -18],
]

/**
 * Truncates text cleanly on a word boundary so G2 containers stay glanceable
 * and never overflow the 576x288 micro-LED canvas.
 */
export function compressToGlanceable(text: string, maxChars: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (normalized.length <= maxChars) return normalized
  const slice = normalized.slice(0, Math.max(1, maxChars - 1))
  const lastSpace = slice.lastIndexOf(' ')
  const cut = lastSpace >= Math.floor(maxChars * 0.55) ? slice.slice(0, lastSpace) : slice
  return `${cut.trimEnd()}…`
}

export function renderOddsBar(percent: number, width = 10): string {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)))
  const filled = Math.round((clamped / 100) * width)
  return `${'█'.repeat(filled)}${'░'.repeat(width - filled)}`
}

export function scoreSignalUrgency(params: {
  category: SignalCategory
  text: string
  base?: number
  deltaPct?: number
  volumeUsd?: number
}): number {
  let score = params.base ?? 58
  for (const [pattern, weight] of URGENCY_KEYWORDS) {
    if (pattern.test(params.text)) score += weight
  }
  if (typeof params.deltaPct === 'number') {
    const absDelta = Math.abs(params.deltaPct)
    if (absDelta >= 5) score += 26
    else if (absDelta >= 2) score += 16
    else if (absDelta >= 0.8) score += 8
  }
  if (typeof params.volumeUsd === 'number' && params.volumeUsd >= 1_000_000) {
    score += 8
  }
  return Math.max(10, Math.min(99, Math.round(score)))
}

export interface FilterResult {
  visible: SignalCard[]
  mutedCount: number
}

export function filterAndRankCards(
  cards: SignalCard[],
  opts: {
    track: SignalTrack
    focusShield: boolean
    focusThreshold: number
  },
): FilterResult {
  const byStatusAndUrgency = [...cards].sort((a, b) => {
    const aPending = a.status === 'pending' ? 1 : 0
    const bPending = b.status === 'pending' ? 1 : 0
    if (aPending !== bPending) return bPending - aPending
    return b.urgency - a.urgency
  })

  const trackFiltered =
    opts.track === 'all'
      ? byStatusAndUrgency
      : byStatusAndUrgency.filter(c => c.category === opts.track)

  if (!opts.focusShield) {
    return { visible: trackFiltered, mutedCount: 0 }
  }

  const visible = trackFiltered.filter(c => c.urgency >= opts.focusThreshold || c.status === 'acted')
  return {
    visible,
    mutedCount: Math.max(0, trackFiltered.length - visible.length),
  }
}
