import { useMemo, useState } from 'react';
import { Camera, Check, Landmark, Pencil, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { usePrefs } from '@/app/prefs';
import { usePortfolioData } from './usePortfolioData';
import { AnimatedSwitch, PageShell, MotionCard } from '@/components/ui/page-motion';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { CustomSelect } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Disclosure } from '@/components/ui/disclosure';
import { EChart } from '@/features/dashboard/charts/EChart';
import { buildCleanDonut } from '@/features/dashboard/charts/donut';
import { useChartTheme } from '@/features/dashboard/charts/theme';
import type { ChartOption } from '@/features/dashboard/charts/echarts';
import { axisLabelFmt, axisStyle, compact, money, shadowTooltip, tooltipStyle } from '@/features/dashboard/fmt';
import { toast } from '@/components/ui/toast';
import { readPref, writePref } from '@/lib/safeStorage';
import { cn } from '@/lib/cn';

const NETWORTH_KEY = 'jamesfolio.networth.v1';
const SNAPSHOTS_KEY = 'jamesfolio.networth.snapshots.v1';
const TARGET_ALLOC_KEY = 'jamesfolio.networth.targets.v1';

type AssetKind = 'cash' | 'gold' | 'fund' | 'crypto' | 'property' | 'debt';
type AssetUnit = 'THB' | 'USD' | 'GOLD_BAHT';
type RightChartMode = 'category' | 'history';

interface ManualAsset {
  id: string;
  name: string;
  kind: AssetKind;
  amountTHB: number;
  unit?: AssetUnit;
  rawQty?: number;
}

type WealthBucketKey = 'stocks' | 'cash' | 'gold' | 'fund' | 'crypto' | 'property';
const DEFAULT_WEALTH_TARGETS: Record<WealthBucketKey, number> = {
  stocks: 55,
  cash: 15,
  gold: 10,
  fund: 15,
  crypto: 5,
  property: 0,
};

interface NetWorthSnapshot {
  date: string;
  netWorth: number;
  stocks: number;
  other: number;
  debt: number;
}

const KIND_META: Record<AssetKind, { th: string; en: string; isDebt?: boolean }> = {
  cash: { th: 'เงินสด / เงินฝากดอกเบี้ยสูง', en: 'Cash & High-Yield Savings' },
  gold: { th: 'ทองคำ', en: 'Gold' },
  fund: { th: 'กองทุน SSF / RMF / ThaiESG', en: 'Mutual Funds (SSF/RMF)' },
  crypto: { th: 'คริปโตเคอร์เรนซี', en: 'Crypto' },
  property: { th: 'อสังหาฯ / สินทรัพย์อื่น', en: 'Real Estate / Other' },
  debt: { th: 'หนี้สิน (หักลบออก)', en: 'Liabilities / Debt', isDebt: true },
};

const DEFAULT_ASSETS: ManualAsset[] = [
  { id: 'a1', name: 'Dime! Save / เงินสำรองฉุกเฉิน', kind: 'cash', amountTHB: 150000 },
  { id: 'a2', name: 'ทองคำแท่ง / ออมทอง', kind: 'gold', amountTHB: 80000 },
  { id: 'a3', name: 'กองทุนลดหย่อนภาษี RMF/ThaiESG', kind: 'fund', amountTHB: 120000 },
];

export function NetWorthPage() {
  const locale = usePrefs((s) => s.locale);
  const th = locale === 'th';
  const data = usePortfolioData();
  const theme = useChartTheme();

  const [assets, setAssets] = useState<ManualAsset[]>(() => readPref<ManualAsset[]>(NETWORTH_KEY, DEFAULT_ASSETS));
  const [snapshots, setSnapshots] = useState<NetWorthSnapshot[]>(() => readPref<NetWorthSnapshot[]>(SNAPSHOTS_KEY, []));
  const [wealthTargets, setWealthTargets] = useState<Record<WealthBucketKey, number>>(() =>
    readPref<Record<WealthBucketKey, number>>(TARGET_ALLOC_KEY, DEFAULT_WEALTH_TARGETS),
  );
  const [rightMode, setRightMode] = useState<RightChartMode>('category');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AssetKind>('cash');
  const [unit, setUnit] = useState<AssetUnit>('THB');
  const [amount, setAmount] = useState('');
  const [usdFx, setUsdFx] = useState<number>(() => (data.latestFx > 0 ? Number(data.latestFx.toFixed(2)) : 34));
  const [goldPerBahtTHB, setGoldPerBahtTHB] = useState<number>(44000);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editVal, setEditVal] = useState('');

  const save = (next: ManualAsset[]) => {
    setAssets(next);
    writePref(NETWORTH_KEY, next);
  };

  const toTHB = (a: ManualAsset): number => {
    if (a.unit === 'USD' && a.rawQty !== undefined) return Math.round(a.rawQty * usdFx);
    if (a.unit === 'GOLD_BAHT' && a.rawQty !== undefined) return Math.round(a.rawQty * goldPerBahtTHB);
    return a.amountTHB;
  };

  const addAsset = () => {
    const raw = Number(amount);
    if (!name.trim() || !(raw > 0)) {
      toast.error(th ? 'กรุณากรอกชื่อสินทรัพย์และมูลค่า' : 'Please enter asset name and value');
      return;
    }
    const thbVal = unit === 'USD' ? Math.round(raw * usdFx) : unit === 'GOLD_BAHT' ? Math.round(raw * goldPerBahtTHB) : raw;
    save([
      { id: `nw_${Date.now()}`, name: name.trim(), kind, amountTHB: thbVal, unit, rawQty: raw },
      ...assets,
    ]);
    setName('');
    setAmount('');
    toast.success(th ? 'เพิ่มรายการเข้า Net Worth แล้ว' : 'Added to Net Worth');
  };

  const summary = useMemo(() => {
    const stocksTHB = Math.round(data.totalValueTHB);
    const resolved = assets.map((a) => ({ ...a, thb: toTHB(a) }));
    const cashTHB = resolved.filter((a) => a.kind === 'cash').reduce((s, a) => s + a.thb, 0);
    const manualAssetsTHB = resolved.filter((a) => a.kind !== 'debt').reduce((s, a) => s + a.thb, 0);
    const debtsTHB = resolved.filter((a) => a.kind === 'debt').reduce((s, a) => s + a.thb, 0);
    const totalAssets = stocksTHB + manualAssetsTHB;
    const netWorth = totalAssets - debtsTHB;
    const liquidityPct = totalAssets > 0 ? (cashTHB / totalAssets) * 100 : 0;
    const debtRatioPct = totalAssets > 0 ? (debtsTHB / totalAssets) * 100 : 0;

    const byKey: Record<WealthBucketKey, number> = {
      stocks: stocksTHB,
      cash: 0,
      gold: 0,
      fund: 0,
      crypto: 0,
      property: 0,
    };
    const buckets = new Map<string, number>();
    if (stocksTHB > 0) buckets.set(th ? 'พอร์ตหุ้น Dime!' : 'Dime! Stocks', stocksTHB);
    for (const a of resolved) {
      if (a.kind === 'debt') continue;
      byKey[a.kind] += a.thb;
      const label = th ? KIND_META[a.kind].th : KIND_META[a.kind].en;
      buckets.set(label, (buckets.get(label) ?? 0) + a.thb);
    }
    const pieData = [...buckets.entries()]
      .map(([k, v]) => ({ name: k, value: Math.round(v) }))
      .sort((a, b) => b.value - a.value);
    return { stocksTHB, cashTHB, manualAssetsTHB, debtsTHB, totalAssets, netWorth, liquidityPct, debtRatioPct, pieData, byKey };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.totalValueTHB, assets, usdFx, goldPerBahtTHB, th]);

  const recordSnapshot = () => {
    const today = new Date().toISOString().slice(0, 10);
    const entry: NetWorthSnapshot = {
      date: today,
      netWorth: summary.netWorth,
      stocks: summary.stocksTHB,
      other: summary.manualAssetsTHB,
      debt: summary.debtsTHB,
    };
    const next = [...snapshots.filter((s) => s.date !== today), entry].sort((a, b) => a.date.localeCompare(b.date));
    setSnapshots(next);
    writePref(SNAPSHOTS_KEY, next);
    setRightMode('history');
    toast.success(th ? `บันทึก Net Worth Snapshot วันที่ ${today} แล้ว!` : `Saved Net Worth snapshot (${today})`);
  };

  const donutChart = useMemo<ChartOption>(
    () =>
      buildCleanDonut({
        data: summary.pieData,
        theme,
        centerText: `฿${compact(summary.netWorth, locale)}`,
        centerSubtext: th ? 'สุทธิรวม' : 'Net Worth',
        formatValue: (v) => `฿${money(v, locale, 0)}`,
      }),
    [summary.pieData, summary.netWorth, theme, locale, th],
  );

  const rightChart = useMemo<ChartOption>(() => {
    if (rightMode === 'history') {
      const pts: NetWorthSnapshot[] =
        snapshots.length > 0
          ? snapshots
          : [{ date: new Date().toISOString().slice(0, 10), netWorth: summary.netWorth, stocks: summary.stocksTHB, other: summary.manualAssetsTHB, debt: summary.debtsTHB }];
      return {
        tooltip: {
          ...tooltipStyle(theme),
          trigger: 'axis',
          formatter: (params: unknown) => {
            const list = Array.isArray(params) ? (params as { dataIndex?: number }[]) : [];
            const pt = pts[list[0]?.dataIndex ?? 0];
            if (!pt) return '';
            return [
              `<strong>${pt.date}</strong>`,
              `Net Worth: <b style="color:${theme.primary}">฿${money(pt.netWorth, locale, 0)}</b>`,
              `${th ? 'หุ้น Dime!' : 'Stocks'}: ฿${money(pt.stocks, locale, 0)}`,
              `${th ? 'สินทรัพย์อื่น' : 'Other'}: ฿${money(pt.other, locale, 0)}`,
            ].join('<br/>');
          },
        },
        grid: { left: 10, right: 18, top: 24, bottom: 24, containLabel: true },
        xAxis: { type: 'category', data: pts.map((p) => p.date), ...axisStyle(theme), splitLine: { show: false } },
        yAxis: {
          type: 'value',
          scale: true,
          ...axisStyle(theme),
          axisLabel: axisLabelFmt(theme, (v: number) => `฿${compact(v, locale)}`),
        },
        series: [
          {
            name: 'Net Worth',
            type: 'line',
            smooth: true,
            symbolSize: 8,
            itemStyle: { color: theme.primary },
            lineStyle: { width: 2.5, color: theme.primary },
            areaStyle: { opacity: 0.18, color: theme.primary },
            data: pts.map((p) => p.netWorth),
          },
        ],
      };
    }

    const bars = [
      ...summary.pieData.map((b, i) => ({ name: b.name, value: b.value, color: theme.palette[i % theme.palette.length] })),
      ...(summary.debtsTHB > 0 ? [{ name: th ? 'หนี้สิน' : 'Liabilities', value: -summary.debtsTHB, color: theme.negative }] : []),
    ];
    return {
      tooltip: {
        ...shadowTooltip(theme),
        valueFormatter: (v: number) => `${v < 0 ? '−' : ''}฿${money(Math.abs(v), locale, 0)}`,
      },
      grid: { left: 8, right: 56, top: 16, bottom: 22, containLabel: true },
      xAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => `฿${compact(v, locale)}`),
      },
      yAxis: {
        type: 'category',
        data: bars.map((b) => b.name),
        ...axisStyle(theme),
        splitLine: { show: false },
      },
      series: [
        {
          name: th ? 'มูลค่า (THB)' : 'Value (THB)',
          type: 'bar',
          barMaxWidth: 20,
          label: {
            show: true,
            position: 'right',
            color: theme.muted,
            fontSize: 10,
            formatter: (p: { value?: unknown }) => {
              const v = Number(p.value ?? 0);
              return `${v < 0 ? '−' : ''}฿${compact(Math.abs(v), locale)}`;
            },
          },
          data: bars.map((b) => ({
            value: b.value,
            itemStyle: { color: b.color, borderRadius: b.value >= 0 ? [0, 6, 6, 0] : [6, 0, 0, 6] },
          })),
        },
      ],
    };
  }, [rightMode, snapshots, summary, theme, locale, th]);

  const fmtTHB = (v: number) =>
    `฿${v.toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

  return (
    <PageShell className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {th ? 'ความมั่งคั่งสุทธิ (Net Worth)' : 'Net Worth & Multi-Asset Tracker'}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {th
              ? 'รวมพอร์ตหุ้น Dime! อัตโนมัติเข้ากับเงินสด ทองคำ กองทุน คริปโต และหนี้สิน พร้อมบันทึก Snapshot ติดตามการเติบโต'
              : 'Combines your Dime! stock portfolio with cash, gold, funds, crypto, and liabilities — with local growth snapshots.'}
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={recordSnapshot}>
          <Camera className="size-3.5 text-primary" aria-hidden />
          {th ? `บันทึก Snapshot วันนี้ (${snapshots.length})` : `Save Today's Snapshot (${snapshots.length})`}
        </Button>
      </div>

      {/* Asymmetric Bento KPI Top */}
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-[1.35fr_1fr_1fr_1fr]">
        <MotionCard delay={0.03} className="flex flex-col justify-between border-primary/35 p-5">
          <div>
            <p className="text-xs font-medium text-muted-foreground">{th ? 'ความมั่งคั่งสุทธิ (Net Worth)' : 'Total Net Worth'}</p>
            <p className="num mt-1 text-3xl font-extrabold text-primary">{fmtTHB(summary.netWorth)}</p>
            <p className="num mt-1 text-xs text-muted-foreground">
              {th ? `สินทรัพย์รวม ${fmtTHB(summary.totalAssets)}` : `Total Assets ${fmtTHB(summary.totalAssets)}`}
            </p>
          </div>
          <div className="mt-3.5 border-t border-border/50 pt-2.5">
            <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-muted">
              <span
                className="rounded-full bg-primary"
                style={{ width: `${summary.totalAssets > 0 ? (summary.stocksTHB / summary.totalAssets) * 100 : 0}%` }}
              />
              <span className="flex-1 rounded-full bg-positive/75" />
            </div>
          </div>
        </MotionCard>

        <MotionCard delay={0.06} className="flex flex-col justify-between p-5">
          <div>
            <p className="text-xs font-medium text-muted-foreground">{th ? 'พอร์ตหุ้น Dime! (อัตโนมัติ)' : 'Dime! Portfolio (Auto)'}</p>
            <p className="num mt-1 text-2xl font-bold">{fmtTHB(summary.stocksTHB)}</p>
          </div>
          <p className="num mt-3.5 border-t border-border/50 pt-2.5 text-xs text-muted-foreground" data-unmasked>
            {summary.totalAssets > 0 ? `${((summary.stocksTHB / summary.totalAssets) * 100).toFixed(1)}%` : '0%'}{' '}
            {th ? 'ของสินทรัพย์รวม' : 'of total assets'}
          </p>
        </MotionCard>

        <MotionCard delay={0.09} className="flex flex-col justify-between p-5">
          <div>
            <p className="text-xs font-medium text-muted-foreground">{th ? 'สภาพคล่อง (เงินสด)' : 'Cash Liquidity'}</p>
            <p className="num mt-1 text-2xl font-bold text-positive">{fmtTHB(summary.cashTHB)}</p>
          </div>
          <p className="num mt-3.5 border-t border-border/50 pt-2.5 text-xs text-muted-foreground" data-unmasked>
            {summary.liquidityPct.toFixed(1)}% {th ? 'ของสินทรัพย์ทั้งหมด' : 'liquid share'}
          </p>
        </MotionCard>

        <MotionCard delay={0.12} className="flex flex-col justify-between p-5">
          <div>
            <p className="text-xs font-medium text-muted-foreground">{th ? 'หนี้สินรวม' : 'Total Liabilities'}</p>
            <p className={cn('num mt-1 text-2xl font-bold', summary.debtsTHB > 0 ? 'text-negative' : 'text-muted-foreground')}>
              {summary.debtsTHB > 0 ? `−${fmtTHB(summary.debtsTHB)}` : '฿0'}
            </p>
          </div>
          <p className="num mt-3.5 border-t border-border/50 pt-2.5 text-xs text-muted-foreground" data-unmasked>
            {th ? 'อัตราหนี้ต่อสินทรัพย์' : 'Debt / Assets'}: {summary.debtRatioPct.toFixed(1)}%
          </p>
        </MotionCard>
      </div>

      {/* Dual Visual Analytics Studio */}
      <div className="grid gap-5 lg:grid-cols-2">
        <MotionCard delay={0.14} className="space-y-2 p-5">
          <h2 className="text-sm font-semibold">{th ? 'สัดส่วนสินทรัพย์รวมทุกประเภท' : 'Total Asset Allocation'}</h2>
          <EChart option={donutChart} height={295} label="Net Worth Allocation" theme={theme} />
        </MotionCard>

        <MotionCard delay={0.16} className="space-y-2 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">
              {rightMode === 'category'
                ? th
                  ? 'เปรียบเทียบมูลค่าแต่ละหมวด (สินทรัพย์ vs หนี้สิน)'
                  : 'Assets vs Liabilities by Category'
                : th
                  ? 'แนวโน้มความมั่งคั่งสุทธิ (Snapshot History)'
                  : 'Net Worth Snapshot History'}
            </h2>
            <SegmentedControl
              size="sm"
              value={rightMode}
              onChange={setRightMode}
              options={[
                { value: 'category', label: th ? 'แยกหมวด' : 'By Category' },
                { value: 'history', label: th ? 'ประวัติ Snapshot' : 'History' },
              ]}
            />
          </div>
          <AnimatedSwitch viewKey={`${rightMode}-${snapshots.length}`}>
            <EChart option={rightChart} height={295} label="Net Worth Breakdown" theme={theme} />
          </AnimatedSwitch>
        </MotionCard>
      </div>

      {/* Target Wealth Allocation Planner */}
      <Disclosure
        variant="editorial"
        title={
          <span className="inline-flex items-center gap-2 text-xs font-semibold">
            <SlidersHorizontal className="size-3.5 text-primary" aria-hidden />
            {th
              ? 'ตั้งเป้าหมายสัดส่วนความมั่งคั่งรวม & อัตราแปลงค่าเงิน/ทองคำ'
              : 'Target Wealth Allocation & Currency/Gold Conversion Rates'}
          </span>
        }
      >
        <div className="space-y-4 pt-2 text-xs">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border/65 bg-muted/25 p-3">
            <label className="inline-flex items-center gap-1.5">
              <span className="text-muted-foreground">USD/THB:</span>
              <input
                type="number"
                step="0.05"
                min={1}
                value={usdFx}
                onChange={(e) => setUsdFx(Math.max(1, Number(e.target.value) || 34))}
                className="num h-8 w-20 rounded-lg border bg-background px-2 font-bold"
                data-unmasked
              />
            </label>
            <label className="inline-flex items-center gap-1.5">
              <span className="text-muted-foreground">{th ? 'ราคาทองคำ/บาททอง (฿):' : 'Gold / Baht-weight (฿):'}</span>
              <input
                type="number"
                step="100"
                min={1000}
                value={goldPerBahtTHB}
                onChange={(e) => setGoldPerBahtTHB(Math.max(1000, Number(e.target.value) || 44000))}
                className="num h-8 w-24 rounded-lg border bg-background px-2 font-bold"
              />
            </label>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {(
              [
                ['stocks', th ? 'พอร์ตหุ้น Dime!' : 'Stocks'],
                ['cash', th ? 'เงินสด / สภาพคล่อง' : 'Cash'],
                ['gold', th ? 'ทองคำ' : 'Gold'],
                ['fund', th ? 'กองทุนลดหย่อนภาษี' : 'Funds'],
                ['crypto', th ? 'คริปโต' : 'Crypto'],
                ['property', th ? 'อสังหาฯ / อื่นๆ' : 'Real Estate'],
              ] as [WealthBucketKey, string][]
            ).map(([k, lbl]) => {
              const actualPct = summary.totalAssets > 0 ? (summary.byKey[k] / summary.totalAssets) * 100 : 0;
              const targetPct = wealthTargets[k] ?? 0;
              const gapTHB = (summary.totalAssets * targetPct) / 100 - summary.byKey[k];
              return (
                <div key={k} className="space-y-1.5 rounded-xl border border-border/70 bg-background/50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{lbl}</span>
                    <div className="inline-flex items-center gap-1">
                      <span className="text-[10px] text-muted-foreground">{th ? 'เป้า' : 'Target'}</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="1"
                        value={targetPct}
                        onChange={(e) => {
                          const next = { ...wealthTargets, [k]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) };
                          setWealthTargets(next);
                          writePref(TARGET_ALLOC_KEY, next);
                        }}
                        className="num h-7 w-14 rounded border bg-background px-1.5 text-right font-bold"
                        data-unmasked
                      />
                      <span>%</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="num text-muted-foreground" data-unmasked>
                      {th ? 'จริง' : 'Actual'}: {actualPct.toFixed(1)}%
                    </span>
                    <span className={cn('num font-semibold', gapTHB >= 0 ? 'text-primary' : 'text-warn')}>
                      {gapTHB >= 0 ? (th ? `ขาด +${fmtTHB(gapTHB)}` : `+${fmtTHB(gapTHB)}`) : th ? `เกิน ${fmtTHB(Math.abs(gapTHB))}` : `Over ${fmtTHB(Math.abs(gapTHB))}`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Disclosure>

      {/* Manage External Assets with Multi-Currency & Inline Edit */}
      <MotionCard delay={0.18} className="space-y-4 p-5">
        <h2 className="text-sm font-semibold">{th ? 'จัดการสินทรัพย์และหนี้สินนอกพอร์ตหุ้น (รองรับ THB / USD / บาททอง)' : 'Manage External Assets & Liabilities (THB / USD / Gold)'}</h2>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={th ? 'ชื่อรายการ เช่น ทองคำ, บัญชี USD...' : 'Name e.g. Gold, USD Cash...'}
            className="h-10 rounded-xl border bg-background px-3 text-sm"
          />
          <CustomSelect
            value={kind}
            onValueChange={(v) => setKind(v as AssetKind)}
            className="h-10 w-full"
            options={(Object.keys(KIND_META) as AssetKind[]).map((k) => ({
              value: k,
              label: th ? KIND_META[k].th : KIND_META[k].en,
            }))}
          />
          <CustomSelect
            value={unit}
            onValueChange={(v) => setUnit(v as AssetUnit)}
            className="h-10 w-full"
            options={[
              { value: 'THB', label: th ? 'บาท (THB)' : 'THB (฿)' },
              { value: 'USD', label: `USD ($ × ฿${usdFx})` },
              { value: 'GOLD_BAHT', label: th ? `ทองคำ (บาททอง × ฿${compact(goldPerBahtTHB, locale)})` : `Gold Baht (× ฿${compact(goldPerBahtTHB, locale)})` },
            ]}
          />
          <input
            type="number"
            min={0}
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addAsset()}
            placeholder={
              unit === 'USD'
                ? th
                  ? 'จำนวน USD ($)'
                  : 'Amount (USD)'
                : unit === 'GOLD_BAHT'
                  ? th
                    ? 'น้ำหนัก (บาททอง)'
                    : 'Gold Weight (Baht)'
                  : th
                    ? 'มูลค่า (บาท)'
                    : 'Amount (THB)'
            }
            className="num h-10 rounded-xl border bg-background px-3 text-sm"
          />
          <Button onClick={addAsset} className="h-10 rounded-xl">
            <Plus className="size-4" aria-hidden />
            {th ? 'เพิ่มรายการ' : 'Add Item'}
          </Button>
        </div>

        <div className="grid gap-2.5 md:grid-cols-2">
          <div className="flex items-center justify-between rounded-xl border border-primary/25 bg-primary/8 px-4 py-3 text-sm">
            <div className="flex items-center gap-2.5">
              <Landmark className="size-4 text-primary" aria-hidden />
              <div>
                <p className="font-semibold">{th ? 'พอร์ตหุ้น Dime! (คำนวณอัตโนมัติ)' : 'Dime! Stock Portfolio (Auto)'}</p>
                <p className="text-xs text-muted-foreground">
                  {data.positions.length} {th ? 'หลักทรัพย์' : 'holdings'}
                </p>
              </div>
            </div>
            <span className="num font-bold text-primary">{fmtTHB(summary.stocksTHB)}</span>
          </div>

          {assets.map((a) => {
            const isEd = editingId === a.id;
            const resolvedTHB = toTHB(a);
            const unitBadge =
              a.unit === 'USD' && a.rawQty !== undefined
                ? ` · $${a.rawQty.toLocaleString(locale)}`
                : a.unit === 'GOLD_BAHT' && a.rawQty !== undefined
                  ? ` · ${a.rawQty} ${th ? 'บาททอง' : 'baht-gold'}`
                  : '';
            return (
              <div
                key={a.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-border/75 bg-background/40 px-4 py-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold">{a.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {th ? KIND_META[a.kind].th : KIND_META[a.kind].en}
                    {unitBadge}
                  </p>
                </div>
                {isEd ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={editVal}
                      onChange={(e) => setEditVal(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const v = Number(editVal);
                          if (v > 0) {
                            save(
                              assets.map((x) =>
                                x.id === a.id
                                  ? {
                                      ...x,
                                      amountTHB:
                                        x.unit === 'USD'
                                          ? Math.round(v * usdFx)
                                          : x.unit === 'GOLD_BAHT'
                                            ? Math.round(v * goldPerBahtTHB)
                                            : v,
                                      rawQty: x.unit && x.unit !== 'THB' ? v : undefined,
                                    }
                                  : x,
                              ),
                            );
                            setEditingId(null);
                          }
                        }
                      }}
                      className="num h-8 w-28 rounded-lg border bg-background px-2 text-xs font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const v = Number(editVal);
                        if (v > 0) {
                          save(
                            assets.map((x) =>
                              x.id === a.id
                                ? {
                                    ...x,
                                    amountTHB:
                                      x.unit === 'USD'
                                        ? Math.round(v * usdFx)
                                        : x.unit === 'GOLD_BAHT'
                                          ? Math.round(v * goldPerBahtTHB)
                                          : v,
                                    rawQty: x.unit && x.unit !== 'THB' ? v : undefined,
                                  }
                                : x,
                            ),
                          );
                          setEditingId(null);
                          toast.success(th ? 'อัปเดตยอดแล้ว' : 'Updated amount');
                        }
                      }}
                      className="rounded-lg bg-primary p-1.5 text-primary-foreground"
                      aria-label="Save"
                    >
                      <Check className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                      aria-label="Cancel"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span className={cn('num font-bold', a.kind === 'debt' ? 'text-negative' : '')}>
                      {a.kind === 'debt' ? '−' : ''}
                      {fmtTHB(resolvedTHB)}
                    </span>
                    <button
                      type="button"
                      aria-label="Edit"
                      onClick={() => {
                        setEditingId(a.id);
                        setEditVal(String(a.unit && a.unit !== 'THB' && a.rawQty !== undefined ? a.rawQty : a.amountTHB));
                      }}
                      className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <Pencil className="size-3.5" aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label="Delete"
                      onClick={() => save(assets.filter((x) => x.id !== a.id))}
                      className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-danger"
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </MotionCard>
    </PageShell>
  );
}
