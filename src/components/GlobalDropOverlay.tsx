import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { FileUp } from 'lucide-react';
import { setPendingFiles } from '@/features/import/pendingFiles';
import { usePrefs } from '@/app/prefs';
import { toast } from '@/components/ui/toast';

/**
 * Lets users drag PDF / .mbox / .eml files onto ANY page of the app (except /import which has its own dropzone).
 */
export function GlobalDropOverlay({ disabled }: { disabled: boolean }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const locale = usePrefs((s) => s.locale);
  const [active, setActive] = useState(false);
  const depthRef = useRef(0);

  const skip = disabled || pathname.startsWith('/import');

  useEffect(() => {
    if (skip) {
      depthRef.current = 0;
      return;
    }

    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depthRef.current += 1;
      setActive(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depthRef.current = Math.max(0, depthRef.current - 1);
      if (depthRef.current === 0) setActive(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depthRef.current = 0;
      setActive(false);
      const files = [...(e.dataTransfer?.files ?? [])];
      if (files.length === 0) return;
      setPendingFiles(files);
      toast.success(
        locale === 'th'
          ? `รับ ${files.length} ไฟล์แล้ว กำลังพาไปหน้านำเข้า...`
          : `Queued ${files.length} file(s) — opening Import...`,
      );
      navigate('/import');
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [skip, navigate, locale]);

  return (
    <AnimatePresence>
      {active && !skip && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-6 backdrop-blur-md"
        >
          <motion.div
            initial={{ scale: 0.94 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0.95 }}
            className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-primary bg-card/90 px-10 py-12 text-center shadow-2xl"
          >
            <span className="flex size-16 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <FileUp className="size-8" aria-hidden />
            </span>
            <p className="text-xl font-semibold">
              {locale === 'th' ? 'วางไฟล์เพื่อนำเข้าเอกสารทันที' : 'Drop files to import'}
            </p>
            <p className="text-sm text-muted-foreground">
              {locale === 'th'
                ? 'รองรับไฟล์ PDF, .mbox และ .eml จาก Dime! — ประมวลผลในเครื่องเท่านั้น'
                : 'Supports Dime! PDF, .mbox & .eml — processed locally in your browser'}
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
