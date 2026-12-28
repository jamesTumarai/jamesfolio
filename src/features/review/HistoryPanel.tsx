import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { History } from 'lucide-react';
import type { AuditEntry, SourceDocument } from '@/domain/types';
import { getDb } from '@/db/dexie';
import { undo } from '@/review/actions';
import { Button } from '@/components/ui/button';
import { Disclosure } from '@/components/ui/disclosure';
import { formatDateTime } from '@/lib/format';
import { usePrefs } from '@/app/prefs';

/** Spec §10.3.4/§10.3.6: every decision is listed and can be undone. */
export function HistoryPanel({ audit, docs }: { audit: AuditEntry[]; docs: Map<string, SourceDocument> }) {
  const { t } = useTranslation();
  const locale = usePrefs((s) => s.locale);
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <Disclosure
      variant="editorial"
      icon={<History className="size-4" aria-hidden />}
      title={t('review.history.title')}
      meta={<span className="num text-xs font-medium text-muted-foreground">{audit.length}</span>}
      testId="history"
    >
      {audit.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('review.history.empty')}</p>
      ) : (
        <ul className="divide-y divide-border/50 text-sm">
          {audit.map((e) => (
            <li
              key={e.id}
              className="flex items-center justify-between gap-3 py-2.5"
              data-testid="history-entry"
            >
              <div className="min-w-0 flex-1">
                <p className={e.undoneAt ? 'text-muted-foreground line-through' : 'font-medium'}>
                  {t(`review.history.actions.${e.action}`)}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {formatDateTime(e.at, locale)}
                  {e.documentIds.length > 0 && (
                    <> · {e.documentIds.map((id) => docs.get(id)?.fileName ?? id.slice(0, 8)).join(', ')}</>
                  )}
                </p>
              </div>
              {e.action !== 'UNDO' &&
                (e.undoneAt ? (
                  <span className="shrink-0 text-xs text-muted-foreground">{t('review.history.undone')}</span>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-7 shrink-0 gap-1.5 rounded-md px-2.5 text-xs font-normal"
                    disabled={busy !== null}
                    data-testid="history-undo"
                    onClick={() => {
                      setBusy(e.id);
                      void undo(getDb(), e.id).finally(() => setBusy(null));
                    }}
                  >
                    {t('review.history.undo')}
                  </Button>
                ))}
            </li>
          ))}
        </ul>
      )}
    </Disclosure>
  );
}
