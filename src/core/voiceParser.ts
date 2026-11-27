import type { SignalTrack } from './types'

export type VoiceIntent =
  | { type: 'reply'; text: string }
  | { type: 'approve' }
  | { type: 'snooze'; minutes: number }
  | { type: 'alert'; symbol: string; direction: 'above' | 'below'; target: number }
  | { type: 'mode'; track?: SignalTrack; focusShield?: boolean }
  | { type: 'navigate'; direction: 'next' | 'prev' }
  | { type: 'refresh' }
  | { type: 'unknown'; raw: string }

/**
 * Parses natural-language voice commands captured from G2 glasses mic or browser speech
 * into deterministic 1-tap confirmation intents.
 */
export function parseVoiceCommand(transcript: string): VoiceIntent {
  const raw = transcript.replace(/\s+/g, ' ').trim()
  if (!raw) return { type: 'unknown', raw: '' }

  // 1. Mode / Focus switches
  if (/\b(focus\s*(shield|mode)|mute\s*noise|urgent\s*only)\b/i.test(raw)) {
    const off = /\b(off|disable|stop|exit)\b/i.test(raw)
    return { type: 'mode', focusShield: !off }
  }
  if (/\b(crypto|defi|market|polymarket|hyperliquid)\b/i.test(raw) && /\b(mode|show|switch|filter)\b/i.test(raw)) {
    return { type: 'mode', track: 'defi' }
  }
  if (/\b(work|github|pr)\b/i.test(raw) && /\b(mode|show|switch|filter)\b/i.test(raw)) {
    return { type: 'mode', track: 'work' }
  }
  if (/\b(message|messaging|telegram|slack)\b/i.test(raw) && /\b(mode|show|switch|filter)\b/i.test(raw)) {
    return { type: 'mode', track: 'messaging' }
  }
  if (/\b(all\s*signals|show\s*all|reset\s*filter)\b/i.test(raw)) {
    return { type: 'mode', track: 'all', focusShield: false }
  }
  if (/\b(refresh|sync|update\s*feeds?)\b/i.test(raw)) {
    return { type: 'refresh' }
  }

  // 2. Navigation
  if (/^(next|skip|forward)(\s+card)?$/i.test(raw)) {
    return { type: 'navigate', direction: 'next' }
  }
  if (/^(prev|previous|back)(\s+card)?$/i.test(raw)) {
    return { type: 'navigate', direction: 'prev' }
  }

  // 3. Price alert creation: "alert ETH above 2000" / "watch BTC below 58000"
  const alertMatch = raw.match(/(?:alert|watch|notify)\s+([a-z]{2,6})\s+(above|over|below|under)\s+\$?([\d,]+(?:\.\d+)?)/i)
  if (alertMatch) {
    const symbol = alertMatch[1].toUpperCase()
    const direction = /above|over/i.test(alertMatch[2]) ? 'above' : 'below'
    const target = Number(alertMatch[3].replace(/,/g, ''))
    if (Number.isFinite(target) && target > 0) {
      return { type: 'alert', symbol, direction, target }
    }
  }

  // 4. Snooze
  const snoozeMatch = raw.match(/\b(?:snooze|defer|later|remind)\b(?:\s*(?:for)?\s*(\d+)\s*(m|min|mins|minutes|h|hr|hrs|hours)?)?/i)
  if (snoozeMatch) {
    const num = Number(snoozeMatch[1] ?? 30)
    const unit = snoozeMatch[2] ?? 'm'
    const minutes = /^h/i.test(unit) ? num * 60 : num
    return { type: 'snooze', minutes: Math.max(5, minutes) }
  }

  // 5. Approve / confirm
  if (/\b(approve|merge|lgtm|confirm|execute|buy|hedge)\b/i.test(raw)) {
    return { type: 'approve' }
  }

  // 6. Reply / Tell
  const replyMatch = raw.match(/^(?:reply|respond|say|tell\s+[a-z0-9_@]+)\s*(?:that|:)?\s*(.+)$/i)
  if (replyMatch && replyMatch[1].trim()) {
    return { type: 'reply', text: replyMatch[1].trim() }
  }

  return { type: 'reply', text: raw }
}
