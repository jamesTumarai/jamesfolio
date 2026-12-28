import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff } from 'lucide-react';
import { Dialog } from '@/components/ui/dialog';
import { Disclosure } from '@/components/ui/disclosure';
import { Button } from '@/components/ui/button';
import { usePrefs } from '@/app/prefs';
import type { PasswordRequest } from '@/import/coordinator';

/** Optional in-RAM session password (never persisted to storage; cleared automatically when the tab closes). */
let sessionPdfPassword: string | null = null;

interface PasswordDialogProps {
  request: PasswordRequest | null;
  onAnswer(password: string | null): void;
  /** The X (and Esc). Import passes its stop: the whole batch stops. Without it, X skips this one file. */
  onClose?(): void;
}

/** Spec §10.2 step 3. The value lives in memory only; never persisted to disk. */
export function PasswordDialog({ request, onAnswer, onClose }: PasswordDialogProps) {
  const { t } = useTranslation();
  const locale = usePrefs((s) => s.locale);
  const [value, setValue] = useState(() => sessionPdfPassword ?? '');
  const [rememberSession, setRememberSession] = useState(() => sessionPdfPassword !== null);
  const [visible, setVisible] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const other = request?.reason === 'OTHER';
  const incorrect = request?.reason === 'INCORRECT';

  const [seen, setSeen] = useState(request);
  if (seen !== request) {
    setSeen(request);
    if (request?.reason !== 'INCORRECT') {
      setValue(sessionPdfPassword ?? '');
    }
  }
  useEffect(() => {
    if (!incorrect) return;
    sessionPdfPassword = null;
    input.current?.focus();
    input.current?.select();
  }, [incorrect, request]);

  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!value) return;
    sessionPdfPassword = rememberSession ? value : null;
    onAnswer(value);
  };
  const skip = () => {
    setValue('');
    onAnswer(null);
  };

  return (
    <Dialog
      open={request !== null}
      onClose={() => {
        setValue('');
        if (onClose) onClose();
        else onAnswer(null);
      }}
      closeLabel={t('password.close')}
      title={other ? t('password.otherTitle') : t('password.title')}
      description={t('password.hint')}
    >
      <form onSubmit={submit} className="space-y-4" autoComplete="off">
        {request && !other && request.fileNames[0] && (
          <p
            className="truncate rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground"
            data-testid="password-file"
          >
            {t('password.forFile', { name: request.fileNames[0] })}
          </p>
        )}
        {request && other && (
          <ul
            className="max-h-28 overflow-auto rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground"
            aria-label={t('import.files')}
          >
            <li className="mb-1 font-medium">{t('password.otherBody', { count: request.fileNames.length })}</li>
            {request.fileNames.map((n) => (
              <li key={n} className="truncate">
                {n}
              </li>
            ))}
          </ul>
        )}
        <div>
          <label htmlFor="pdf-password" className="mb-1 block text-sm font-medium">
            {t('password.label')}
          </label>
          <div className="flex gap-2">
            <input
              ref={input}
              id="pdf-password"
              name="pdf-password"
              type={visible ? 'text' : 'password'}
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={request?.reason === 'INCORRECT'}
              aria-describedby={incorrect ? 'pdf-password-error pdf-password-example' : 'pdf-password-example'}
              className="h-11 w-full rounded-xl border bg-background px-3 tracking-widest"
            />
            <Button
              type="button"
              variant="secondary"
              aria-label={visible ? t('password.hide') : t('password.show')}
              onClick={() => setVisible((v) => !v)}
            >
              {visible ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </Button>
          </div>
          <p id="pdf-password-example" className="mt-1 text-xs text-muted-foreground">
            {t('password.example')}
          </p>
          {incorrect && (
            <p id="pdf-password-error" role="alert" className="mt-1 text-sm text-danger">
              {t('password.incorrect')}
            </p>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/40 px-3 py-2">
          <span className="text-xs text-muted-foreground">
            {locale === 'th'
              ? 'จำรหัสผ่านนี้ไว้เฉพาะแท็บปัจจุบัน (RAM เท่านั้น ล้างเมื่อปิดแท็บ)'
              : 'Remember for this tab session only (RAM only, cleared on close)'}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={rememberSession}
            onClick={() => {
              const next = !rememberSession;
              setRememberSession(next);
              if (!next) sessionPdfPassword = null;
            }}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
              rememberSession ? 'bg-primary' : 'bg-border'
            }`}
          >
            <span
              className={`inline-block size-4 rounded-full bg-background shadow-xs transition-transform ${
                rememberSession ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
        <p className="text-sm">{t('password.useForBatch')}</p>
        <p className="text-xs text-muted-foreground">{t('password.notStored')}</p>
        <Disclosure
          variant="subtle"
          title={t('password.weakSummary')}
          summaryClassName="text-xs"
          contentClassName="pt-1.5 text-xs text-muted-foreground"
        >
          <p>{t('password.weak')}</p>
        </Disclosure>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={skip}>
            {other ? t('password.skipAll') : t('password.skip')}
          </Button>
          <Button type="submit" disabled={!value}>
            {t('password.submit')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
