# DoraHacks Submission Checklist — Heads Up: Even Realities Hackathon

- **Hackathon:** Heads Up: Even Realities Hackathon (`https://dorahacks.io/hackathon/even-realities`)
- **Deadline:** **November 29, 2026 @ 11:59 PM UTC-8** (**November 30, 2026 @ 1:29 PM IST**)
- **Primary Track:** `AI Assistants & Work`
- **Secondary Track:** `Crypto & DeFi` *(also bridges `Messaging & News`)*

---

## Copy-Paste DoraHacks Project Description

### Project Name
**PulseLens G2 — Zero-Pull Read-Write Decision HUD**

### One-Liner
One glance. One tap. Act on live Slack/Telegram pings, GitHub PRs, Polymarket odds, and Hyperliquid moves in 3 seconds from Even G2 + R1 Ring — without pulling out your phone.

### Problem
Smart glasses fail when they mirror a noisy phone notification drawer onto your face. You don't want 40 unread messages or a cramped trading chart in your field of view — you want the **single highest-signal item** right now, and a **1-tap or voice way to act on it immediately**.

### How PulseLens G2 Works (Read → Write Loop)
1. **Signal Triage Engine (Read):** Aggregates live **Hyperliquid** perpetuals (`markPx`, 24h delta, annualized funding), **Polymarket** active markets (YES/NO odds + 24h volume), **GitHub** open PRs, and **Telegram/Slack** pings. Scores urgency (`0–99`), enables **Focus Shield** to mute low-priority noise, and compresses each item to a glanceable 3-line card on the `576×288` Even G2 display.
2. **Instant Physical + Voice Actions (Write):**
   - **Right Temple / R1 Ring Tap:** Executes the selected contextual action (reply via Telegram Bot API, fire Discord/Slack webhook, approve PR with 2-tap safety confirmation, arm a price alert, or snooze).
   - **Left Temple Tap:** Cycles through 3 context-aware Write actions per card.
   - **Long-Press Push-to-Talk:** Activates `bridge.audioControl(true)` + voice intent parser (`"Tell Rohan 4:30 works"`, `"Alert ETH above 2000"`, `"Enable Focus Shield"`, `"Snooze 30m"`).
   - **Native OS Menu (`MenuContainerProperty`):** Instant track switching and Focus Shield toggling.

### Tech Stack
- **Even Realities SDK:** `@evenrealities/even_hub_sdk@0.0.16` (`CreateStartUpPageContainer`, `RebuildPageContainer`, `TextContainerUpgrade`, `MenuContainerProperty`, `validateEvenHubPageContainer`, `audioControl`, `EventSourceType`, `OsEventTypeList`)
- **Frontend & Optical Emulator:** TypeScript + Vite (`576×288` 4-level brightness HUD mirror)
- **Live Data Proxy:** Vite Server Middleware fetching live Polymarket Gamma API, Hyperliquid Info API, GitHub REST API, and Telegram Bot API
- **Testing:** Vitest unit & SDK-compliance test suite

---

## 90-Second Demo Video Script (Record with Screen Recorder!)

1. **0:00 – 0:15 (Hook & Live HUD):** Open `http://localhost:5173` (or `npm run simulate` side-by-side with the browser!). Show the live badges (`Polymarket: live`, `Hyperliquid: live`, `GitHub: live`) and explain: *"PulseLens G2 surfaces ONE high-signal card at a time on the 576×288 G2 lens."*
2. **0:15 – 0:35 (Messaging Read → Write):** On the Telegram standup card (`Rohan: Move standup to 4:30 PM IST?`), press **Tap: Act (`Space`)** or **R1 Ring: Act**. Point out the instant HUD confirmation (`✓ DONE · 4:30 WORKS`) and the Action Execution Receipt below.
3. **0:35 – 0:55 (Safety Confirm Gate on GitHub PR):** Swipe ↓ to a GitHub PR card, tap **Tap: Act** once → show the HUD arming `▸ [CONFIRM APPROVE PR!]`, then tap again to confirm!
4. **0:55 – 1:15 (Live Crypto/DeFi + Focus Shield):** Open **OS Menu (`M`)** → switch to **Crypto & DeFi**, show live Hyperliquid BTC/ETH & Polymarket odds bar `[██████░░░░]`. Toggle **Focus Shield** to mute low-priority digests.
5. **1:15 – 1:30 (Voice Intent Write Loop):** Click `"Alert ETH > 2k"` or hold **Mic (`V`)** and speak `"Tell Rohan 4:30 works"` → show instant card creation / reply receipt.

---

## Pre-Submission Steps for You
1. Push `/home/nitin/IDEs/Hackathons/pulselens-g2` to a public GitHub repo (`git init && git add . && git commit -m "feat: PulseLens G2"`).
2. Record the 60–90s screen demo video showing `npm run dev` (and/or `npm run simulate`).
3. Submit on [DoraHacks — Heads Up: Even Realities Hackathon](https://dorahacks.io/hackathon/even-realities) before **Nov 30, 2026 @ 1:29 PM IST** selecting tracks **AI Assistants & Work** + **Crypto & DeFi**.
