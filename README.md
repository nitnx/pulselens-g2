# PulseLens G2 — Zero-Pull Decision HUD for Even Realities G2 + R1 Ring

> **Built for:** [Heads Up: Even Realities Hackathon](https://dorahacks.io/hackathon/even-realities) (DoraHacks)  
> **Tracks:** **AI Assistants & Work** (Primary) + **Crypto & DeFi / Messaging** (Cross-Track Bridge)

**PulseLens G2** turns noisy work messages, GitHub PRs, Hyperliquid perpetual moves, and Polymarket odds into **one ultra-glanceable Decision Card at a time** on the Even G2 `576×288` waveguide display — letting you **act in under 3 seconds** via Temple Tap, R1 Smart Ring, OS Menu, or Push-to-Talk Voice without pulling out your phone.

---

## Why It Wins the G2 Rubric

1. **True Read → Write Loop (Zero Phone Pull):**
   - **Read:** AI/rule triage compresses raw notifications, PRs, Polymarket probabilities, and Hyperliquid funding/mark prices into ≤104-char 3-line cards ranked by urgency (`0–99`).
   - **Write:** Single-tap Right Temple or R1 Ring to execute contextual actions (*Reply via Telegram*, *Send Webhook*, *Approve PR*, *Arm Price Alert*, *Paper Hedge*, *Snooze*). High-impact actions use a **Tap-Again-to-Confirm** safety gate.
2. **Built on Official `@evenrealities/even_hub_sdk` (`0.0.16`):**
   - Multi-container `576×288` layout (`CreateStartUpPageContainer`, `RebuildPageContainer`, `TextContainerUpgrade`, `validateEvenHubPageContainer`).
   - Uses `textColor` (`1–4`) phosphor brightness hierarchy, `zOrderIndex` stacking, native `MenuContainerProperty`, `audioControl`, `EventSourceType` (`TOUCH_EVENT_FROM_RING`, `TOUCH_EVENT_FROM_GLASSES_L`, `TOUCH_EVENT_FROM_GLASSES_R`), and protobuf-safe `CLICK_EVENT === 0` routing.
3. **Live Real-World Data (Zero API Keys Required):**
   - **Polymarket Gamma API** (`gamma-api.polymarket.com`) — live active prediction market odds & 24h volume.
   - **Hyperliquid Info API** (`api.hyperliquid.xyz/info`) — live BTC/ETH/SOL mark prices, 24h delta, annualized funding rates.
   - **GitHub Public API** — live open Pull Requests for any configured `owner/repo`.
   - **Optional Real Outbound Bridges:** Plug in a Telegram Bot Token + Chat ID or Discord/Slack Webhook URL in the Companion UI so G2 taps deliver **real messages**.
4. **Runs Both in Official `@evenrealities/evenhub-simulator` & Standalone Chrome:**
   - When `EvenAppBridge` detects the Flutter host (`evenhub-simulator` or Even Hub Mobile App), it drives the real glasses/simulator display.
   - In any desktop browser, an optical `576×288` phosphor-green HUD emulator mirrors every SDK container call live with clickable Temple/R1 Ring/Voice controls.

---

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:5173` in Chrome/Firefox, **or** launch inside the official Even Hub Simulator:

```bash
npm run simulate
```

### Controls (Simulator & Browser Emulator)

| Hardware Input | Keyboard Shortcut | Action |
| :--- | :--- | :--- |
| **Right Temple Tap / R1 Ring Tap** | `Space` | Execute highlighted Write Action (or confirm armed action) |
| **Swipe Up / Down** | `↑` / `↓` | Previous / Next high-signal card |
| **Left Temple Tap** | `→` | Cycle between the card's 3 Write Actions |
| **Hold Right Temple** | `V` | Push-to-Talk Voice Command (`audioControl` + Speech API) |
| **OS Context Menu** | `M` | Switch track (`All`, `Work`, `Messaging`, `Crypto & DeFi`), toggle Focus Shield, Sync |
| **Double-Tap Temple** | — | Exit confirmation (`shutDownPageContainer(1)`) |

---

## Testing & Verification

```bash
npm test
npm run build
```
