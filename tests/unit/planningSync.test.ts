// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest';
import { applyPlanningSyncCode, encodePlanningSyncCode } from '@/lib/planningSync';

describe('planningSync (PC <-> iPad quick transfer)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('round-trips planning keys cleanly and ignores unrelated keys', () => {
    localStorage.setItem('jamesfolio.goals.scenarios.v1', JSON.stringify([{ id: '1', name: 'Retire 45' }]));
    localStorage.setItem('jamesfolio.watchlist.v1', JSON.stringify([{ symbol: 'VOO', targetPrice: 500 }]));
    localStorage.setItem('unrelated.secret', 'do-not-export');

    const { code, count } = encodePlanningSyncCode();
    expect(count).toBe(2);
    expect(code.startsWith('JF1:')).toBe(true);

    localStorage.clear();
    const res = applyPlanningSyncCode(code);
    expect(res).toEqual({ ok: true, count: 2 });
    expect(localStorage.getItem('jamesfolio.goals.scenarios.v1')).toContain('Retire 45');
    expect(localStorage.getItem('jamesfolio.watchlist.v1')).toContain('VOO');
    expect(localStorage.getItem('unrelated.secret')).toBeNull();
  });

  it('rejects malformed sync codes cleanly', () => {
    expect(applyPlanningSyncCode('bad-code').ok).toBe(false);
    expect(applyPlanningSyncCode('JF1:not_valid_base64!!!').ok).toBe(false);
  });
});
