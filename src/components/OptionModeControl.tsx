import { usePrefs } from '@/app/prefs';
import { SegmentedControl } from '@/components/ui/segmented-control';
import type { OptionMode } from '@/domain/options';

interface OptionModeControlProps {
  value?: OptionMode;
  onChange?: (mode: OptionMode) => void;
  size?: 'sm' | 'md';
}

/**
 * 4-mode US Options filter:
 * - group: collapses all option contracts into one tidy `OPTIONS` bucket (default)
 * - exclude: hides all options (pure stocks & ETFs only)
 * - all: shows every individual contract with formatted strike/expiry labels
 * - only: shows ONLY option contracts for dedicated derivatives analysis
 */
export function OptionModeControl({ value, onChange, size = 'sm' }: OptionModeControlProps) {
  const locale = usePrefs((s) => s.locale);
  const storeMode = usePrefs((s) => s.optionMode);
  const setStoreMode = usePrefs((s) => s.setOptionMode);
  const th = locale === 'th';

  const active = value ?? storeMode;
  const handleChange = onChange ?? setStoreMode;

  return (
    <SegmentedControl
      size={size}
      value={active}
      onChange={handleChange}
      ariaLabel={th ? 'การแสดงผลสัญญา Option' : 'Options display mode'}
      options={[
        { value: 'group', label: th ? 'รวม Option' : 'Group Opt' },
        { value: 'exclude', label: th ? 'เฉพาะหุ้น/ETF' : 'Stocks Only' },
        { value: 'all', label: th ? 'แยกทุกสัญญา' : 'All Contracts' },
        { value: 'only', label: th ? 'เฉพาะ Option' : 'Options Only' },
      ]}
    />
  );
}
