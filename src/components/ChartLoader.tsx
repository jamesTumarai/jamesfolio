import { useTranslation } from 'react-i18next';
import { motion } from 'motion/react';

/** Minimal monochrome breathing loader matching the white/black Jamesfolio logo. */
export function ChartLoader() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-64 flex-col items-center justify-center gap-3" aria-busy="true" data-testid="chart-loader">
      <motion.div
        animate={{ scale: [1, 1.05, 1], opacity: [0.9, 1, 0.9] }}
        transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
        className="flex size-14 items-center justify-center rounded-2xl bg-white shadow-sm ring-1 ring-border/70"
      >
        <svg width="36" height="36" viewBox="0 0 512 512" role="img" aria-label={t('app.loading')}>
          <motion.rect
            x="148"
            y="214"
            width="54"
            height="54"
            rx="16"
            fill="#09090b"
            animate={{ opacity: [0.35, 1, 0.35] }}
            transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.rect
            x="228"
            y="160"
            width="54"
            height="108"
            rx="16"
            fill="#09090b"
            animate={{ opacity: [0.45, 1, 0.45] }}
            transition={{ duration: 1.5, delay: 0.15, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.path
            d="M337 141 V286 C337 340 296 371 242 371 C198 371 168 354 156 330"
            fill="none"
            stroke="#09090b"
            strokeWidth="54"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0.25 }}
            animate={{ pathLength: [0.25, 1, 0.25] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          />
        </svg>
      </motion.div>
    </div>
  );
}
