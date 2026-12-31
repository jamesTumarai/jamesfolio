/**
 * Snapshot & restore all Jamesfolio local planning preferences (Goals scenarios, Risk thresholds/scenarios,
 * Rebalance plans & targets, Watchlist, Net Worth assets/snapshots/targets) as a compact portable sync code
 * for instant PC <-> iPad transfer without any cloud server.
 */

const PLANNING_PREFIXES = [
  'jamesfolio.goals.',
  'jamesfolio.risk.',
  'jamesfolio.rebalance.',
  'jamesfolio.watchlist.',
  'jamesfolio.networth.',
  'emidnote.goal.',
  'emidnote.rebalance.',
] as const;

const CODE_PREFIX = 'JF1:';

function isPlanningKey(key: string): boolean {
  return PLANNING_PREFIXES.some((p) => key.startsWith(p));
}

export function collectPlanningPrefs(): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof localStorage === 'undefined') return out;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k || !isPlanningKey(k)) continue;
    const v = localStorage.getItem(k);
    if (v !== null) out[k] = v;
  }
  return out;
}

export function encodePlanningSyncCode(): { code: string; count: number } {
  const prefs = collectPlanningPrefs();
  const payload = JSON.stringify({ v: 1, exportedAt: new Date().toISOString(), prefs });
  const bytes = new TextEncoder().encode(payload);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return { code: CODE_PREFIX + btoa(bin), count: Object.keys(prefs).length };
}

export function applyPlanningSyncCode(raw: string): { ok: true; count: number } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed.startsWith(CODE_PREFIX)) {
    return { ok: false, error: 'invalid_prefix' };
  }
  try {
    const bin = atob(trimmed.slice(CODE_PREFIX.length));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { v?: number; prefs?: Record<string, unknown> };
    if (parsed?.v !== 1 || !parsed.prefs || typeof parsed.prefs !== 'object') {
      return { ok: false, error: 'invalid_format' };
    }
    let count = 0;
    for (const [k, v] of Object.entries(parsed.prefs)) {
      if (!isPlanningKey(k) || typeof v !== 'string') continue;
      localStorage.setItem(k, v);
      count++;
    }
    return { ok: true, count };
  } catch {
    return { ok: false, error: 'decode_failed' };
  }
}
