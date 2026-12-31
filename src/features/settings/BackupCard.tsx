import { useState, type ChangeEvent } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Copy, DatabaseBackup, Fingerprint, FolderSync, Smartphone, Upload } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { applyPlanningSyncCode, encodePlanningSyncCode } from '@/lib/planningSync';
import { getRealDb } from '@/db/dexie';
import {
  backupFile,
  exportBackup,
  hashDatabase,
  planRestore,
  readBackupFile,
  restoreBackup,
  TABLES,
  type Backup,
  type ConflictPolicy,
  type RestorePlan,
} from '@/db/backup';
import { MIN_BACKUP_PASSPHRASE, PassphraseError } from '@/db/crypto';
import { fileDate, saveFile } from '@/export/download';
import { useVault } from '@/app/vaultState';
import { formatDateTime } from '@/lib/format';
import { usePrefs } from '@/app/prefs';
import { daysSince, readLastBackup, recordBackup } from '@/lib/lastBackup';
import { classifyBackupError, overwriteCount, restoreCounts, type RestoreCounts } from './backupInfo';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';

const input = 'mt-1 h-11 w-full rounded-xl border bg-background px-3';

function size(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

type Restore =
  | { step: 'locked'; bytes: Uint8Array; wrong: boolean }
  | { step: 'plan'; backup: Backup; plan: RestorePlan }
  | ({ step: 'done' } & RestoreCounts)
  | { step: 'error'; message: string };

function openErrorKey(kind: ReturnType<typeof classifyBackupError>): string {
  if (kind === 'invalid') return 'settings.restoreInvalid';
  return kind === 'quota' ? 'settings.restoreQuota' : 'settings.restoreFailed';
}

/** Spec §9.5: JSON backup (optionally encrypted `.emidnote`), restore with zod check → diff → merge, fingerprint. */
export function BackupCard() {
  const { t } = useTranslation();
  const locale = usePrefs((s) => s.locale);
  const [passphrase, setPassphrase] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fingerprint, setFingerprint] = useState<string | null>(null);
  const [restore, setRestore] = useState<Restore | null>(null);
  const [unlock, setUnlock] = useState('');
  const [policy, setPolicy] = useState<ConflictPolicy>('keep');
  const [lastBackup, setLastBackup] = useState(() => readLastBackup());
  // M8: with encryption at rest on, a backup without its own passphrase would hold everything in the clear.
  const vaultOn = useVault((v) => v.enabled);
  const [plainOk, setPlainOk] = useState(false);
  const [syncInput, setSyncInput] = useState('');
  const needsChoice = vaultOn && !passphrase && !plainOk;
  const short = passphrase.length > 0 && passphrase.length < MIN_BACKUP_PASSPHRASE;

  const createBackup = async () => {
    setBusy(true);
    setStatus(t('settings.backupBuilding'));
    try {
      const bytes = await backupFile(await exportBackup(getRealDb()), passphrase || undefined);
      const ext = passphrase ? 'emidnote' : 'json';
      const name = `jamesfolio-backup-${fileDate()}.${ext}`;
      saveFile(bytes, name, passphrase ? 'application/octet-stream' : 'application/json');
      recordBackup();
      setLastBackup(readLastBackup());
      const enc = t(passphrase ? 'settings.backupEncrypted' : 'settings.backupUnencrypted');
      setStatus(t('settings.backupDone', { name, size: size(bytes.length), enc }));
    } catch (e) {
      setStatus(t(classifyBackupError(e) === 'quota' ? 'settings.backupQuota' : 'settings.backupFailed'));
    } finally {
      setBusy(false);
    }
  };

  /** One-Click Save to a chosen folder (e.g. OneDrive/iCloud/Google Drive) via File System Access API. */
  const syncToFolder = async () => {
    const picker = (
      window as unknown as {
        showSaveFilePicker?: (opts: unknown) => Promise<{
          name: string;
          createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
        }>;
      }
    ).showSaveFilePicker;
    if (!picker) {
      await createBackup();
      return;
    }
    setBusy(true);
    setStatus(t('settings.backupBuilding'));
    try {
      const bytes = await backupFile(await exportBackup(getRealDb()), passphrase || undefined);
      const ext = passphrase ? 'emidnote' : 'json';
      const handle = await picker({
        suggestedName: `jamesfolio-sync.${ext}`,
        types: [
          {
            description: 'Jamesfolio Backup',
            accept: { [passphrase ? 'application/octet-stream' : 'application/json']: [`.${ext}`] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(new Blob([bytes.buffer as ArrayBuffer]));
      await writable.close();
      recordBackup();
      setLastBackup(readLastBackup());
      const enc = t(passphrase ? 'settings.backupEncrypted' : 'settings.backupUnencrypted');
      setStatus(t('settings.backupDone', { name: handle.name, size: size(bytes.length), enc }));
      toast.success(
        locale === 'th' ? `ซิงค์ไฟล์ ${handle.name} ลงโฟลเดอร์แล้ว` : `Synced ${handle.name} to your local folder`,
      );
    } catch (e) {
      if ((e as { name?: string })?.name !== 'AbortError') {
        setStatus(t(classifyBackupError(e) === 'quota' ? 'settings.backupQuota' : 'settings.backupFailed'));
      } else {
        setStatus(null);
      }
    } finally {
      setBusy(false);
    }
  };

  const open = async (bytes: Uint8Array, pass?: string) => {
    setBusy(true);
    try {
      const backup = await readBackupFile(bytes, pass);
      setRestore({ step: 'plan', backup, plan: await planRestore(getRealDb(), backup) });
      setUnlock('');
    } catch (e) {
      if (e instanceof PassphraseError) setRestore({ step: 'locked', bytes, wrong: e.reason === 'INCORRECT' });
      else setRestore({ step: 'error', message: t(openErrorKey(classifyBackupError(e))) });
    } finally {
      setBusy(false);
    }
  };

  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // picking the same file again must work
    if (!file) return;
    setFingerprint(null);
    await open(new Uint8Array(await file.arrayBuffer()));
  };

  const apply = async (backup: Backup) => {
    setBusy(true);
    try {
      const plan = await restoreBackup(getRealDb(), backup, policy);
      setRestore({ step: 'done', ...restoreCounts(plan, policy) });
      setFingerprint(null);
    } catch (e) {
      const key = classifyBackupError(e) === 'quota' ? 'settings.restoreQuota' : 'settings.restoreFailed';
      setRestore({ step: 'error', message: t(key) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-4" id="backup">
      <CardTitle>{t('settings.backup')}</CardTitle>
      <p className="text-sm text-muted-foreground">{t('settings.backupBody')}</p>
      <div className="flex flex-wrap items-center gap-2" data-testid="backup-last">
        <span
          className={
            lastBackup !== null && daysSince(lastBackup) <= 14
              ? 'size-2 rounded-full bg-positive'
              : 'size-2 rounded-full bg-warn'
          }
          aria-hidden
        />
        <p className="text-sm font-medium">
          {lastBackup === null
            ? t('settings.backupNever')
            : daysSince(lastBackup) === 0
              ? t('settings.backupLastToday')
              : t('settings.backupLastAgo', { days: daysSince(lastBackup) })}
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className="block min-w-0 flex-1 basis-60 text-sm">
          {t('settings.backupPassphrase')}
          <input
            type="password"
            autoComplete="new-password"
            className={input}
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            aria-invalid={short || undefined}
            aria-describedby={short ? 'backup-passphrase-short' : undefined}
            data-testid="backup-passphrase"
          />
        </label>
        <Button disabled={busy || needsChoice || short} onClick={() => void createBackup()} data-testid="backup-create">
          <DatabaseBackup className="size-4" aria-hidden /> {t('settings.backupCreate')}
        </Button>
        <Button
          variant="secondary"
          disabled={busy || needsChoice || short}
          onClick={() => void syncToFolder()}
          title={locale === 'th' ? 'เลือกโฟลเดอร์ OneDrive/iCloud เพื่อบันทึกทับไฟล์เดิม' : 'Save directly to OneDrive/iCloud folder'}
        >
          <FolderSync className="size-4" aria-hidden />
          {locale === 'th' ? 'ซิงค์ลงโฟลเดอร์' : 'Sync to Folder'}
        </Button>
      </div>
      {short && (
        <p id="backup-passphrase-short" className="-mt-2 text-sm text-danger" data-testid="backup-passphrase-short">
          {t('settings.backupPassphraseShort', { min: MIN_BACKUP_PASSPHRASE })}
        </p>
      )}
      {passphrase.length > 0 && !short && (
        <p className="-mt-2 text-sm font-medium" data-testid="backup-passphrase-note">
          {t('settings.backupPassNote')}
        </p>
      )}
      {vaultOn && !passphrase && (
        <label className="flex items-start gap-2 rounded-lg bg-warn/15 p-3 text-sm" data-testid="backup-plain-warning">
          <input
            type="checkbox"
            className="mt-1 size-4"
            checked={plainOk}
            onChange={(e) => setPlainOk(e.target.checked)}
            data-testid="backup-plain-ok"
          />
          <span>{t('settings.backupPlainWarning')}</span>
        </label>
      )}
      {status && (
        <p role="status" className="text-sm">
          {status}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">{t('settings.fingerprint')}</span>
        <code
          className="num rounded bg-muted px-2 py-1 text-xs break-all"
          data-testid="fingerprint"
          title={fingerprint ?? ''}
        >
          {fingerprint ?? '—'}
        </code>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => void hashDatabase(getRealDb()).then(setFingerprint)}
          data-testid="fingerprint-compute"
        >
          <Fingerprint className="size-4" aria-hidden /> {t('settings.fingerprintCompute')}
        </Button>
        <span className="basis-full text-xs text-muted-foreground">{t('settings.fingerprintHint')}</span>
      </div>

      <div className="space-y-3 border-t pt-4">
        <p className="font-medium">{t('settings.restore')}</p>
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-muted px-4 text-sm font-medium hover:bg-border">
          <Upload className="size-4" aria-hidden /> {t('settings.restorePick')}
          <input
            type="file"
            accept=".json,.emidnote,application/json"
            className="sr-only"
            onChange={(e) => void pick(e)}
            data-testid="restore-input"
          />
        </label>

        {restore?.step === 'locked' && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void open(restore.bytes, unlock);
            }}
          >
            <label className="block min-w-0 flex-1 basis-60 text-sm">
              {t('settings.restorePassphrase')}
              <input
                type="password"
                className={input}
                value={unlock}
                onChange={(e) => setUnlock(e.target.value)}
                aria-invalid={restore.wrong}
                data-testid="restore-passphrase"
              />
            </label>
            <Button type="submit" disabled={busy || !unlock}>
              {t('settings.restoreUnlock')}
            </Button>
            {restore.wrong && (
              <p role="alert" className="basis-full text-sm text-danger">
                {t('settings.restoreWrongPassphrase')}
              </p>
            )}
          </form>
        )}

        {restore?.step === 'plan' && (
          <div className="space-y-3 rounded-xl border p-3" data-testid="restore-plan">
            <p className="text-sm font-medium">
              {t('settings.restoreFrom', { date: formatDateTime(restore.backup.exportedAt, locale) })}
            </p>
            <p className="text-sm text-muted-foreground">
              {restore.plan.emptyTarget ? t('settings.restoreEmpty') : t('settings.restoreMerge')}
            </p>
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 text-left font-normal">{t('settings.restoreTable')}</th>
                  <th className="py-1 text-right font-normal">{t('settings.restoreAdded')}</th>
                  <th className="py-1 text-right font-normal">{t('settings.restoreSame')}</th>
                  <th className="py-1 text-right font-normal">{t('settings.restoreConflict')}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {TABLES.filter((n) => {
                  const d = restore.plan.tables[n];
                  return d.added + d.same + d.conflict > 0;
                }).map((n) => {
                  const d = restore.plan.tables[n];
                  return (
                    <tr key={n} data-testid={`restore-row-${n}`}>
                      <td className="py-1">{t(`settings.tables.${n}`)}</td>
                      <td className="num py-1 text-right">{d.added}</td>
                      <td className="num py-1 text-right">{d.same}</td>
                      <td className={`num py-1 text-right ${d.conflict ? 'font-semibold text-danger' : ''}`}>
                        {d.conflict}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {restore.backup.skipped ? (
              <p className="rounded-lg bg-warn/20 p-2 text-sm" role="note" data-testid="restore-skipped">
                {t('settings.restoreSkipped', { count: restore.backup.skipped })}
              </p>
            ) : null}
            {!restore.plan.emptyTarget && (
              <fieldset className="space-y-1 text-sm">
                <legend className="font-medium">{t('settings.restorePolicy')}</legend>
                {(['keep', 'replace'] as const).map((p) => (
                  <label key={p} className="flex min-h-11 items-center gap-2">
                    <input type="radio" name="policy" checked={policy === p} onChange={() => setPolicy(p)} />
                    {t(p === 'keep' ? 'settings.restoreKeep' : 'settings.restoreReplace')}
                  </label>
                ))}
                {policy === 'replace' && overwriteCount(restore.plan) > 0 && (
                  <p className="text-sm font-medium text-danger" data-testid="restore-overwrite">
                    {t('settings.restoreOverwrite', { count: overwriteCount(restore.plan) })}
                  </p>
                )}
              </fieldset>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setRestore(null)}>
                {t('settings.restoreCancel')}
              </Button>
              <Button disabled={busy} onClick={() => void apply(restore.backup)} data-testid="restore-confirm">
                {t('settings.restoreConfirm')}
              </Button>
            </div>
          </div>
        )}
        {restore?.step === 'done' && (
          <div role="status" className="space-y-1 text-sm font-medium text-positive" data-testid="restore-done">
            <p>{t('settings.restoreDoneCounts', { added: restore.added, replaced: restore.replaced })}</p>
            <Link className="underline" to="/">
              {t('settings.restoreToDashboard')}
            </Link>
          </div>
        )}
        {restore?.step === 'error' && (
          <p role="alert" className="text-sm text-danger">
            {restore.message}
          </p>
        )}
      </div>

      {/* Quick PC <-> iPad Planning Sync Code */}
      <div className="space-y-3 border-t pt-4">
        <div className="flex items-center gap-2">
          <Smartphone className="size-4 text-primary" aria-hidden />
          <p className="font-medium">
            {locale === 'th'
              ? 'ซิงค์แผน & สมมติฐานข้ามเครื่อง (PC ↔ iPad)'
              : 'Cross-Device Planning Sync Code (PC ↔ iPad)'}
          </p>
        </div>
        <p className="text-xs text-muted-foreground">
          {locale === 'th'
            ? 'คัดลอกรหัสซิงค์เพื่อย้าย Watchlist, Net Worth, แผนเป้าหมาย, แผน DCA/Rebalance และสมมติฐาน Risk X-Ray ข้ามเครื่องได้ทันทีโดยไม่ผ่านเซิร์ฟเวอร์'
            : 'Copy a compact sync code to transfer your Watchlist, Net Worth, Goals, Rebalance plans, and Risk scenarios between PC and iPad — 100% local.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              const { code, count } = encodePlanningSyncCode();
              void navigator.clipboard.writeText(code).then(
                () =>
                  toast.success(
                    locale === 'th'
                      ? `คัดลอกรหัสซิงค์ (${count} ชุดแผน) แล้ว! นำไปวางบนอีกเครื่องได้เลย`
                      : `Copied sync code (${count} planning items)! Paste on your other device.`,
                  ),
                () => {
                  setSyncInput(code);
                  toast.info(locale === 'th' ? 'คัดลอกรหัสจากช่องด้านล่างได้เลย' : 'Copy the sync code from the box below');
                },
              );
            }}
          >
            <Copy className="size-3.5" aria-hidden />
            {locale === 'th' ? 'คัดลอกรหัสซิงค์จากเครื่องนี้' : 'Copy Sync Code'}
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={syncInput}
            onChange={(e) => setSyncInput(e.target.value)}
            placeholder={locale === 'th' ? 'วางรหัส JF1:... จากอีกเครื่องที่นี่' : 'Paste JF1:... sync code here'}
            className="h-10 min-w-0 flex-1 rounded-xl border bg-background px-3 text-xs"
          />
          <Button
            size="sm"
            disabled={!syncInput.trim()}
            onClick={() => {
              const res = applyPlanningSyncCode(syncInput);
              if (res.ok) {
                setSyncInput('');
                toast.success(
                  locale === 'th'
                    ? `นำเข้าแผนทั้งหมด ${res.count} รายการเรียบร้อย!`
                    : `Imported ${res.count} planning items!`,
                );
              } else {
                toast.error(
                  locale === 'th'
                    ? 'รหัสซิงค์ไม่ถูกต้อง กรุณาคัดลอกให้ครบ (ขึ้นต้นด้วย JF1:)'
                    : 'Invalid sync code (must start with JF1:)',
                );
              }
            }}
          >
            {locale === 'th' ? 'นำเข้ารหัสซิงค์' : 'Import Code'}
          </Button>
        </div>
      </div>
    </Card>
  );
}
