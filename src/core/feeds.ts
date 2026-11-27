import { compressToGlanceable, renderOddsBar, scoreSignalUrgency } from './triage'
import type { LiveFeedPayload, SignalCard } from './types'

function formatCompactUsd(amount: number): string {
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(0)}k`
  return `$${amount.toFixed(0)}`
}

export function buildBaselineWorkSignals(): SignalCard[] {
  const now = new Date().toISOString()
  return [
    {
      id: 'msg-telegram-standup',
      category: 'messaging',
      sourceLabel: 'TELEGRAM',
      title: 'Rohan: Move standup to 4:30 PM IST?',
      summary: 'Team backend deploy finishes at 4:10 PM. Wants quick confirmation before updating calendar.',
      metricLine: 'DM · @rohan · 2m ago',
      urgency: 89,
      timestampIso: now,
      rawDetail: 'Rohan (Telegram): "Hey! Backend migration is taking 20m longer, can we move standup to 4:30 PM IST today?"',
      status: 'pending',
      actions: [
        { id: 'act-yes-430', label: 'Reply: "4:30 works!"', shortLabel: '4:30 WORKS', kind: 'reply', payload: '4:30 PM IST works for me!' },
        { id: 'act-async', label: 'Reply: "Send async update"', shortLabel: 'ASYNC', kind: 'reply', payload: 'Let us do async updates in chat today.' },
        { id: 'act-snooze-15', label: 'Snooze 15m', shortLabel: 'SNOOZE 15M', kind: 'snooze', payload: '15' },
      ],
    },
    {
      id: 'work-pr-fallback',
      category: 'work',
      sourceLabel: 'GITHUB PR',
      title: 'PR #412: Auth rate-limit middleware',
      summary: 'All 14/14 CI checks passed (+82/-19). Waiting on 1 reviewer approval before release.',
      metricLine: 'CI 14/14 ✓ · @maya',
      urgency: 84,
      timestampIso: now,
      rawDetail: 'GitHub Pull Request #412 opened by @maya: Adds token-bucket rate limiter to /api/auth/login. 14/14 checks passed.',
      status: 'pending',
      actions: [
        { id: 'act-approve-pr', label: 'Approve & Merge PR', shortLabel: 'APPROVE PR', kind: 'approve', requiresConfirm: true, payload: 'PR #412' },
        { id: 'act-comment-lgtm', label: 'Comment LGTM', shortLabel: 'LGTM', kind: 'reply', payload: 'LGTM — clean rate-limit bounds.' },
        { id: 'act-defer-pr', label: 'Defer 1h', shortLabel: 'DEFER 1H', kind: 'snooze', payload: '60' },
      ],
    },
    {
      id: 'msg-slack-alert',
      category: 'messaging',
      sourceLabel: 'SLACK #OPS',
      title: 'Worker queue latency 420ms -> 890ms',
      summary: 'Redis connection pool hit 82% on eu-west-1. Auto-scaler ready if spike holds 2m.',
      metricLine: 'P95: 890ms · #ops-alerts',
      urgency: 78,
      timestampIso: now,
      rawDetail: 'Alertbot in #ops-alerts: Redis pool utilization 82%, P95 latency 890ms on eu-west-1.',
      status: 'pending',
      actions: [
        { id: 'act-ack-ops', label: 'Acknowledge Incident', shortLabel: 'ACK ALERT', kind: 'approve', payload: 'Incident acknowledged from G2' },
        { id: 'act-scale', label: 'Trigger +2 Workers', shortLabel: 'SCALE +2', kind: 'approve', requiresConfirm: true, payload: 'Scale +2 workers' },
        { id: 'act-mute', label: 'Mute 30m', shortLabel: 'MUTE 30M', kind: 'snooze', payload: '30' },
      ],
    },
    {
      id: 'msg-digest-low',
      category: 'messaging',
      sourceLabel: 'DIGEST',
      title: 'Weekly Dev Newsletter #198',
      summary: '12 curated links on Rust compilers, WebGPU shaders, and CSS anchor positioning.',
      metricLine: 'LOW PRIORITY · DIGEST',
      urgency: 34,
      timestampIso: now,
      rawDetail: 'Newsletter digest: 12 articles ready to read later.',
      status: 'pending',
      actions: [
        { id: 'act-bookmark', label: 'Save for Tonight', shortLabel: 'SAVE LATER', kind: 'snooze', payload: '240' },
        { id: 'act-dismiss', label: 'Archive', shortLabel: 'ARCHIVE', kind: 'dismiss', payload: 'archived' },
        { id: 'act-watch', label: 'Pin Summary', shortLabel: 'PIN', kind: 'watch', payload: 'pinned' },
      ],
    },
  ]
}

export function buildCardsFromLiveFeeds(payload: LiveFeedPayload): SignalCard[] {
  const cards: SignalCard[] = []
  const now = payload.fetchedAt || new Date().toISOString()

  // Live Hyperliquid perpetuals
  for (const hl of payload.hyperliquid.slice(0, 3)) {
    const sign = hl.changePct >= 0 ? '+' : ''
    const priceStr = hl.markPx >= 100 ? `$${hl.markPx.toLocaleString('en-US', { maximumFractionDigits: 1 })}` : `$${hl.markPx.toFixed(3)}`
    const urgency = scoreSignalUrgency({
      category: 'defi',
      text: `${hl.symbol} mark price funding`,
      base: 64,
      deltaPct: hl.changePct,
      volumeUsd: hl.dayNtlVlm,
    })
    cards.push({
      id: `hl-${hl.symbol}`,
      category: 'defi',
      sourceLabel: 'HYPERLIQUID',
      title: `${hl.symbol}-PERP ${priceStr} (${sign}${hl.changePct.toFixed(2)}%)`,
      summary: `24h Vol ${formatCompactUsd(hl.dayNtlVlm)} · Funding ${hl.fundingPctAnnual >= 0 ? '+' : ''}${hl.fundingPctAnnual.toFixed(1)}% APR.`,
      metricLine: `MARK ${priceStr} · ${sign}${hl.changePct.toFixed(2)}%`,
      urgency,
      timestampIso: now,
      rawDetail: `Hyperliquid live ${hl.symbol}: markPx=${hl.markPx}, prevDayPx=${hl.prevDayPx}, fundingAPR=${hl.fundingPctAnnual.toFixed(2)}%, dayVol=${hl.dayNtlVlm.toFixed(0)}`,
      status: 'pending',
      actions: [
        {
          id: `hl-alert-${hl.symbol}`,
          label: `Set ±2% ${hl.symbol} Alert`,
          shortLabel: `ALERT ±2%`,
          kind: 'alert',
          payload: `${hl.symbol} ±2% alert armed at ${priceStr}`,
        },
        {
          id: `hl-hedge-${hl.symbol}`,
          label: `Paper Hedge ${hl.symbol}`,
          shortLabel: `HEDGE ${hl.symbol}`,
          kind: 'hedge',
          requiresConfirm: true,
          payload: `Paper 1x hedge ${hl.symbol} @ ${priceStr}`,
        },
        {
          id: `hl-snooze-${hl.symbol}`,
          label: 'Snooze 1h',
          shortLabel: 'SNOOZE 1H',
          kind: 'snooze',
          payload: '60',
        },
      ],
    })
  }

  // Live Polymarket prediction markets
  for (const pm of payload.polymarket.slice(0, 3)) {
    const yesCents = pm.yesCents
    const noCents = Math.max(0, 100 - yesCents)
    const bar = renderOddsBar(yesCents, 10)
    const urgency = scoreSignalUrgency({
      category: 'defi',
      text: pm.question,
      base: yesCents >= 10 && yesCents <= 90 ? 74 : 56,
      volumeUsd: pm.volume24hr,
    })
    cards.push({
      id: `pm-${pm.id}`,
      category: 'defi',
      sourceLabel: 'POLYMARKET',
      title: compressToGlanceable(pm.question, 42),
      summary: `YES ${yesCents}¢ / NO ${noCents}¢ · 24h Vol ${formatCompactUsd(pm.volume24hr)}.`,
      metricLine: `[${bar}] YES ${yesCents}¢`,
      urgency,
      timestampIso: now,
      rawDetail: `Polymarket (${pm.slug}): ${pm.question} | YES=${yesCents}¢, NO=${noCents}¢, 24hVol=${formatCompactUsd(pm.volume24hr)}`,
      status: 'pending',
      actions: [
        {
          id: `pm-watch-${pm.id}`,
          label: 'Watch ±5¢ Move',
          shortLabel: 'WATCH ±5¢',
          kind: 'watch',
          payload: `Watching ${compressToGlanceable(pm.question, 24)} @ ${yesCents}¢`,
        },
        {
          id: `pm-yes-${pm.id}`,
          label: `Paper YES @ ${yesCents}¢`,
          shortLabel: `YES ${yesCents}¢`,
          kind: 'hedge',
          requiresConfirm: true,
          payload: `Paper YES @ ${yesCents}¢`,
        },
        {
          id: `pm-dismiss-${pm.id}`,
          label: 'Skip Market',
          shortLabel: 'SKIP',
          kind: 'dismiss',
          payload: 'skipped',
        },
      ],
    })
  }

  // Live GitHub open PRs
  for (const pr of payload.github.slice(0, 2)) {
    cards.push({
      id: `gh-pr-${pr.number}`,
      category: 'work',
      sourceLabel: 'GITHUB LIVE',
      title: compressToGlanceable(`PR #${pr.number}: ${pr.title}`, 42),
      summary: `Opened by @${pr.author}${pr.draft ? ' (Draft)' : ' (Ready for review)'}. Tap to log review.`,
      metricLine: `PR #${pr.number} · @${pr.author}`,
      urgency: pr.draft ? 52 : 76,
      timestampIso: now,
      rawDetail: `GitHub PR #${pr.number} by @${pr.author}: ${pr.title} (${pr.url})`,
      status: 'pending',
      actions: [
        {
          id: `gh-ack-${pr.number}`,
          label: 'Send Review Ping',
          shortLabel: 'PING AUTHOR',
          kind: 'reply',
          payload: `Queued review for PR #${pr.number} (@${pr.author})`,
        },
        {
          id: `gh-approve-${pr.number}`,
          label: 'Approve (Log)',
          shortLabel: 'APPROVE',
          kind: 'approve',
          requiresConfirm: true,
          payload: `Approved PR #${pr.number}`,
        },
        {
          id: `gh-snooze-${pr.number}`,
          label: 'Snooze 1h',
          shortLabel: 'SNOOZE 1H',
          kind: 'snooze',
          payload: '60',
        },
      ],
    })
  }

  return [...cards, ...buildBaselineWorkSignals()]
}
