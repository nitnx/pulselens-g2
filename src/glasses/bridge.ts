import {
  CreateStartUpPageContainer,
  EvenAppBridge,
  EventSourceType,
  MenuContainerProperty,
  OsEventTypeList,
  RebuildPageContainer,
  TextContainerProperty,
  TextContainerUpgrade,
  evenHubEventFromJson,
  formatEvenHubPageContainerValidationError,
  validateEvenHubPageContainer,
  waitForEvenAppBridge,
  type AudioInputSource,
  type EvenHubEvent,
} from '@evenrealities/even_hub_sdk'

export interface MirroredTextBox {
  containerID: number
  containerName: string
  xPosition: number
  yPosition: number
  width: number
  height: number
  borderWidth: number
  borderColor: number
  borderRadius: number
  paddingLength: number
  textColor: number
  zOrderIndex: number
  content: string
}

export interface MirroredMenuItem {
  itemID: number
  itemName: string
}

export interface MirroredHudState {
  hostMode: 'evenhub-native' | 'browser-emulator'
  initialized: boolean
  micActive: boolean
  exited: boolean
  boxes: MirroredTextBox[]
  menuItems: MirroredMenuItem[]
  lastSdkCall: string
}

type HudListener = (state: MirroredHudState) => void

function hasNativeFlutterHost(): boolean {
  if (typeof window === 'undefined') return false
  const win = window as unknown as { flutter_inappwebview?: { callHandler?: unknown } }
  return Boolean(win.flutter_inappwebview && typeof win.flutter_inappwebview.callHandler === 'function')
}

function toMirroredBox(prop: TextContainerProperty): MirroredTextBox {
  return {
    containerID: prop.containerID ?? 0,
    containerName: prop.containerName ?? '',
    xPosition: prop.xPosition ?? 0,
    yPosition: prop.yPosition ?? 0,
    width: prop.width ?? 0,
    height: prop.height ?? 0,
    borderWidth: prop.borderWidth ?? 0,
    borderColor: prop.borderColor ?? 0,
    borderRadius: prop.borderRadius ?? 0,
    paddingLength: prop.paddingLength ?? 0,
    textColor: prop.textColor ?? 4,
    zOrderIndex: prop.zOrderIndex ?? 0,
    content: prop.content ?? '',
  }
}

function toMirroredMenu(menu?: MenuContainerProperty): MirroredMenuItem[] {
  if (!menu?.menuItems) return []
  return menu.menuItems
    .filter(item => typeof item.itemID === 'number' && typeof item.itemName === 'string')
    .map(item => ({ itemID: item.itemID!, itemName: item.itemName! }))
}

/**
 * Dual-mode adapter over `@evenrealities/even_hub_sdk`:
 * - Inside Even Hub App or `@evenrealities/evenhub-simulator`, forwards all container
 *   and audio commands through `EvenAppBridge`.
 * - In standalone browsers, validates every SDK payload identically and mirrors the
 *   576x288 layout to the Companion Optical G2 Preview.
 */
export class EvenBridgeAdapter {
  private bridge: EvenAppBridge | null = null
  private localListeners = new Set<(event: EvenHubEvent) => void>()
  private hudListeners = new Set<HudListener>()
  private state: MirroredHudState = {
    hostMode: hasNativeFlutterHost() ? 'evenhub-native' : 'browser-emulator',
    initialized: false,
    micActive: false,
    exited: false,
    boxes: [],
    menuItems: [],
    lastSdkCall: 'idle',
  }

  async connect(): Promise<EvenBridgeAdapter> {
    if (typeof window === 'undefined') return this
    const native = hasNativeFlutterHost()
    this.state.hostMode = native ? 'evenhub-native' : 'browser-emulator'

    try {
      const bridgePromise = waitForEvenAppBridge()
      if (native) {
        this.bridge = await bridgePromise
      } else {
        this.bridge = await Promise.race([
          bridgePromise,
          new Promise<EvenAppBridge | null>(resolve => setTimeout(() => resolve(null), 220)),
        ])
      }
    } catch {
      this.bridge = null
    }
    this.notifyHud()
    return this
  }

  getState(): MirroredHudState {
    return {
      ...this.state,
      boxes: this.state.boxes.map(b => ({ ...b })),
      menuItems: this.state.menuItems.map(m => ({ ...m })),
    }
  }

  onHudChange(listener: HudListener): () => void {
    this.hudListeners.add(listener)
    listener(this.getState())
    return () => this.hudListeners.delete(listener)
  }

  private notifyHud(): void {
    const snap = this.getState()
    for (const fn of this.hudListeners) fn(snap)
  }

  async createStartUpPageContainer(page: CreateStartUpPageContainer): Promise<number> {
    const validation = validateEvenHubPageContainer(page)
    if (!validation.valid) {
      throw new Error(formatEvenHubPageContainerValidationError(validation))
    }

    this.state.boxes = (page.textObject ?? []).map(toMirroredBox)
    this.state.menuItems = toMirroredMenu(page.menuObject)
    this.state.initialized = true
    this.state.exited = false
    this.state.lastSdkCall = `createStartUpPageContainer(${this.state.boxes.length} containers)`
    this.notifyHud()

    if (this.bridge && this.state.hostMode === 'evenhub-native') {
      return await this.bridge.createStartUpPageContainer(page)
    }
    return 0
  }

  async rebuildPageContainer(page: RebuildPageContainer): Promise<boolean> {
    const validation = validateEvenHubPageContainer(page)
    if (!validation.valid) {
      throw new Error(formatEvenHubPageContainerValidationError(validation))
    }

    this.state.boxes = (page.textObject ?? []).map(toMirroredBox)
    this.state.menuItems = toMirroredMenu(page.menuObject)
    this.state.exited = false
    this.state.lastSdkCall = `rebuildPageContainer(${this.state.boxes.length} containers)`
    this.notifyHud()

    if (this.bridge && this.state.hostMode === 'evenhub-native') {
      return await this.bridge.rebuildPageContainer(page)
    }
    return true
  }

  async textContainerUpgrade(upgrade: TextContainerUpgrade): Promise<boolean> {
    const target = this.state.boxes.find(b => b.containerID === upgrade.containerID)
    if (target) {
      if (typeof upgrade.content === 'string') target.content = upgrade.content
      if (typeof upgrade.textColor === 'number') target.textColor = upgrade.textColor
    }
    this.state.lastSdkCall = `textContainerUpgrade(#${upgrade.containerID} ${upgrade.containerName ?? ''})`
    this.notifyHud()

    if (this.bridge && this.state.hostMode === 'evenhub-native') {
      return await this.bridge.textContainerUpgrade(upgrade)
    }
    return true
  }

  async audioControl(isOpen: boolean, source?: AudioInputSource): Promise<boolean> {
    this.state.micActive = isOpen
    this.state.lastSdkCall = `audioControl(${isOpen ? 'ON' : 'OFF'})`
    this.notifyHud()

    if (this.bridge && this.state.hostMode === 'evenhub-native') {
      return await this.bridge.audioControl(isOpen, source)
    }
    return true
  }

  async shutDownPageContainer(exitMode = 1): Promise<boolean> {
    this.state.exited = true
    this.state.micActive = false
    this.state.lastSdkCall = `shutDownPageContainer(${exitMode})`
    this.notifyHud()

    if (this.bridge && this.state.hostMode === 'evenhub-native') {
      return await this.bridge.shutDownPageContainer(exitMode)
    }
    return true
  }

  onEvenHubEvent(callback: (event: EvenHubEvent) => void): () => void {
    this.localListeners.add(callback)
    const unsubNative = this.bridge ? this.bridge.onEvenHubEvent(callback) : () => {}
    return () => {
      this.localListeners.delete(callback)
      unsubNative()
    }
  }

  /** Injects an SDK-compliant EvenHubEvent (used by Companion Temple/Ring controls & tests). */
  emitSimulatedSysEvent(eventType: OsEventTypeList, eventSource: EventSourceType): void {
    // Replicate protobuf omission of CLICK_EVENT (0) to continuously test our zero-value guard!
    const rawPayload =
      eventType === OsEventTypeList.CLICK_EVENT
        ? { type: 'sysEvent', jsonData: { eventSource } }
        : { type: 'sysEvent', jsonData: { eventType, eventSource } }
    const parsed = evenHubEventFromJson(rawPayload)
    for (const fn of this.localListeners) fn(parsed)
  }

  emitSimulatedTextScroll(direction: 'top' | 'bottom', containerID = 2, containerName = 'card'): void {
    const eventType =
      direction === 'top' ? OsEventTypeList.SCROLL_TOP_EVENT : OsEventTypeList.SCROLL_BOTTOM_EVENT
    const parsed = evenHubEventFromJson({
      type: 'textEvent',
      jsonData: { containerID, containerName, eventType },
    })
    for (const fn of this.localListeners) fn(parsed)
  }

  emitSimulatedMenuClick(itemID: number): void {
    const parsed = evenHubEventFromJson({
      type: 'menuItemClickEvent',
      jsonData: { itemID },
    })
    for (const fn of this.localListeners) fn(parsed)
  }
}
