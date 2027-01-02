import { useEffect, useState } from 'react';
import { alpacaReady, refreshAlpaca } from '@/features/experimental/alpaca';
import { PriceError } from '@/features/experimental/twelveData';

export const LIVE_MS = 15_000;
export const IDLE_MS = 60_000;
export const HOLD_MS = 300_000;
const FRESH_MS = 900_000;

export type LiveState = 'off' | 'live' | 'idle' | PriceError['kind'] | 'UNKNOWN';

export function useLivePrices(symbols: string): LiveState {
  const [state, setState] = useState<LiveState>('off');
  useEffect(() => {
    if (!symbols || !alpacaReady()) return;
    const ctl = new AbortController();
    const list = symbols.split(',');
    let timer: ReturnType<typeof setTimeout> | undefined;
    let blocked = false;
    let askedAt = 0;
    const tick = async () => {
      blocked = true;
      let wait = IDLE_MS;
      let hold = false;
      try {
        if (!alpacaReady()) {
          setState('off');
          return;
        }
        askedAt = Date.now();
        const { newest } = await refreshAlpaca(list, ctl.signal);
        const fresh = Date.now() - newest < FRESH_MS;
        if (fresh) wait = LIVE_MS;
        setState(fresh ? 'live' : 'idle');
      } catch (e) {
        if (ctl.signal.aborted) return;
        const kind = e instanceof PriceError ? e.kind : 'UNKNOWN';
        setState(kind);
        if (kind === 'KEY') return;
        if (kind === 'LIMIT') {
          hold = true;
          wait = HOLD_MS;
        }
      }
      if (ctl.signal.aborted) return;
      blocked = hold;
      timer = setTimeout(run, wait);
    };
    const run = () => {
      clearTimeout(timer);
      if (document.visibilityState === 'visible') void tick();
      else blocked = false;
    };
    const wake = () => {
      if (blocked) return;
      const gap = askedAt + LIVE_MS - Date.now();
      clearTimeout(timer);
      if (gap > 0 && gap <= LIVE_MS) timer = setTimeout(run, gap);
      else run();
    };
    run();
    document.addEventListener('visibilitychange', wake);
    return () => {
      ctl.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [symbols]);
  return state;
}
