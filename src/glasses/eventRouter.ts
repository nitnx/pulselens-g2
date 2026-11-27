import { EventSourceType, OsEventTypeList, type EvenHubEvent } from '@evenrealities/even_hub_sdk'
import type { InputSourceLabel } from '../core/types'

/**
 * Reads `eventType` inside an envelope presence check.
 *
 * CRITICAL SDK RULE: `OsEventTypeList.CLICK_EVENT === 0`, and protobuf omits zero-value
 * fields on the wire. A single tap arrives with `eventType === undefined` inside `sysEvent`.
 * Checking `event.sysEvent?.eventType ?? CLICK_EVENT` outside an envelope guard would
 * misclassify audio/scroll/exit events as taps.
 */
export function eventTypeOf(envelope?: { eventType?: OsEventTypeList }): OsEventTypeList | null {
  if (!envelope) return null
  return envelope.eventType ?? OsEventTypeList.CLICK_EVENT
}

export function describeEventSource(source?: EventSourceType): InputSourceLabel {
  switch (source) {
    case EventSourceType.TOUCH_EVENT_FROM_RING:
      return 'R1 Ring'
    case EventSourceType.TOUCH_EVENT_FROM_GLASSES_L:
      return 'Left Temple'
    case EventSourceType.TOUCH_EVENT_FROM_GLASSES_R:
    default:
      return 'Right Temple'
  }
}

export interface RouterHandlers {
  onExecuteOrConfirm: (via: InputSourceLabel) => void
  onCycleAction: (via: InputSourceLabel) => void
  onNextCard: () => void
  onPrevCard: () => void
  onVoiceStart: (via: InputSourceLabel) => void
  onVoiceStop: (via: InputSourceLabel) => void
  onDoubleTapExit: () => void
  onMenuSelect: (itemID: number) => void
  onAudioPcm: (pcm: Uint8Array) => void
  onSystemExit: () => void
}

/**
 * Routes official EvenHubEvent envelopes following SDK event ordering:
 * 1. Audio frames -> `onAudioPcm`
 * 2. Menu item click -> `onMenuSelect`
 * 3. `DOUBLE_CLICK_EVENT` (checked BEFORE `CLICK_EVENT`) -> `onDoubleTapExit`
 * 4. `LONG_PRESS_EVENT` / `LONG_PRESS_RELEASE_EVENT` -> Push-to-talk Voice loop
 * 5. `SCROLL_TOP_EVENT` / `SCROLL_BOTTOM_EVENT` -> Card navigation
 * 6. `CLICK_EVENT` -> Left Temple cycles Write Action; Right Temple / R1 Ring executes Write Action
 */
export function routeEvenHubEvent(event: EvenHubEvent, handlers: RouterHandlers): void {
  if (event.audioEvent?.audioPcm) {
    handlers.onAudioPcm(event.audioEvent.audioPcm)
  }

  if (typeof event.menuItemClickEvent?.itemID === 'number') {
    handlers.onMenuSelect(event.menuItemClickEvent.itemID)
    return
  }

  const sysType = eventTypeOf(event.sysEvent)
  const textType = eventTypeOf(event.textEvent)

  if (sysType === OsEventTypeList.SYSTEM_EXIT_EVENT || sysType === OsEventTypeList.ABNORMAL_EXIT_EVENT) {
    handlers.onSystemExit()
    return
  }

  if (sysType === OsEventTypeList.DOUBLE_CLICK_EVENT || textType === OsEventTypeList.DOUBLE_CLICK_EVENT) {
    handlers.onDoubleTapExit()
    return
  }

  const via = describeEventSource(event.sysEvent?.eventSource)

  if (sysType === OsEventTypeList.LONG_PRESS_EVENT) {
    handlers.onVoiceStart(via)
    return
  }
  if (sysType === OsEventTypeList.LONG_PRESS_RELEASE_EVENT) {
    handlers.onVoiceStop(via)
    return
  }

  if (textType === OsEventTypeList.SCROLL_TOP_EVENT || sysType === OsEventTypeList.SCROLL_TOP_EVENT) {
    handlers.onPrevCard()
    return
  }
  if (textType === OsEventTypeList.SCROLL_BOTTOM_EVENT || sysType === OsEventTypeList.SCROLL_BOTTOM_EVENT) {
    handlers.onNextCard()
    return
  }

  if (sysType === OsEventTypeList.CLICK_EVENT || textType === OsEventTypeList.CLICK_EVENT) {
    if (event.sysEvent?.eventSource === EventSourceType.TOUCH_EVENT_FROM_GLASSES_L) {
      handlers.onCycleAction(via)
    } else {
      handlers.onExecuteOrConfirm(via)
    }
  }
}
