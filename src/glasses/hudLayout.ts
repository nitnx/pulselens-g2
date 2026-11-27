import {
  CreateStartUpPageContainer,
  MenuContainerProperty,
  MenuItemProperty,
  RebuildPageContainer,
  TextContainerProperty,
  TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { compressToGlanceable } from '../core/triage'
import type { SignalCard, SignalTrack } from '../core/types'

export const G2_WIDTH = 576
export const G2_HEIGHT = 288

export const CONTAINER_IDS = {
  HEADER: 1,
  CARD: 2,
  ACTIONS: 3,
  FOOTER: 4,
} as const

export const MENU_IDS = {
  TRACK_ALL: 1,
  TRACK_WORK: 2,
  TRACK_MESSAGING: 3,
  TRACK_DEFI: 4,
  TOGGLE_FOCUS_SHIELD: 5,
  REFRESH_LIVE: 6,
} as const

export interface HudRenderInput {
  card: SignalCard | null
  cardIndex: number
  totalCards: number
  selectedActionIndex: number
  track: SignalTrack
  focusShield: boolean
  mutedCount: number
  confirmArmed: boolean
  listeningVoice: boolean
  voicePreview: string | null
  statusBanner: string | null
}

function trackBadge(track: SignalTrack): string {
  switch (track) {
    case 'all':
      return 'ALL'
    case 'work':
      return 'WORK'
    case 'messaging':
      return 'MSG'
    case 'defi':
      return 'DEFI'
  }
}

function formatLocalClock(): string {
  const now = new Date()
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

export function buildHudTexts(input: HudRenderInput): {
  header: string
  card: string
  actions: string
  footer: string
} {
  const shieldTag = input.focusShield
    ? `SHIELD ON${input.mutedCount > 0 ? ` (-${input.mutedCount})` : ''}`
    : 'LIVE'

  if (!input.card) {
    return {
      header: `[${trackBadge(input.track)}]  0/0  ·  ${shieldTag}  ·  ${formatLocalClock()}`,
      card: input.focusShield
        ? 'FOCUS SHIELD CLEAR\n\nAll urgent signals handled.\nLow-priority pings safely muted.'
        : 'INBOX ZERO\n\nNo pending signals in this track.\nOpen Menu or Tap Refresh to sync.',
      actions: '▸ [REFRESH]    SHOW ALL    FOCUS OFF',
      footer: input.statusBanner ?? 'TAP: Sync · MENU: Switch Track · DOUBLE-TAP: Exit',
    }
  }

  const pos = `${input.cardIndex + 1}/${input.totalCards}`
  const header = `[${input.card.sourceLabel} · ${pos}]  URG ${input.card.urgency}  ·  ${shieldTag}  ·  ${formatLocalClock()}`

  let cardBody: string
  if (input.listeningVoice) {
    cardBody = `● VOICE CAPTURE ACTIVE\n${input.voicePreview ? `"${compressToGlanceable(input.voicePreview, 86)}"` : 'Speak command or tap to finish…'}\nEx: "4:30 works" · "Alert ETH above 2000" · "Snooze 30m"`
  } else if (input.voicePreview) {
    cardBody = `VOICE INTENT READY\n"${compressToGlanceable(input.voicePreview, 86)}"\nTap Right Temple / Ring to execute · Swipe to cancel`
  } else {
    const title = compressToGlanceable(input.card.title, 44)
    const summary = compressToGlanceable(input.card.summary, 102)
    const statusMark = input.card.status === 'acted' ? '✓ DONE · ' : input.card.status === 'snoozed' ? 'zz · ' : ''
    cardBody = `${statusMark}${title}\n${summary}\n${compressToGlanceable(input.card.metricLine, 48)}`
  }

  const actionsLine = input.card.actions
    .slice(0, 3)
    .map((act, idx) => {
      const tag = act.shortLabel.slice(0, 12)
      if (idx === input.selectedActionIndex) {
        return input.confirmArmed && act.requiresConfirm ? `▸ [CONFIRM ${tag}!]` : `▸ [${tag}]`
      }
      return `  ${tag}`
    })
    .join('   ')

  const footer =
    input.statusBanner ??
    (input.confirmArmed
      ? '! TAP AGAIN TO CONFIRM ACTION · SWIPE TO CANCEL'
      : 'R-TAP: Act · SWIPE: Card · L-TAP/RING: Next Action · HOLD: Voice')

  return {
    header,
    card: cardBody,
    actions: actionsLine,
    footer,
  }
}

export function buildMenuContainer(focusShield: boolean): MenuContainerProperty {
  return new MenuContainerProperty({
    menuItems: [
      new MenuItemProperty({ itemID: MENU_IDS.TRACK_ALL, itemName: 'All Signals' }),
      new MenuItemProperty({ itemID: MENU_IDS.TRACK_WORK, itemName: 'Work & GitHub' }),
      new MenuItemProperty({ itemID: MENU_IDS.TRACK_MESSAGING, itemName: 'Messaging' }),
      new MenuItemProperty({ itemID: MENU_IDS.TRACK_DEFI, itemName: 'Crypto & DeFi' }),
      new MenuItemProperty({
        itemID: MENU_IDS.TOGGLE_FOCUS_SHIELD,
        itemName: focusShield ? 'Focus Shield: OFF' : 'Focus Shield: ON',
      }),
      new MenuItemProperty({ itemID: MENU_IDS.REFRESH_LIVE, itemName: 'Sync Live Feeds' }),
    ],
  })
}

export function buildPagePayload(input: HudRenderInput): {
  startup: CreateStartUpPageContainer
  rebuild: RebuildPageContainer
} {
  const texts = buildHudTexts(input)
  const textObject = [
    new TextContainerProperty({
      containerID: CONTAINER_IDS.HEADER,
      containerName: 'header',
      xPosition: 0,
      yPosition: 0,
      width: G2_WIDTH,
      height: 36,
      borderWidth: 0,
      borderColor: 1,
      borderRadius: 0,
      paddingLength: 4,
      textColor: 2,
      zOrderIndex: 1,
      isEventCapture: 0,
      content: texts.header,
    }),
    new TextContainerProperty({
      containerID: CONTAINER_IDS.CARD,
      containerName: 'card',
      xPosition: 0,
      yPosition: 38,
      width: G2_WIDTH,
      height: 168,
      borderWidth: 1,
      borderColor: input.confirmArmed ? 4 : 3,
      borderRadius: 6,
      paddingLength: 8,
      textColor: 4,
      zOrderIndex: 2,
      isEventCapture: 1,
      content: texts.card,
    }),
    new TextContainerProperty({
      containerID: CONTAINER_IDS.ACTIONS,
      containerName: 'actions',
      xPosition: 0,
      yPosition: 210,
      width: G2_WIDTH,
      height: 46,
      borderWidth: 1,
      borderColor: 2,
      borderRadius: 4,
      paddingLength: 6,
      textColor: 3,
      zOrderIndex: 3,
      isEventCapture: 0,
      content: texts.actions,
    }),
    new TextContainerProperty({
      containerID: CONTAINER_IDS.FOOTER,
      containerName: 'footer',
      xPosition: 0,
      yPosition: 260,
      width: G2_WIDTH,
      height: 28,
      borderWidth: 0,
      borderColor: 1,
      borderRadius: 0,
      paddingLength: 4,
      textColor: 1,
      zOrderIndex: 4,
      isEventCapture: 0,
      content: texts.footer,
    }),
  ]

  const menuObject = buildMenuContainer(input.focusShield)

  return {
    startup: new CreateStartUpPageContainer({
      containerTotalNum: textObject.length,
      textObject,
      menuObject,
    }),
    rebuild: new RebuildPageContainer({
      containerTotalNum: textObject.length,
      textObject,
      menuObject,
    }),
  }
}

export function buildContainerUpgrades(input: HudRenderInput): TextContainerUpgrade[] {
  const texts = buildHudTexts(input)
  return [
    new TextContainerUpgrade({
      containerID: CONTAINER_IDS.HEADER,
      containerName: 'header',
      content: texts.header,
      textColor: 2,
    }),
    new TextContainerUpgrade({
      containerID: CONTAINER_IDS.CARD,
      containerName: 'card',
      content: texts.card,
      textColor: 4,
    }),
    new TextContainerUpgrade({
      containerID: CONTAINER_IDS.ACTIONS,
      containerName: 'actions',
      content: texts.actions,
      textColor: 3,
    }),
    new TextContainerUpgrade({
      containerID: CONTAINER_IDS.FOOTER,
      containerName: 'footer',
      content: texts.footer,
      textColor: input.statusBanner || input.confirmArmed ? 4 : 1,
    }),
  ]
}
