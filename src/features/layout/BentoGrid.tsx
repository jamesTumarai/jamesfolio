import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { Check, LayoutGrid, Plus, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { moveTile, stepTile, updateTile, type TileDef, type TileWidth } from './tileLayout';
import { useTileLayout } from './useTileLayout';
import { TileChrome } from './TileChrome';
import { useTileDrag } from './useTileDrag';

/**
 * A tile's chart. Memoised on its renderer, which keeps its identity while only the arrangement changes, so moving,
 * resizing or hiding a tile doesn't re-render every chart on the page.
 */
const TileContent = memo(function TileContent({ render }: { render(): ReactNode }) {
  return render();
});

export interface BentoTile extends TileDef {
  /** Shown in edit mode and in the hidden-tiles tray. */
  title: string;
  /** Rendered only while the tile is visible; may return null when it has nothing to show. */
  render(): ReactNode;
}

interface BentoGridProps {
  /** localStorage key; one per page. */
  storageKey: string;
  tiles: readonly BentoTile[];
  testId?: string;
}

// Literal class names, so Tailwind sees them.
const WIDTH_CLASS: Record<TileWidth, string> = {
  4: 'lg:col-span-4',
  6: 'lg:col-span-6',
  8: 'lg:col-span-8',
  12: 'lg:col-span-12',
};

/**
 * A bento grid the user can arrange: drag tiles (or use the arrows) to reorder, pick a size, hide what they don't
 * use. Dense packing lets smaller tiles fill the gaps beside larger ones. The arrangement is kept on this device.
 */
export function BentoGrid({ storageKey, tiles, testId }: BentoGridProps) {
  const { t } = useTranslation();
  // Defs only change when the page's tile list does; titles and renderers are read from `tiles` directly.
  const defsKey = JSON.stringify(tiles.map(({ id, w, tall }) => ({ id, w, tall })));
  const defs = useMemo(() => JSON.parse(defsKey) as TileDef[], [defsKey]);
  const byId = useMemo(() => new Map(tiles.map((x) => [x.id, x])), [tiles]);
  const layout = useTileLayout(storageKey, defs);
  const [editing, setEditing] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const layoutKey = layout.tiles.map((x) => `${x.id}:${x.w}:${+x.tall}:${+x.hidden}`).join(',');
  // While dragging, reorder on screen only; the arrangement is saved once, on drop.
  const { dragId, onPointerDown, onHoldDown } = useTileDrag(
    gridRef,
    layoutKey,
    (id, targetId) => layout.update((ts) => moveTile(ts, id, targetId), false),
    () => layout.update((ts) => ts),
  );

  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setEditing(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing]);

  const visible = layout.tiles.filter((x) => !x.hidden);
  const hidden = layout.tiles.filter((x) => x.hidden);
  const hiddenIds = new Set(hidden.map((x) => x.id));
  const setAllHidden = (off: boolean) => layout.update((ts) => ts.map((x) => ({ ...x, hidden: off })));

  // Automatically expand any lone half-width (w=6) tile that ends up alone on a 12-col row (e.g. when a sibling tile
  // has no data and collapses, or an odd number of w=6 tiles sit above a w=12 chart) so there is never an empty hole.
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;

    const syncOrphans = () => {
      const children = [...grid.children] as HTMLElement[];
      if (editing) {
        for (const el of children) el.removeAttribute('data-orphan');
        return;
      }
      // Simulate CSS Grid `grid-flow-row-dense` on 12 columns using only actually visible tiles
      const occ: boolean[][] = [];
      const ensureRow = (r: number) => {
        while (occ.length <= r) occ.push(new Array<boolean>(12).fill(false));
      };
      const placements: { el: HTMLElement; row: number; col: number; w: number; h: number }[] = [];

      for (const el of children) {
        el.removeAttribute('data-orphan');
        if (getComputedStyle(el).display === 'none') continue;
        const w = Number(el.dataset.w || 6);
        const h = el.dataset.tall === '1' ? 2 : 1;
        let placed = false;
        for (let r = 0; !placed; r++) {
          ensureRow(r + h - 1);
          for (let c = 0; c <= 12 - w; c++) {
            let free = true;
            for (let dr = 0; dr < h && free; dr++) {
              for (let dc = 0; dc < w; dc++) {
                if (occ[r + dr]![c + dc]) {
                  free = false;
                  break;
                }
              }
            }
            if (free) {
              for (let dr = 0; dr < h; dr++) {
                for (let dc = 0; dc < w; dc++) occ[r + dr]![c + dc] = true;
              }
              placements.push({ el, row: r, col: c, w, h });
              placed = true;
              break;
            }
          }
        }
      }

      for (const p of placements) {
        if (p.w < 12 && p.h === 1 && p.col === 0) {
          const row = occ[p.row]!;
          const restEmpty = row.slice(p.w, 12).every((used) => !used);
          if (restEmpty) p.el.setAttribute('data-orphan', '1');
        }
      }
    };

    syncOrphans();
    const mo = new MutationObserver(syncOrphans);
    mo.observe(grid, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [editing, layoutKey, tiles]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <p className={cn('me-auto text-sm text-muted-foreground', !editing && 'hidden lg:block')}>
          {t(editing ? 'layout.hint' : 'layout.holdHint')}
        </p>
        {editing && (
          <Button variant="ghost" size="sm" onClick={layout.reset} data-testid="bento-reset">
            <RotateCcw className="size-4" aria-hidden /> {t('layout.reset')}
          </Button>
        )}
        <Button
          variant={editing ? 'primary' : 'secondary'}
          size="sm"
          aria-pressed={editing}
          onClick={() => setEditing((v) => !v)}
          data-testid="bento-edit"
        >
          {editing ? <Check className="size-4" aria-hidden /> : <LayoutGrid className="size-4" aria-hidden />}
          {editing ? t('layout.done') : t('layout.customize')}
          {!editing && hidden.length > 0 && (
            <span className="rounded-full bg-card px-1.5 text-xs text-muted-foreground">
              {t('layout.hiddenCount', { count: hidden.length })}
            </span>
          )}
        </Button>
      </div>

      <AnimatePresence initial={false}>
        {editing && (
          <motion.section
            key="bento-tray"
            initial={{ opacity: 0, height: 0, y: -6 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0, y: -6 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden rounded-card border border-dashed bg-muted/40 p-3"
            aria-label={t('layout.pickTitle')}
            data-testid="bento-tray"
          >
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <h2 className="me-auto text-sm font-medium">
                {t('layout.pickTitle')}{' '}
                <span className="num text-muted-foreground" data-testid="bento-count">
                  {visible.length}/{layout.tiles.length}
                </span>
              </h2>
              <Button variant="ghost" size="sm" onClick={() => setAllHidden(false)} data-testid="bento-show-all">
                {t('layout.showAll')}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setAllHidden(true)} data-testid="bento-hide-all">
                {t('layout.hideAll')}
              </Button>
            </div>
            <ul className="flex flex-wrap gap-2">
              {tiles.map(({ id, title }) => {
                const off = hiddenIds.has(id);
                return (
                  <li key={id}>
                    <button
                      type="button"
                      className={cn(
                        'inline-flex h-9 items-center gap-1 rounded-full border bg-card px-3 text-sm shadow-sm hover:border-primary hover:text-primary',
                        off ? 'text-muted-foreground' : 'border-primary bg-primary/15 text-primary',
                      )}
                      aria-label={t(off ? 'layout.show' : 'layout.hide', { title })}
                      onClick={() => layout.update((ts) => updateTile(ts, id, { hidden: !off }))}
                      data-testid={`bento-${off ? 'show' : 'pick'}-${id}`}
                    >
                      {off ? <Plus className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />} {title}
                    </button>
                  </li>
                );
              })}
            </ul>
          </motion.section>
        )}
      </AnimatePresence>

      {visible.length === 0 && !editing && (
        <p className="rounded-card border border-dashed p-6 text-center text-sm text-muted-foreground">
          {t('layout.allHidden')}
        </p>
      )}

      <div
        ref={gridRef}
        className="relative grid grid-cols-1 gap-4 lg:grid-flow-row-dense lg:grid-cols-12"
        data-testid={testId}
      >
        {visible.map((tile, i) => {
          const def = byId.get(tile.id);
          if (!def) return null;
          return (
            <div
              key={tile.id}
              data-tile={tile.id}
              data-w={tile.w}
              data-tall={tile.tall ? '1' : undefined}
              className={cn(
                'flex min-w-0 flex-col',
                WIDTH_CLASS[tile.w],
                tile.tall && 'lg:row-span-2',
                !editing && 'lg:data-[orphan=1]:col-span-12',
                // A tile with nothing to show takes no cell (outside edit mode).
                !editing && '[&:has(>[data-tile-body]:empty)]:hidden',
                (editing || dragId === tile.id) && 'relative rounded-card bg-card outline-2 outline-offset-2 outline-border outline-dashed',
                editing && (dragId ? 'cursor-grabbing' : 'cursor-grab'),
                // Lifted: floats above the others and follows the pointer (see useTileDrag).
                dragId === tile.id && 'z-30 shadow-2xl outline-solid outline-primary will-change-transform',
              )}
              onPointerDown={(e) => (editing ? onPointerDown : onHoldDown)(e, tile.id)}
            >
              {editing && (
                <TileChrome
                  tile={tile}
                  title={def.title}
                  first={i === 0}
                  last={i === visible.length - 1}
                  onStep={(dir) => layout.update((ts) => stepTile(ts, tile.id, dir))}
                  onResize={(patch) => layout.update((ts) => updateTile(ts, tile.id, patch))}
                  onHide={() => layout.update((ts) => updateTile(ts, tile.id, { hidden: true }))}
                />
              )}
              <div
                data-tile-body
                className={cn('flex min-h-0 flex-1 flex-col *:flex-1', (editing || dragId) && 'select-none')}
                inert={editing || !!dragId}
              >
                <TileContent render={def.render} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
