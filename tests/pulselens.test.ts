import { describe, expect, it, vi } from 'vitest'
import {
  EventSourceType,
  OsEventTypeList,
  evenHubEventFromJson,
  validateEvenHubPageContainer,
} from '@evenrealities/even_hub_sdk'
import { buildCardsFromLiveFeeds } from '../src/core/feeds'
import { compressToGlanceable, filterAndRankCards, renderOddsBar, scoreSignalUrgency } from '../src/core/triage'
import { parseVoiceCommand } from '../src/core/voiceParser'
import { eventTypeOf, routeEvenHubEvent, type RouterHandlers } from '../src/glasses/eventRouter'
import { CONTAINER_IDS, buildHudTexts, buildPagePayload } from '../src/glasses/hudLayout'

describe('Even Hub SDK compliance & event routing', () => {
  it('distinguishes protobuf-omitted CLICK_EVENT (0) inside sysEvent from missing envelopes', () => {
    expect(eventTypeOf(undefined)).toBeNull()
    expect(eventTypeOf({})).toBe(OsEventTypeList.CLICK_EVENT)
    expect(eventTypeOf({ eventType: OsEventTypeList.DOUBLE_CLICK_EVENT })).toBe(
      OsEventTypeList.DOUBLE_CLICK_EVENT,
    )
  })

  it('does not fire tap handlers on audioEvent or system exit frames', () => {
    const handlers: RouterHandlers = {
      onExecuteOrConfirm: vi.fn(),
      onCycleAction: vi.fn(),
      onNextCard: vi.fn(),
      onPrevCard: vi.fn(),
      onVoiceStart: vi.fn(),
      onVoiceStop: vi.fn(),
      onDoubleTapExit: vi.fn(),
      onMenuSelect: vi.fn(),
      onAudioPcm: vi.fn(),
      onSystemExit: vi.fn(),
    }

    const audioEvt = evenHubEventFromJson({
      type: 'audioEvent',
      jsonData: { audioPcm: [0, 1, 2, 3], source: 'glasses' },
    })
    routeEvenHubEvent(audioEvt, handlers)
    expect(handlers.onAudioPcm).toHaveBeenCalledTimes(1)
    expect(handlers.onExecuteOrConfirm).not.toHaveBeenCalled()

    const ringClick = evenHubEventFromJson({
      type: 'sysEvent',
      jsonData: { eventSource: EventSourceType.TOUCH_EVENT_FROM_RING },
    })
    routeEvenHubEvent(ringClick, handlers)
    expect(handlers.onExecuteOrConfirm).toHaveBeenCalledWith('R1 Ring')

    const leftTap = evenHubEventFromJson({
      type: 'sysEvent',
      jsonData: { eventSource: EventSourceType.TOUCH_EVENT_FROM_GLASSES_L },
    })
    routeEvenHubEvent(leftTap, handlers)
    expect(handlers.onCycleAction).toHaveBeenCalledWith('Left Temple')

    const doubleTap = evenHubEventFromJson({
      type: 'sysEvent',
      jsonData: { eventType: OsEventTypeList.DOUBLE_CLICK_EVENT },
    })
    routeEvenHubEvent(doubleTap, handlers)
    expect(handlers.onDoubleTapExit).toHaveBeenCalledTimes(1)
  })

  it('produces valid Even Hub 576x288 containers and OS menu passing SDK validation', () => {
    const { startup, rebuild } = buildPagePayload({
      card: null,
      cardIndex: 0,
      totalCards: 0,
      selectedActionIndex: 0,
      track: 'all',
      focusShield: true,
      mutedCount: 2,
      confirmArmed: false,
      listeningVoice: false,
      voicePreview: null,
      statusBanner: null,
    })

    expect(validateEvenHubPageContainer(startup)).toEqual({ valid: true })
    expect(validateEvenHubPageContainer(rebuild)).toEqual({ valid: true })
    expect(startup.textObject?.map(t => t.containerID)).toEqual([
      CONTAINER_IDS.HEADER,
      CONTAINER_IDS.CARD,
      CONTAINER_IDS.ACTIONS,
      CONTAINER_IDS.FOOTER,
    ])
  })
})

describe('Glanceability, Signal Triage & Voice Intent Engine', () => {
  it('truncates long strings cleanly on word boundaries', () => {
    const out = compressToGlanceable(
      'Will the Federal Reserve cut interest rates by 25 bps at the upcoming December FOMC meeting?',
      42,
    )
    expect(out.length).toBeLessThanOrEqual(42)
    expect(out.endsWith('…')).toBe(true)
  })

  it('scores urgent production/market signals higher and enforces Focus Shield', () => {
    const urgent = scoreSignalUrgency({
      category: 'work',
      text: 'URGENT prod outage alert triggered',
    })
    const low = scoreSignalUrgency({
      category: 'messaging',
      text: 'Weekly newsletter digest FYI',
    })
    expect(urgent).toBeGreaterThan(low)

    const cards = buildCardsFromLiveFeeds({
      fetchedAt: '2026-11-27T17:15:00Z',
      sources: { polymarket: 'live', hyperliquid: 'live', github: 'live' },
      polymarket: [
        {
          id: '1',
          question: 'Will ETH break $2,000 before December 15?',
          outcomes: ['Yes', 'No'],
          prices: [0.64, 0.36],
          yesCents: 64,
          volume24hr: 1_500_000,
          slug: 'eth-2k',
        },
      ],
      hyperliquid: [
        {
          symbol: 'BTC',
          markPx: 60120,
          prevDayPx: 59000,
          changePct: 1.9,
          fundingPctAnnual: 10.9,
          dayNtlVlm: 3_000_000_000,
        },
      ],
      github: [
        {
          number: 77,
          title: 'Fix audio buffer underrun',
          author: 'alex',
          url: 'https://github.com/org/repo/pull/77',
          draft: false,
        },
      ],
    })

    const filtered = filterAndRankCards(cards, {
      track: 'all',
      focusShield: true,
      focusThreshold: 75,
    })
    expect(filtered.mutedCount).toBeGreaterThan(0)
    expect(filtered.visible.every(c => c.urgency >= 75)).toBe(true)
    expect(renderOddsBar(64, 10)).toBe('██████░░░░')
  })

  it('parses natural-language voice commands into structured Read-Write intents', () => {
    expect(parseVoiceCommand('Alert ETH above 2,200')).toEqual({
      type: 'alert',
      symbol: 'ETH',
      direction: 'above',
      target: 2200,
    })
    expect(parseVoiceCommand('snooze for 45 mins')).toEqual({
      type: 'snooze',
      minutes: 45,
    })
    expect(parseVoiceCommand('enable focus shield')).toEqual({
      type: 'mode',
      focusShield: true,
    })
    expect(parseVoiceCommand('Tell Rohan 4:30 works')).toEqual({
      type: 'reply',
      text: '4:30 works',
    })
    expect(parseVoiceCommand('approve PR')).toEqual({ type: 'approve' })
  })

  it('renders confirmation prompt on HUD when requiresConfirm action is armed', () => {
    const cards = buildCardsFromLiveFeeds({
      fetchedAt: '2026-11-27T17:15:00Z',
      sources: { polymarket: 'offline', hyperliquid: 'offline', github: 'offline' },
      polymarket: [],
      hyperliquid: [],
      github: [],
    })
    const prCard = cards.find(c => c.id === 'work-pr-fallback')!
    const hud = buildHudTexts({
      card: prCard,
      cardIndex: 0,
      totalCards: cards.length,
      selectedActionIndex: 0,
      track: 'all',
      focusShield: false,
      mutedCount: 0,
      confirmArmed: true,
      listeningVoice: false,
      voicePreview: null,
      statusBanner: null,
    })
    expect(hud.actions).toContain('CONFIRM APPROVE PR!')
    expect(hud.footer).toContain('TAP AGAIN TO CONFIRM')
  })
})
