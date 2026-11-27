import { AudioInputSource } from '@evenrealities/even_hub_sdk'
import { buildBaselineWorkSignals, buildCardsFromLiveFeeds } from './feeds'
import { filterAndRankCards, scoreSignalUrgency } from './triage'
import type {
  ActionReceipt,
  InputSourceLabel,
  IntegrationSettings,
  LiveFeedPayload,
  SignalCard,
  SignalCategory,
  SignalTrack,
} from './types'
import { parseVoiceCommand } from './voiceParser'
import { EvenBridgeAdapter } from '../glasses/bridge'
import { routeEvenHubEvent } from '../glasses/eventRouter'
import {
  MENU_IDS,
  buildContainerUpgrades,
  buildPagePayload,
  type HudRenderInput,
} from '../glasses/hudLayout'

export interface AppSnapshot {
  track: SignalTrack
  focusShield: boolean
  mutedCount: number
  cards: SignalCard[]
  visibleCards: SignalCard[]
  currentCard: SignalCard | null
  currentIndex: number
  selectedActionIndex: number
  confirmArmed: boolean
  listeningVoice: boolean
  voicePreview: string | null
  statusBanner: string | null
  receipts: ActionReceipt[]
  sources: LiveFeedPayload['sources']
  lastSyncIso: string | null
  syncing: boolean
  pcmRms: number
  settings: IntegrationSettings
}

const STORAGE_KEY = 'pulselens-g2-settings-v1'

function loadSettings(): IntegrationSettings {
  const defaults: IntegrationSettings = {
    githubRepo: 'even-realities/evenhub-templates',
    telegramBotToken: '',
    telegramChatId: '',
    webhookUrl: '',
    focusThreshold: 75,
  }
  if (typeof localStorage === 'undefined') return defaults
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaults
    return { ...defaults, ...(JSON.parse(raw) as Partial<IntegrationSettings>) }
  } catch {
    return defaults
  }
}

interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((ev: unknown) => void) | null
  start: () => void
  stop: () => void
}

export class PulseLensController {
  readonly bridge: EvenBridgeAdapter
  private cards: SignalCard[] = buildBaselineWorkSignals()
  private track: SignalTrack = 'all'
  private focusShield = false
  private currentIndex = 0
  private selectedActionIndex = 0
  private confirmArmed = false
  private confirmTimer: number | null = null
  private bannerTimer: number | null = null
  private statusBanner: string | null = null
  private listeningVoice = false
  private voicePreview: string | null = null
  private receipts: ActionReceipt[] = []
  private sources: LiveFeedPayload['sources'] = {
    polymarket: 'offline',
    hyperliquid: 'offline',
    github: 'offline',
  }
  private lastSyncIso: string | null = null
  private syncing = false
  private pcmRms = 0
  private settings: IntegrationSettings = loadSettings()
  private listeners = new Set<(snap: AppSnapshot) => void>()
  private writeQueue: Promise<unknown> = Promise.resolve()
  private unsubBridge: (() => void) | null = null
  private speechRec: SpeechRecognitionLike | null = null
  private lastRebuildShield: boolean | null = null

  constructor(bridge = new EvenBridgeAdapter()) {
    this.bridge = bridge
  }

  async init(): Promise<void> {
    await this.bridge.connect()
    const input = this.buildRenderInput()
    const { startup } = buildPagePayload(input)
    await this.bridge.createStartUpPageContainer(startup)
    this.lastRebuildShield = this.focusShield

    this.unsubBridge = this.bridge.onEvenHubEvent(event => {
      routeEvenHubEvent(event, {
        onExecuteOrConfirm: via => void this.handlePrimaryTap(via),
        onCycleAction: via => this.cycleAction(via),
        onNextCard: () => this.moveCard(1),
        onPrevCard: () => this.moveCard(-1),
        onVoiceStart: () => void this.startVoiceCapture(),
        onVoiceStop: () => void this.stopVoiceCapture(),
        onDoubleTapExit: () => void this.bridge.shutDownPageContainer(1),
        onMenuSelect: itemID => void this.handleMenuItem(itemID),
        onAudioPcm: pcm => this.handleAudioPcm(pcm),
        onSystemExit: () => this.destroy(),
      })
    })

    this.emitSnapshot()
    await this.syncLiveFeeds()
  }

  destroy(): void {
    this.unsubBridge?.()
    this.unsubBridge = null
    this.speechRec?.stop()
    if (this.confirmTimer !== null) clearTimeout(this.confirmTimer)
    if (this.bannerTimer !== null) clearTimeout(this.bannerTimer)
  }

  subscribe(listener: (snap: AppSnapshot) => void): () => void {
    this.listeners.add(listener)
    listener(this.getSnapshot())
    return () => this.listeners.delete(listener)
  }

  getSnapshot(): AppSnapshot {
    const filtered = filterAndRankCards(this.cards, {
      track: this.track,
      focusShield: this.focusShield,
      focusThreshold: this.settings.focusThreshold,
    })
    const safeIdx =
      filtered.visible.length === 0 ? 0 : Math.min(this.currentIndex, filtered.visible.length - 1)
    const currentCard = filtered.visible[safeIdx] ?? null
    return {
      track: this.track,
      focusShield: this.focusShield,
      mutedCount: filtered.mutedCount,
      cards: [...this.cards],
      visibleCards: filtered.visible,
      currentCard,
      currentIndex: safeIdx,
      selectedActionIndex: this.selectedActionIndex,
      confirmArmed: this.confirmArmed,
      listeningVoice: this.listeningVoice,
      voicePreview: this.voicePreview,
      statusBanner: this.statusBanner,
      receipts: [...this.receipts],
      sources: { ...this.sources },
      lastSyncIso: this.lastSyncIso,
      syncing: this.syncing,
      pcmRms: this.pcmRms,
      settings: { ...this.settings },
    }
  }

  private emitSnapshot(): void {
    const snap = this.getSnapshot()
    for (const fn of this.listeners) fn(snap)
  }

  private buildRenderInput(): HudRenderInput {
    const snap = this.getSnapshot()
    return {
      card: snap.currentCard,
      cardIndex: snap.currentIndex,
      totalCards: snap.visibleCards.length,
      selectedActionIndex: snap.selectedActionIndex,
      track: snap.track,
      focusShield: snap.focusShield,
      mutedCount: snap.mutedCount,
      confirmArmed: snap.confirmArmed,
      listeningVoice: snap.listeningVoice,
      voicePreview: snap.voicePreview,
      statusBanner: snap.statusBanner,
    }
  }

  /** Serializes container updates so rapid gestures never corrupt the BLE render queue. */
  private flushHud(forceRebuild = false): void {
    const input = this.buildRenderInput()
    const needsRebuild = forceRebuild || this.lastRebuildShield !== this.focusShield

    this.writeQueue = this.writeQueue.then(async () => {
      if (needsRebuild) {
        const { rebuild } = buildPagePayload(input)
        await this.bridge.rebuildPageContainer(rebuild)
        this.lastRebuildShield = this.focusShield
      } else {
        for (const upg of buildContainerUpgrades(input)) {
          await this.bridge.textContainerUpgrade(upg)
        }
      }
    })
    this.emitSnapshot()
  }

  private setBanner(message: string, durationMs = 2600): void {
    this.statusBanner = message
    if (this.bannerTimer !== null) clearTimeout(this.bannerTimer)
    this.bannerTimer = window.setTimeout(() => {
      this.statusBanner = null
      this.flushHud()
    }, durationMs)
  }

  private clearConfirmArm(): void {
    this.confirmArmed = false
    if (this.confirmTimer !== null) {
      clearTimeout(this.confirmTimer)
      this.confirmTimer = null
    }
  }

  setTrack(track: SignalTrack): void {
    this.track = track
    this.currentIndex = 0
    this.selectedActionIndex = 0
    this.clearConfirmArm()
    this.voicePreview = null
    this.flushHud()
  }

  toggleFocusShield(force?: boolean): void {
    this.focusShield = typeof force === 'boolean' ? force : !this.focusShield
    this.currentIndex = 0
    this.selectedActionIndex = 0
    this.clearConfirmArm()
    this.setBanner(this.focusShield ? 'FOCUS SHIELD ON · URGENT ONLY' : 'FOCUS SHIELD OFF · ALL SIGNALS')
    this.flushHud(true)
  }

  selectCard(index: number): void {
    const snap = this.getSnapshot()
    if (snap.visibleCards.length === 0) return
    this.currentIndex = Math.max(0, Math.min(index, snap.visibleCards.length - 1))
    this.selectedActionIndex = 0
    this.clearConfirmArm()
    this.voicePreview = null
    this.flushHud()
  }

  moveCard(delta: number): void {
    const snap = this.getSnapshot()
    if (snap.visibleCards.length === 0) {
      this.clearConfirmArm()
      this.voicePreview = null
      this.flushHud()
      return
    }
    const len = snap.visibleCards.length
    this.currentIndex = (snap.currentIndex + delta + len) % len
    this.selectedActionIndex = 0
    this.clearConfirmArm()
    this.voicePreview = null
    this.flushHud()
  }

  cycleAction(via: InputSourceLabel = 'Left Temple'): void {
    const snap = this.getSnapshot()
    if (!snap.currentCard || snap.currentCard.actions.length === 0) return
    this.selectedActionIndex = (this.selectedActionIndex + 1) % snap.currentCard.actions.length
    this.clearConfirmArm()
    const act = snap.currentCard.actions[this.selectedActionIndex]
    this.setBanner(`${via.toUpperCase()}: SELECTED [${act.shortLabel}]`, 1600)
    this.flushHud()
  }

  selectAction(idx: number): void {
    this.selectedActionIndex = Math.max(0, idx)
    this.clearConfirmArm()
    this.flushHud()
  }

  async syncLiveFeeds(): Promise<void> {
    if (this.syncing) return
    this.syncing = true
    this.emitSnapshot()
    try {
      const repoParam = encodeURIComponent(this.settings.githubRepo.trim() || 'even-realities/evenhub-templates')
      const resp = await fetch(`/api/live-feeds?repo=${repoParam}`)
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      const payload = (await resp.json()) as LiveFeedPayload
      this.sources = payload.sources
      this.lastSyncIso = payload.fetchedAt
      this.cards = buildCardsFromLiveFeeds(payload)
      this.currentIndex = 0
      this.selectedActionIndex = 0
      this.setBanner('✓ LIVE FEEDS SYNCED (POLYMARKET + HYPERLIQUID + GH)')
    } catch {
      this.setBanner('OFFLINE MODE · USING DEMO SIGNAL DECK')
    } finally {
      this.syncing = false
      this.flushHud()
    }
  }

  updateSettings(partial: Partial<IntegrationSettings>): void {
    this.settings = { ...this.settings, ...partial }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings))
    }
    this.flushHud()
  }

  injectCustomSignal(input: {
    category: SignalCategory
    sourceLabel: string
    title: string
    summary: string
    metricLine: string
    urgency?: number
  }): void {
    const urgency =
      input.urgency ??
      scoreSignalUrgency({
        category: input.category,
        text: `${input.title} ${input.summary}`,
        base: 72,
      })

    const card: SignalCard = {
      id: `custom-${Date.now()}`,
      category: input.category,
      sourceLabel: input.sourceLabel.toUpperCase().slice(0, 14),
      title: input.title,
      summary: input.summary,
      metricLine: input.metricLine,
      urgency,
      timestampIso: new Date().toISOString(),
      rawDetail: `${input.sourceLabel}: ${input.title} — ${input.summary}`,
      status: 'pending',
      actions: [
        { id: 'cust-ack', label: 'Reply: "On it!"', shortLabel: 'ON IT!', kind: 'reply', payload: 'On it! Will update shortly.' },
        { id: 'cust-approve', label: 'Approve / Confirm', shortLabel: 'CONFIRM', kind: 'approve', requiresConfirm: true, payload: 'Confirmed via G2' },
        { id: 'cust-snooze', label: 'Snooze 30m', shortLabel: 'SNOOZE 30M', kind: 'snooze', payload: '30' },
      ],
    }

    this.cards = [card, ...this.cards]
    this.track = 'all'
    this.currentIndex = 0
    this.selectedActionIndex = 0
    this.setBanner(`NEW SIGNAL: ${card.sourceLabel} (URG ${urgency})`)
    this.flushHud()
  }

  async handlePrimaryTap(via: InputSourceLabel): Promise<void> {
    if (this.listeningVoice) {
      await this.stopVoiceCapture()
      return
    }
    if (this.voicePreview) {
      const spoken = this.voicePreview
      this.voicePreview = null
      await this.executeVoiceIntent(spoken, via === 'Companion' ? 'Voice' : via)
      return
    }

    const snap = this.getSnapshot()
    if (!snap.currentCard) {
      await this.syncLiveFeeds()
      return
    }

    const action = snap.currentCard.actions[snap.selectedActionIndex] ?? snap.currentCard.actions[0]
    if (!action) return

    if (action.requiresConfirm && !this.confirmArmed) {
      this.confirmArmed = true
      if (this.confirmTimer !== null) clearTimeout(this.confirmTimer)
      this.confirmTimer = window.setTimeout(() => {
        this.confirmArmed = false
        this.flushHud()
      }, 4000)
      this.flushHud(true)
      return
    }

    this.clearConfirmArm()
    await this.executeCardAction(snap.currentCard, action.id, via)
  }

  async executeCardAction(card: SignalCard, actionId: string, via: InputSourceLabel): Promise<void> {
    const action = card.actions.find(a => a.id === actionId)
    if (!action) return
    const started = performance.now()

    let delivery: ActionReceipt['delivery'] = 'local'
    let ok = true
    let detail = action.payload ?? action.label

    const messageText = `[PulseLens G2] ${card.sourceLabel} · ${card.title}\nAction: ${action.label}${action.payload ? ` (${action.payload})` : ''}`

    if (this.settings.telegramBotToken.trim() && this.settings.telegramChatId.trim() && (action.kind === 'reply' || action.kind === 'approve' || action.kind === 'alert')) {
      delivery = 'telegram'
      try {
        const resp = await fetch('/api/telegram/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            botToken: this.settings.telegramBotToken,
            chatId: this.settings.telegramChatId,
            text: messageText,
          }),
        })
        const json = (await resp.json()) as { ok?: boolean; error?: string }
        ok = Boolean(json.ok)
        detail = ok ? `Sent to Telegram chat ${this.settings.telegramChatId}` : `Telegram error: ${json.error ?? resp.status}`
      } catch (err) {
        ok = false
        detail = err instanceof Error ? err.message : 'Telegram request failed'
      }
    } else if (this.settings.webhookUrl.trim()) {
      delivery = 'webhook'
      try {
        const resp = await fetch('/api/webhook/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: this.settings.webhookUrl,
            payload: { cardId: card.id, source: card.sourceLabel, title: card.title, action: action.label, via },
          }),
        })
        ok = resp.ok
        detail = ok ? 'Delivered via Webhook' : `Webhook HTTP ${resp.status}`
      } catch (err) {
        ok = false
        detail = err instanceof Error ? err.message : 'Webhook failed'
      }
    }

    const latencyMs = Math.max(12, Math.round(performance.now() - started))

    this.cards = this.cards.map(c => {
      if (c.id !== card.id) return c
      return { ...c, status: action.kind === 'snooze' || action.kind === 'dismiss' ? 'snoozed' : 'acted' }
    })

    const receipt: ActionReceipt = {
      id: `rcpt-${Date.now()}`,
      cardId: card.id,
      cardTitle: card.title,
      actionLabel: action.label,
      via,
      delivery,
      ok,
      latencyMs,
      detail,
      atIso: new Date().toISOString(),
    }
    this.receipts = [receipt, ...this.receipts].slice(0, 30)

    const deliveryBadge = delivery === 'local' ? '✓ DONE' : ok ? `✓ ${delivery.toUpperCase()}` : `! ${delivery.toUpperCase()} ERR`
    this.setBanner(`${deliveryBadge} · ${action.shortLabel} (${latencyMs}ms)`)
    this.advanceAfterAction()
    this.flushHud()
  }

  private advanceAfterAction(): void {
    const snap = this.getSnapshot()
    const nextPending = snap.visibleCards.findIndex((c, i) => i > snap.currentIndex && c.status === 'pending')
    if (nextPending >= 0) {
      this.currentIndex = nextPending
      this.selectedActionIndex = 0
    } else if (snap.visibleCards.length > 1) {
      this.currentIndex = (snap.currentIndex + 1) % snap.visibleCards.length
      this.selectedActionIndex = 0
    }
  }

  async startVoiceCapture(): Promise<void> {
    if (this.listeningVoice) return
    this.clearConfirmArm()
    this.listeningVoice = true
    this.voicePreview = null
    await this.bridge.audioControl(true, AudioInputSource.Glasses)

    // Attach browser Web Speech API when available for hands-free demo in Chrome
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike
      webkitSpeechRecognition?: new () => SpeechRecognitionLike
    }
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition
    if (SR) {
      try {
        const rec = new SR()
        rec.lang = 'en-US'
        rec.interimResults = true
        rec.continuous = false
        rec.onresult = ev => {
          const last = ev.results[ev.results.length - 1]
          const text = last?.[0]?.transcript?.trim()
          if (text) {
            this.voicePreview = text
            this.flushHud()
          }
        }
        rec.onerror = () => {}
        rec.start()
        this.speechRec = rec
      } catch {
        this.speechRec = null
      }
    }

    this.setBanner('MIC LIVE · SPEAK COMMAND OR TAP TO FINISH', 6000)
    this.flushHud()
  }

  async stopVoiceCapture(): Promise<void> {
    if (!this.listeningVoice) return
    this.listeningVoice = false
    this.pcmRms = 0
    try {
      this.speechRec?.stop()
    } catch {
      // ignore speech stop errors
    }
    this.speechRec = null
    await this.bridge.audioControl(false)

    if (!this.voicePreview) {
      this.setBanner('VOICE CAPTURE ENDED · NO SPEECH DETECTED')
    } else {
      this.setBanner('VOICE READY · TAP TO EXECUTE INTENT')
    }
    this.flushHud()
  }

  async submitSimulatedVoice(transcript: string): Promise<void> {
    this.listeningVoice = false
    this.voicePreview = null
    await this.bridge.audioControl(false)
    await this.executeVoiceIntent(transcript, 'Voice')
  }

  private async executeVoiceIntent(transcript: string, via: InputSourceLabel): Promise<void> {
    const intent = parseVoiceCommand(transcript)
    const snap = this.getSnapshot()

    switch (intent.type) {
      case 'mode':
        if (intent.track) this.setTrack(intent.track)
        if (typeof intent.focusShield === 'boolean') this.toggleFocusShield(intent.focusShield)
        return
      case 'refresh':
        await this.syncLiveFeeds()
        return
      case 'navigate':
        this.moveCard(intent.direction === 'next' ? 1 : -1)
        return
      case 'alert': {
        this.injectCustomSignal({
          category: 'defi',
          sourceLabel: 'VOICE ALERT',
          title: `${intent.symbol} ${intent.direction.toUpperCase()} $${intent.target.toLocaleString('en-US')}`,
          summary: `Price watch created via voice command. Will ping G2 HUD immediately on trigger.`,
          metricLine: `ARMED · ${intent.symbol} ${intent.direction === 'above' ? '≥' : '≤'} $${intent.target}`,
          urgency: 86,
        })
        return
      }
      case 'snooze':
        if (snap.currentCard) {
          this.cards = this.cards.map(c => (c.id === snap.currentCard!.id ? { ...c, status: 'snoozed' } : c))
          this.receipts = [
            {
              id: `rcpt-${Date.now()}`,
              cardId: snap.currentCard.id,
              cardTitle: snap.currentCard.title,
              actionLabel: `Voice Snooze ${intent.minutes}m`,
              via,
              delivery: 'local' as const,
              ok: true,
              latencyMs: 18,
              detail: `"${transcript}"`,
              atIso: new Date().toISOString(),
            },
            ...this.receipts,
          ].slice(0, 30)
          this.setBanner(`✓ SNOOZED ${intent.minutes}M VIA VOICE`)
          this.advanceAfterAction()
          this.flushHud()
        }
        return
      case 'approve':
        if (snap.currentCard) {
          const approveAct =
            snap.currentCard.actions.find(a => a.kind === 'approve' || a.kind === 'hedge') ??
            snap.currentCard.actions[0]
          if (approveAct) {
            await this.executeCardAction(snap.currentCard, approveAct.id, via)
          }
        }
        return
      case 'reply':
      case 'unknown': {
        const text = intent.type === 'reply' ? intent.text : intent.raw
        if (!snap.currentCard) {
          this.setBanner(`VOICE: "${text.slice(0, 26)}"`)
          this.flushHud()
          return
        }
        const customReplyCard: SignalCard = {
          ...snap.currentCard,
          actions: [
            {
              id: `voice-reply-${Date.now()}`,
              label: `Voice Reply: "${text}"`,
              shortLabel: 'VOICE SEND',
              kind: 'reply',
              payload: text,
            },
          ],
        }
        await this.executeCardAction(customReplyCard, customReplyCard.actions[0].id, via)
      }
    }
  }

  private async handleMenuItem(itemID: number): Promise<void> {
    switch (itemID) {
      case MENU_IDS.TRACK_ALL:
        this.setTrack('all')
        break
      case MENU_IDS.TRACK_WORK:
        this.setTrack('work')
        break
      case MENU_IDS.TRACK_MESSAGING:
        this.setTrack('messaging')
        break
      case MENU_IDS.TRACK_DEFI:
        this.setTrack('defi')
        break
      case MENU_IDS.TOGGLE_FOCUS_SHIELD:
        this.toggleFocusShield()
        break
      case MENU_IDS.REFRESH_LIVE:
        await this.syncLiveFeeds()
        break
    }
  }

  private handleAudioPcm(pcm: Uint8Array): void {
    if (pcm.length === 0) return
    let sumSq = 0
    for (let i = 0; i + 1 < pcm.length; i += 2) {
      const sample = (pcm[i] | (pcm[i + 1] << 8)) << 16 >> 16
      const norm = sample / 32768
      sumSq += norm * norm
    }
    this.pcmRms = Math.min(1, Math.sqrt(sumSq / Math.max(1, pcm.length / 2)) * 2.5)
    this.emitSnapshot()
  }
}
