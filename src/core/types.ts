export type SignalCategory = 'work' | 'messaging' | 'defi'
export type SignalTrack = 'all' | SignalCategory

export type ActionKind = 'reply' | 'approve' | 'snooze' | 'alert' | 'hedge' | 'watch' | 'dismiss'

export interface WriteAction {
  id: string
  label: string
  /** Compact <= 14-char label rendered inside the 576px G2 action bar */
  shortLabel: string
  kind: ActionKind
  /** When true, first tap arms a 3-second confirmation guard on the HUD */
  requiresConfirm?: boolean
  payload?: string
}

export interface SignalCard {
  id: string
  category: SignalCategory
  sourceLabel: string
  /** <= 42 chars for single-line G2 header/title clarity */
  title: string
  /** <= 104 chars glanceable 2-line summary */
  summary: string
  /** Compact high-signal numeric/metric bar */
  metricLine: string
  urgency: number
  timestampIso: string
  actions: WriteAction[]
  rawDetail: string
  status: 'pending' | 'acted' | 'snoozed'
}

export type InputSourceLabel =
  | 'Right Temple'
  | 'Left Temple'
  | 'R1 Ring'
  | 'Voice'
  | 'OS Menu'
  | 'Companion'

export interface ActionReceipt {
  id: string
  cardId: string
  cardTitle: string
  actionLabel: string
  via: InputSourceLabel
  delivery: 'telegram' | 'webhook' | 'local'
  ok: boolean
  latencyMs: number
  detail: string
  atIso: string
}

export interface IntegrationSettings {
  githubRepo: string
  telegramBotToken: string
  telegramChatId: string
  webhookUrl: string
  focusThreshold: number
}

export interface LiveFeedPayload {
  fetchedAt: string
  sources: {
    polymarket: 'live' | 'offline'
    hyperliquid: 'live' | 'offline'
    github: 'live' | 'offline'
  }
  polymarket: Array<{
    id: string
    question: string
    outcomes: string[]
    prices: number[]
    yesCents: number
    volume24hr: number
    slug: string
  }>
  hyperliquid: Array<{
    symbol: string
    markPx: number
    prevDayPx: number
    changePct: number
    fundingPctAnnual: number
    dayNtlVlm: number
  }>
  github: Array<{
    number: number
    title: string
    author: string
    url: string
    draft: boolean
  }>
}
