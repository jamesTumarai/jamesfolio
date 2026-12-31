import { useEffect, useRef, useState } from 'react';
import { usePrefs } from '@/app/prefs';
import { maskRenderedText } from '@/lib/domMask';

interface AnimatedNumberProps {
  value: number;
  format: (n: number) => string;
  duration?: number;
  className?: string;
  testId?: string;
}

const prefersReduced = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Smoothly eases a displayed numeric KPI between updates using requestAnimationFrame.
 * Automatically bypasses animation when mask mode is on or prefers-reduced-motion is set.
 */
export function AnimatedNumber({ value, format, duration = 420, className, testId }: AnimatedNumberProps) {
  const masked = usePrefs((s) => s.mask);
  const [shown, setShown] = useState(value);
  const fromRef = useRef(value);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const startVal = fromRef.current;
    if (
      !Number.isFinite(value) ||
      !Number.isFinite(startVal) ||
      Math.abs(value - startVal) < 1e-9 ||
      masked ||
      prefersReduced()
    ) {
      fromRef.current = value;
      setShown(value);
      return;
    }

    const startTime = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - t, 3);
      const cur = startVal + (value - startVal) * eased;
      fromRef.current = cur;
      setShown(cur);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        fromRef.current = value;
        setShown(value);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [value, duration, masked]);

  const rendered = format(shown);
  return (
    <span className={className} data-testid={testId} data-mask-text>
      {masked ? maskRenderedText(rendered) : rendered}
    </span>
  );
}
