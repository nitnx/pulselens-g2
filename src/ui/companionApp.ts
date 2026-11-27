import { EventSourceType, OsEventTypeList } from '@evenrealities/even_hub_sdk'
import type { AppSnapshot, PulseLensController } from '../core/controller'
import type { SignalCategory, SignalTrack } from '../core/types'
import { G2_HEIGHT, G2_WIDTH } from '../glasses/hudLayout'

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

export function mountCompanionApp(root: HTMLElement, controller: PulseLensController): () => void {
  let menuOpen = false
  let activeVoiceInput = ''
  let customTitle = ''
  let customSummary = ''
  let customCat: SignalCategory = 'messaging'

  root.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <div class="brand">
          <div class="brand-dot"></div>
          <div>
            <h1>PulseLens G2</h1>
            <p>Zero-Pull Read-Write Decision HUD · Built on @evenrealities/even_hub_sdk</p>
          </div>
        </div>
        <div class="badge-row" id="status-badges"></div>
      </header>

      <div class="main-grid">
        <section class="panel">
          <div class="panel-header">
            <h2 class="panel-title">Even G2 Waveguide Optical HUD (576×288)</h2>
            <div class="btn-row">
              <button id="btn-sync" class="primary">Sync Live Feeds</button>
              <button id="btn-shield">Focus Shield</button>
              <button id="btn-menu">OS Menu (M)</button>
            </div>
          </div>

          <div class="glasses-frame">
            <div class="hud-canvas" id="hud-canvas"></div>
          </div>

          <div class="hardware-bar">
            <div class="hw-group">
              <div class="hw-label">Right Temple Touchpad</div>
              <div class="btn-row">
                <button id="rt-tap" class="primary">Tap: Act (Space)</button>
                <button id="rt-up">Swipe ↑</button>
                <button id="rt-down">Swipe ↓</button>
                <button id="rt-dtap" class="warn">2x Tap: Exit</button>
              </div>
            </div>

            <div class="hw-group">
              <div class="hw-label">Left Temple / R1 Smart Ring</div>
              <div class="btn-row">
                <button id="lt-tap">L-Tap: Next Action (→)</button>
                <button id="ring-tap" class="primary">R1 Ring: Act</button>
              </div>
            </div>

            <div class="hw-group">
              <div class="hw-label">Push-to-Talk Voice Loop</div>
              <div class="btn-row">
                <button id="voice-toggle">Hold / Toggle Mic (V)</button>
              </div>
            </div>
          </div>

          <div class="voice-box">
            <input id="voice-input" type="text" style="flex:1; min-width:220px" placeholder='Try voice intent: "4:30 works" · "alert ETH above 2000" · "snooze 30m" · "focus mode"' />
            <button id="voice-send" class="primary">Run Voice Intent</button>
            <button class="voice-chip" data-cmd="Tell Rohan 4:30 works">"4:30 works"</button>
            <button class="voice-chip" data-cmd="Alert ETH above 2000">"Alert ETH &gt; 2k"</button>
            <button class="voice-chip" data-cmd="Approve PR">"Approve PR"</button>
          </div>
          <div class="kbd-hint" id="sdk-call-line">SDK: initializing… · Shortcuts: Space=Act, ↑/↓=Card, ←/→=Action, M=Menu, V=Mic</div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <h2 class="panel-title">Triaged Signal Queue</h2>
            <span class="pill" id="queue-count">0 cards</span>
          </div>
          <div class="track-tabs" id="track-tabs"></div>
          <div class="signal-list" id="signal-list"></div>
        </section>
      </div>

      <div class="two-col">
        <section class="panel">
          <div class="panel-header">
            <h2 class="panel-title">Action Execution Receipts (Write Audit)</h2>
            <span class="pill" id="receipt-count">0 executed</span>
          </div>
          <div id="receipts-list" style="max-height:240px; overflow-y:auto;"></div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <h2 class="panel-title">Live Bridges &amp; Signal Injector</h2>
          </div>
          <div class="form-grid" style="margin-bottom:10px;">
            <input id="cfg-repo" type="text" placeholder="GitHub repo (owner/repo)" />
            <input id="cfg-webhook" type="text" placeholder="Optional Discord/Slack Webhook URL" />
            <input id="cfg-tg-token" type="password" placeholder="Optional Telegram Bot Token" />
            <input id="cfg-tg-chat" type="text" placeholder="Optional Telegram Chat ID" />
          </div>
          <div class="btn-row" style="margin-bottom:14px;">
            <button id="cfg-save" class="primary">Save Integrations</button>
          </div>

          <div class="hw-label">Inject Custom Live Ping (Tests Triage + G2 HUD)</div>
          <div class="form-grid">
            <select id="inj-cat">
              <option value="messaging">Messaging (Urgent DM)</option>
              <option value="work">Work (PR / Incident)</option>
              <option value="defi">Crypto &amp; DeFi</option>
            </select>
            <input id="inj-title" type="text" placeholder="Title (e.g. Deploy hotfix #99?)" />
          </div>
          <div class="voice-box">
            <input id="inj-summary" type="text" style="flex:1" placeholder="Details (e.g. Prod API error rate 4.2%, rollback ready)" />
            <button id="inj-submit" class="primary">Push to G2</button>
          </div>
        </section>
      </div>
    </div>
  `

  const elBadges = root.querySelector<HTMLDivElement>('#status-badges')!
  const elCanvas = root.querySelector<HTMLDivElement>('#hud-canvas')!
  const elSdkLine = root.querySelector<HTMLDivElement>('#sdk-call-line')!
  const elTrackTabs = root.querySelector<HTMLDivElement>('#track-tabs')!
  const elSignalList = root.querySelector<HTMLDivElement>('#signal-list')!
  const elQueueCount = root.querySelector<HTMLSpanElement>('#queue-count')!
  const elReceiptsList = root.querySelector<HTMLDivElement>('#receipts-list')!
  const elReceiptCount = root.querySelector<HTMLSpanElement>('#receipt-count')!
  const btnShield = root.querySelector<HTMLButtonElement>('#btn-shield')!
  const btnVoice = root.querySelector<HTMLButtonElement>('#voice-toggle')!
  const inpVoice = root.querySelector<HTMLInputElement>('#voice-input')!

  const inpRepo = root.querySelector<HTMLInputElement>('#cfg-repo')!
  const inpWebhook = root.querySelector<HTMLInputElement>('#cfg-webhook')!
  const inpTgToken = root.querySelector<HTMLInputElement>('#cfg-tg-token')!
  const inpTgChat = root.querySelector<HTMLInputElement>('#cfg-tg-chat')!

  const initialSnap = controller.getSnapshot()
  inpRepo.value = initialSnap.settings.githubRepo
  inpWebhook.value = initialSnap.settings.webhookUrl
  inpTgToken.value = initialSnap.settings.telegramBotToken
  inpTgChat.value = initialSnap.settings.telegramChatId

  function renderHud(snap: AppSnapshot): void {
    const hud = controller.bridge.getState()
    const hostPill =
      hud.hostMode === 'evenhub-native'
        ? '<span class="pill live">EVEN HUB NATIVE BRIDGE</span>'
        : '<span class="pill live">OPTICAL G2 EMULATOR</span>'
    const pmPill = `<span class="pill ${snap.sources.polymarket === 'live' ? 'live' : ''}">Polymarket: ${snap.sources.polymarket}</span>`
    const hlPill = `<span class="pill ${snap.sources.hyperliquid === 'live' ? 'live' : ''}">Hyperliquid: ${snap.sources.hyperliquid}</span>`
    const ghPill = `<span class="pill ${snap.sources.github === 'live' ? 'live' : ''}">GitHub: ${snap.sources.github}</span>`
    const shieldPill = snap.focusShield ? '<span class="pill warn">FOCUS SHIELD ON</span>' : ''
    elBadges.innerHTML = [hostPill, pmPill, hlPill, ghPill, shieldPill].join('')

    btnShield.className = snap.focusShield ? 'active' : ''
    btnShield.textContent = snap.focusShield ? 'Focus Shield: ON' : 'Focus Shield'
    btnVoice.className = snap.listeningVoice ? 'active' : ''
    btnVoice.textContent = snap.listeningVoice ? '● Mic Live (Tap to Finish)' : 'Hold / Toggle Mic (V)'

    // Render exact 576x288 containers proportionally
    const boxesHtml = hud.boxes
      .sort((a, b) => a.zOrderIndex - b.zOrderIndex)
      .map(box => {
        const left = (box.xPosition / G2_WIDTH) * 100
        const top = (box.yPosition / G2_HEIGHT) * 100
        const width = (box.width / G2_WIDTH) * 100
        const height = (box.height / G2_HEIGHT) * 100
        const brightness = Math.max(1, Math.min(4, box.textColor || 4))
        const fontSize = box.containerName === 'card' ? 'clamp(11px, 1.4vw, 15px)' : 'clamp(9px, 1.05vw, 12px)'
        return `<div class="hud-box hud-b-${brightness}" style="
          left:${left}%; top:${top}%; width:${width}%; height:${height}%;
          border:${box.borderWidth}px solid; border-radius:${box.borderRadius}px;
          padding:${Math.max(3, box.paddingLength)}px 10px; z-index:${box.zOrderIndex}; font-size:${fontSize};
        ">${escapeHtml(box.content)}</div>`
      })
      .join('')

    const menuHtml = menuOpen
      ? `<div class="hud-menu-drawer">
          <div style="font-size:10px;color:#849c8e;margin-bottom:4px;font-family:var(--font-mono)">G2 OS CONTEXT MENU</div>
          ${hud.menuItems
            .map(m => `<button class="hud-menu-item" data-menu-id="${m.itemID}">${m.itemID}. ${escapeHtml(m.itemName)}</button>`)
            .join('')}
        </div>`
      : ''

    elCanvas.innerHTML = boxesHtml + menuHtml
    elSdkLine.textContent = `SDK: ${hud.lastSdkCall}${hud.exited ? ' [EXIT PROMPT TRIGGERED]' : ''} · Shortcuts: Space=Act, ↑/↓=Card, →=Action, M=Menu, V=Mic`

    elCanvas.querySelectorAll<HTMLButtonElement>('.hud-menu-item').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.menuId)
        menuOpen = false
        controller.bridge.emitSimulatedMenuClick(id)
      })
    })
  }

  function renderQueue(snap: AppSnapshot): void {
    const tracks: Array<[SignalTrack, string]> = [
      ['all', 'All'],
      ['work', 'Work & PRs'],
      ['messaging', 'Messaging'],
      ['defi', 'Crypto & DeFi'],
    ]
    elTrackTabs.innerHTML = tracks
      .map(
        ([t, label]) =>
          `<button class="${snap.track === t ? 'active' : ''}" data-track="${t}">${label}</button>`,
      )
      .join('')
    elTrackTabs.querySelectorAll<HTMLButtonElement>('button').forEach(btn => {
      btn.addEventListener('click', () => controller.setTrack(btn.dataset.track as SignalTrack))
    })

    elQueueCount.textContent = `${snap.visibleCards.length} shown${snap.mutedCount > 0 ? ` · ${snap.mutedCount} muted` : ''}`
    elSignalList.innerHTML = snap.visibleCards
      .map((card, idx) => {
        const isCurrent = snap.currentCard?.id === card.id
        return `
          <div class="signal-card ${isCurrent ? 'selected' : ''} ${card.status !== 'pending' ? 'acted' : ''}" data-idx="${idx}">
            <div class="signal-meta">
              <span>${escapeHtml(card.sourceLabel)} · URG ${card.urgency}</span>
              <span>${card.status === 'pending' ? 'READY' : card.status.toUpperCase()}</span>
            </div>
            <div class="signal-title">${escapeHtml(card.title)}</div>
            <div class="signal-sub">${escapeHtml(card.metricLine)}</div>
          </div>
        `
      })
      .join('')

    elSignalList.querySelectorAll<HTMLDivElement>('.signal-card').forEach(el => {
      el.addEventListener('click', () => controller.selectCard(Number(el.dataset.idx)))
    })
  }

  function renderReceipts(snap: AppSnapshot): void {
    elReceiptCount.textContent = `${snap.receipts.length} executed`
    if (snap.receipts.length === 0) {
      elReceiptsList.innerHTML =
        '<div style="color:var(--muted);font-size:12px;">Tap Right Temple, R1 Ring, or run a Voice Intent to see live Read→Write execution receipts here.</div>'
      return
    }
    elReceiptsList.innerHTML = snap.receipts
      .map(
        r => `
        <div class="receipt-item ${r.ok ? '' : 'fail'}">
          <div style="display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:11px;color:var(--muted)">
            <span>${escapeHtml(r.via)} → ${escapeHtml(r.delivery.toUpperCase())}</span>
            <span>${r.latencyMs}ms</span>
          </div>
          <div style="font-weight:600;margin:2px 0">${escapeHtml(r.actionLabel)}</div>
          <div style="color:var(--muted)">${escapeHtml(r.cardTitle)} · ${escapeHtml(r.detail)}</div>
        </div>
      `,
      )
      .join('')
  }

  const unsubCtrl = controller.subscribe(snap => {
    renderHud(snap)
    renderQueue(snap)
    renderReceipts(snap)
  })
  const unsubHud = controller.bridge.onHudChange(() => renderHud(controller.getSnapshot()))

  // Wire buttons
  root.querySelector('#btn-sync')!.addEventListener('click', () => void controller.syncLiveFeeds())
  btnShield.addEventListener('click', () => controller.toggleFocusShield())
  root.querySelector('#btn-menu')!.addEventListener('click', () => {
    menuOpen = !menuOpen
    renderHud(controller.getSnapshot())
  })

  root.querySelector('#rt-tap')!.addEventListener('click', () =>
    controller.bridge.emitSimulatedSysEvent(OsEventTypeList.CLICK_EVENT, EventSourceType.TOUCH_EVENT_FROM_GLASSES_R),
  )
  root.querySelector('#rt-up')!.addEventListener('click', () =>
    controller.bridge.emitSimulatedTextScroll('top'),
  )
  root.querySelector('#rt-down')!.addEventListener('click', () =>
    controller.bridge.emitSimulatedTextScroll('bottom'),
  )
  root.querySelector('#rt-dtap')!.addEventListener('click', () =>
    controller.bridge.emitSimulatedSysEvent(OsEventTypeList.DOUBLE_CLICK_EVENT, EventSourceType.TOUCH_EVENT_FROM_GLASSES_R),
  )
  root.querySelector('#lt-tap')!.addEventListener('click', () =>
    controller.bridge.emitSimulatedSysEvent(OsEventTypeList.CLICK_EVENT, EventSourceType.TOUCH_EVENT_FROM_GLASSES_L),
  )
  root.querySelector('#ring-tap')!.addEventListener('click', () =>
    controller.bridge.emitSimulatedSysEvent(OsEventTypeList.CLICK_EVENT, EventSourceType.TOUCH_EVENT_FROM_RING),
  )

  btnVoice.addEventListener('click', () => {
    const snap = controller.getSnapshot()
    if (snap.listeningVoice) {
      controller.bridge.emitSimulatedSysEvent(OsEventTypeList.LONG_PRESS_RELEASE_EVENT, EventSourceType.TOUCH_EVENT_FROM_GLASSES_R)
    } else {
      controller.bridge.emitSimulatedSysEvent(OsEventTypeList.LONG_PRESS_EVENT, EventSourceType.TOUCH_EVENT_FROM_GLASSES_R)
    }
  })

  inpVoice.addEventListener('input', () => {
    activeVoiceInput = inpVoice.value
  })
  root.querySelector('#voice-send')!.addEventListener('click', () => {
    const cmd = activeVoiceInput.trim() || inpVoice.value.trim()
    if (!cmd) return
    inpVoice.value = ''
    activeVoiceInput = ''
    void controller.submitSimulatedVoice(cmd)
  })
  root.querySelectorAll<HTMLButtonElement>('.voice-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const cmd = btn.dataset.cmd ?? ''
      if (cmd) void controller.submitSimulatedVoice(cmd)
    })
  })

  root.querySelector('#cfg-save')!.addEventListener('click', () => {
    controller.updateSettings({
      githubRepo: inpRepo.value.trim() || 'even-realities/evenhub-templates',
      webhookUrl: inpWebhook.value.trim(),
      telegramBotToken: inpTgToken.value.trim(),
      telegramChatId: inpTgChat.value.trim(),
    })
    void controller.syncLiveFeeds()
  })

  const selCat = root.querySelector<HTMLSelectElement>('#inj-cat')!
  const inpInjTitle = root.querySelector<HTMLInputElement>('#inj-title')!
  const inpInjSummary = root.querySelector<HTMLInputElement>('#inj-summary')!
  selCat.addEventListener('change', () => {
    customCat = selCat.value as SignalCategory
  })
  inpInjTitle.addEventListener('input', () => {
    customTitle = inpInjTitle.value
  })
  inpInjSummary.addEventListener('input', () => {
    customSummary = inpInjSummary.value
  })
  root.querySelector('#inj-submit')!.addEventListener('click', () => {
    const title = customTitle.trim() || inpInjTitle.value.trim()
    const summary = customSummary.trim() || inpInjSummary.value.trim()
    if (!title) return
    controller.injectCustomSignal({
      category: customCat,
      sourceLabel: customCat === 'defi' ? 'DEFI PING' : customCat === 'work' ? 'WORK PING' : 'TELEGRAM DM',
      title,
      summary: summary || 'Urgent ping pushed from Companion Bridge.',
      metricLine: `${customCat.toUpperCase()} · JUST NOW`,
    })
    inpInjTitle.value = ''
    inpInjSummary.value = ''
    customTitle = ''
    customSummary = ''
  })

  const onKeyDown = (ev: KeyboardEvent): void => {
    const tag = (ev.target as HTMLElement | null)?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
    if (ev.code === 'Space') {
      ev.preventDefault()
      controller.bridge.emitSimulatedSysEvent(OsEventTypeList.CLICK_EVENT, EventSourceType.TOUCH_EVENT_FROM_GLASSES_R)
    } else if (ev.key === 'ArrowDown') {
      ev.preventDefault()
      controller.bridge.emitSimulatedTextScroll('bottom')
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault()
      controller.bridge.emitSimulatedTextScroll('top')
    } else if (ev.key === 'ArrowRight') {
      ev.preventDefault()
      controller.bridge.emitSimulatedSysEvent(OsEventTypeList.CLICK_EVENT, EventSourceType.TOUCH_EVENT_FROM_GLASSES_L)
    } else if (ev.key.toLowerCase() === 'm') {
      menuOpen = !menuOpen
      renderHud(controller.getSnapshot())
    } else if (ev.key.toLowerCase() === 'v') {
      btnVoice.click()
    }
  }
  window.addEventListener('keydown', onKeyDown)

  return () => {
    window.removeEventListener('keydown', onKeyDown)
    unsubCtrl()
    unsubHud()
  }
}
