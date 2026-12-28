import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

/** Authentic 4-color Gmail M logo (local inline SVG, zero network requests). */
function GmailLogo() {
  return (
    <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
      <path fill="#4285f4" d="M4 9.5v13.5c0 1.1.9 2 2 2h3.5V15.4L4 11.2z" />
      <path fill="#34a853" d="M28 9.5v13.5c0 1.1-.9 2-2 2h-3.5V15.4l5.5-4.2z" />
      <path fill="#fbbc04" d="M22.5 15.4V8.5l4-3c1-.7 2.5 0 2.5 1.3v2.7l-6.5 5.9z" />
      <path fill="#ea4335" d="M9.5 15.4V8.5L16 13.4l6.5-4.9v6.9L16 20.3z" />
      <path fill="#c5221f" d="M3 6.8c0-1.3 1.5-2 2.5-1.3l4 3v6.9L3 9.5z" />
    </svg>
  );
}

/** Authentic Microsoft Outlook blue envelope + O logo (local inline SVG). */
function OutlookLogo() {
  return (
    <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
      <rect x="11" y="5" width="16" height="14" rx="2" fill="#28a8ea" />
      <path fill="#0078d4" d="M11 10h16v14a2 2 0 0 1-2 2H13a2 2 0 0 1-2-2V10z" />
      <path fill="#50d9ff" opacity="0.9" d="M11 11l8 5.2L27 11v2.2L19 18.4 11 13.2z" />
      <rect x="4" y="9" width="14" height="14" rx="2.5" fill="#0364b8" />
      <circle cx="11" cy="16" r="3.6" fill="none" stroke="#ffffff" strokeWidth="2.1" />
    </svg>
  );
}

/**
 * On the Import page: where the files come from (user feedback). Two sleek editorial triggers with real app logos,
 * one per mailbox, each opening its guide without loud blocky boxes.
 */
export function FromMail() {
  const { t } = useTranslation();
  return (
    <section className="space-y-3" aria-labelledby="from-mail-title" data-testid="from-mail">
      <div>
        <h2 id="from-mail-title" className="text-sm font-semibold text-foreground">
          {t('guide.fromMail.title')}
        </h2>
        <p className="text-xs text-muted-foreground">{t('guide.fromMail.lead')}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Link
          to="/import/gmail"
          className="group flex min-h-20 items-center gap-3.5 rounded-2xl border border-primary/35 bg-primary/[0.06] px-4 py-3.5 transition-all hover:border-primary/60 hover:bg-primary/[0.1] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          data-testid="from-gmail"
        >
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-card shadow-xs">
            <GmailLogo />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
              {t('guide.fromMail.gmail')}
              <Badge tone="positive">{t('guide.fromMail.recommended')}</Badge>
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground">{t('guide.fromMail.gmailSub')}</span>
          </span>
          <ArrowUpRight
            className="size-4 shrink-0 text-primary/70 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
            aria-hidden
          />
        </Link>
        <Link
          to="/import/outlook"
          className="group flex min-h-20 items-center gap-3.5 rounded-2xl border border-border/75 bg-transparent px-4 py-3.5 transition-all hover:border-foreground/25 hover:bg-muted/35 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          data-testid="from-outlook"
        >
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-card shadow-xs">
            <OutlookLogo />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
              {t('guide.fromMail.outlook')} <Badge tone="info">{t('guide.fromMail.soon')}</Badge>
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground">{t('guide.fromMail.outlookSub')}</span>
          </span>
          <ArrowUpRight
            className="size-4 shrink-0 text-muted-foreground/70 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground"
            aria-hidden
          />
        </Link>
      </div>
    </section>
  );
}
