import { useEffect } from 'react';
import { maskDigits, maskMoney } from './maskState';

/**
 * Masks any formatted monetary or numeric string into the exact same Tifinagh glyph style used on Dashboard:
 * - Currency values (`฿12,345.67`, `$1,234.56`, `฿28.3K`) → fixed-shape `maskMoney` (hiding order of magnitude)
 * - Other numbers (`+14.0%`, `12.3456`, `28 เดือน`) → shape-preserving `maskDigits`
 */
export function maskRenderedText(text: string): string {
  if (!/\d/.test(text)) return text;
  // First replace currency-prefixed amounts (`฿1,234.56`, `$89.20`, `฿1.2M`) with fixed-width Tifinagh money mask
  const withMoney = text.replace(/([฿$€£¥])\s*(\d[\d,]*(?:\.\d+)?[KMBkmb]?)/g, (_m, ccy: string, num: string) => {
    return `${ccy}${maskMoney(`${ccy}${num}`)}`;
  });
  // Then mask any remaining bare digits (percentages, counts, shares, prices) with shape-preserving Tifinagh digits
  return maskDigits(withMoney);
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'INPUT', 'TEXTAREA', 'SELECT', 'OPTION']);

function shouldMaskElement(el: Element | null): boolean {
  if (!el) return false;
  if (el.closest('[data-unmasked], [data-mask-text], [data-pdf-money]')) return false;
  return Boolean(el.closest('.num, [data-money]'));
}

/**
 * Unifies mask mode across every page, tool, drawer, and dialog: replaces digits inside `.num` and `[data-money]`
 * text nodes with crisp Tifinagh glyphs (matching Dashboard) instead of blurring whole blocks with CSS `filter: blur`.
 */
export function useGlobalNumberMask(masked: boolean): void {
  useEffect(() => {
    if (!masked || typeof document === 'undefined') return;

    const originals = new Map<Text, string>();
    let applying = false;

    const maskNode = (node: Text) => {
      const parent = node.parentElement;
      if (!parent || SKIP_TAGS.has(parent.tagName) || !shouldMaskElement(parent)) return;
      const cur = node.nodeValue ?? '';
      if (!/\d/.test(cur)) return;
      originals.set(node, cur);
      const next = maskRenderedText(cur);
      if (next !== cur) node.nodeValue = next;
    };

    const walk = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) {
        maskNode(root as Text);
        return;
      }
      if (root.nodeType !== Node.ELEMENT_NODE) return;
      const el = root as Element;
      if (SKIP_TAGS.has(el.tagName) || el.matches('[data-unmasked], [data-mask-text], [data-pdf-money]')) return;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let cur = walker.nextNode();
      while (cur) {
        maskNode(cur as Text);
        cur = walker.nextNode();
      }
    };

    const run = (fn: () => void) => {
      applying = true;
      try {
        fn();
      } finally {
        applying = false;
      }
    };

    run(() => walk(document.body));

    const observer = new MutationObserver((mutations) => {
      if (applying) return;
      run(() => {
        for (const m of mutations) {
          if (m.type === 'characterData' && m.target.nodeType === Node.TEXT_NODE) {
            maskNode(m.target as Text);
          } else if (m.type === 'childList') {
            for (const n of m.addedNodes) walk(n);
          }
        }
      });
    });

    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });

    return () => {
      observer.disconnect();
      applying = true;
      for (const [node, orig] of originals.entries()) {
        if (node.isConnected) node.nodeValue = orig;
      }
      originals.clear();
      applying = false;
    };
  }, [masked]);
}
