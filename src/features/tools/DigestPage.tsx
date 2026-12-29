import { useMemo, useState } from 'react';
import { ArrowLeftRight, CalendarCheck2, ChevronLeft, ChevronRight, Coins, ShoppingBag, Sparkles } from 'lucide-react';
import { usePrefs } from '@/app/prefs';
import { openTickerDrawer } from '@/app/tickerDrawerStore';
import { usePortfolioData } from './usePortfolioData';
import { usesStatementDividends } from '@/domain/otherBroker';
import { AnimatedSwitch, PageShell, MotionCard } from '@/components/ui/page-motion';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { TickerLogo } from '@/components/TickerLogo';
import { useLogoVersion } from '@/lib/tickerLogos';
import { formatOptionLabel, isOptionTx, OPTIONS_BUCKET } from '@/domain/options';
import { CustomSelect } from '@/components/ui/select';
import { Disclosure } from '@/components/ui/disclosure';
import { EChart } from '@/features/dashboard/charts/EChart';
import { buildCleanDonut } from '@/features/dashboard/charts/donut';
import { useChartTheme, withAlpha } from '@/features/dashboard/charts/theme';
import type { ChartOption } from '@/features/dashboard/charts/echarts';
import { axisLabelFmt, axisStyle, compact, money, monthLabel, shadowTooltip } from '@/features/dashboard/fmt';
import { cn } from '@/lib/cn';

const n = (v: string | null | undefined) => (v ? Number(v) || 0 : 0);

type SideChartMode = 'donut' | 'bars';

export function DigestPage() {
  const locale = usePrefs((s) => s.locale);
  const optionMode = usePrefs((s) => s.optionMode);
  const th = locale === 'th';
  const data = usePortfolioData();
  const theme = useChartTheme();
  const logoVer = useLogoVersion();

  const months = useMemo(() => {
    const set = new Set<string>();
    for (const t of data.transactions) set.add(t.tradeDate.slice(0, 7));
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [data.transactions]);

  const [pickedMonth, setPickedMonth] = useState<string | null>(null);
  const [sideMode, setSideMode] = useState<SideChartMode>('donut');
  const month = (pickedMonth && months.includes(pickedMonth) ? pickedMonth : months[0]) ?? '';
  const monthIdx = months.indexOf(month);

  const digest = useMemo(() => {
    if (!month) return null;
    const txVal = (t: (typeof data.transactions)[number]) =>
      t.total.thb ? n(t.total.thb) : t.currency === 'THB' ? n(t.total.ccy) : n(t.total.ccy) * data.latestFx;

    const txs = data.transactions
      .filter((t) => t.tradeDate.startsWith(month))
      .sort((a, b) => b.tradeDate.localeCompare(a.tradeDate));
    const buys = txs.filter((t) => t.type === 'BUY');
    const sells = txs.filter((t) => t.type === 'SEL');

    const buyTHB = buys.reduce((s, t) => s + txVal(t), 0);
    const sellTHB = sells.reduce((s, t) => s + txVal(t), 0);
    const netFlowTHB = buyTHB - sellTHB;

    // Prior month for MoM comparison
    const prevMonth = monthIdx >= 0 && monthIdx + 1 < months.length ? months[monthIdx + 1] : null;
    const prevBuyTHB = prevMonth
      ? data.transactions
          .filter((t) => t.type === 'BUY' && t.tradeDate.startsWith(prevMonth))
          .reduce((s, t) => s + txVal(t), 0)
      : null;
    const buyMomPct = prevBuyTHB && prevBuyTHB > 0 ? ((buyTHB - prevBuyTHB) / prevBuyTHB) * 100 : null;

    // Top bought ticker this month (respect optionMode='group' so option contracts fold into OPTIONS)
    const bySym = new Map<string, number>();
    for (const t of buys) {
      const key = optionMode === 'group' && isOptionTx(t) ? OPTIONS_BUCKET : t.symbol;
      bySym.set(key, (bySym.get(key) ?? 0) + txVal(t));
    }
    const topBought = [...bySym.entries()].sort((a, b) => b[1] - a[1]);

    // Monthly FX avg vs All-time FX avg
    const fxOfList = (list: typeof data.transactions) => {
      let usd = 0;
      let thb = 0;
      for (const t of list) {
        if (t.currency === 'USD' && t.gross.thb && n(t.gross.ccy) > 0) {
          usd += n(t.gross.ccy);
          thb += n(t.gross.thb);
        }
      }
      return usd > 0 ? thb / usd : null;
    };
    const monthFx = fxOfList(buys);
    const allFx = fxOfList(data.transactions.filter((t) => t.type === 'BUY'));

    // Dividends this month
    const divTHB =
      data.dividends
        .filter((d) => d.payDate.startsWith(month))
        .reduce((s, d) => s + n(d.netUSD) * (n(d.fxAtPay) || data.latestFx), 0) +
      data.thaiDividends
        .filter((d) => d.payDate.startsWith(month))
        .reduce((s, d) => s + (n(d.grossTHB) - n(d.whtTHB)), 0) +
      (usesStatementDividends(data.dividends)
        ? data.statementDividends
            .filter((d) => d.payDate.startsWith(month))
            .reduce((s, d) => s + d.netUSD * d.fx, 0)
        : 0);

    // Last 12 months trend (buys + sells + net)
    const recent12 = [...months].slice(0, 12).reverse();
    const recentSeries = recent12.map((m) =>
      Math.round(
        data.transactions
          .filter((t) => t.type === 'BUY' && t.tradeDate.startsWith(m))
          .reduce((s, t) => s + txVal(t), 0),
      ),
    );
    const recentSells = recent12.map((m) =>
      Math.round(
        data.transactions
          .filter((t) => t.type === 'SEL' && t.tradeDate.startsWith(m))
          .reduce((s, t) => s + txVal(t), 0),
      ),
    );
    const recentNet = recent12.map((_, i) => (recentSeries[i] ?? 0) - (recentSells[i] ?? 0));
    const avgBuy12 = recentSeries.length > 0 ? recentSeries.reduce((a, b) => a + b, 0) / recentSeries.length : 0;

    return {
      txs,
      buys,
      sells,
      buyTHB,
      sellTHB,
      netFlowTHB,
      buyMomPct,
      topBought,
      monthFx,
      allFx,
      divTHB,
      recent12,
      recentSeries,
      recentSells,
      recentNet,
      avgBuy12,
    };
  }, [month, monthIdx, months, data, optionMode]);

  const trendChart = useMemo<ChartOption>(
    () => ({
      tooltip: {
        ...shadowTooltip(theme),
        valueFormatter: (v: number) => `฿${money(v, locale, 0)}`,
      },
      legend: { top: 0, textStyle: { color: theme.fg, fontSize: 11 }, icon: 'roundRect', itemWidth: 12, itemHeight: 8 },
      grid: { left: 10, right: 16, top: 34, bottom: 24, containLabel: true },
      xAxis: {
        type: 'category',
        data: (digest?.recent12 ?? []).map((m) => monthLabel(m, locale)),
        ...axisStyle(theme),
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => `฿${compact(v, locale)}`),
      },
      series: [
        {
          name: th ? 'ยอดซื้อ (THB)' : 'Bought (THB)',
          type: 'bar',
          barMaxWidth: 24,
          itemStyle: { color: theme.primary, borderRadius: [6, 6, 0, 0] },
          data: (digest?.recentSeries ?? []).map((v, i) => ({
            value: v,
            itemStyle: {
              color: digest?.recent12[i] === month ? theme.primary : withAlpha(theme.primary, 0.38),
              borderRadius: [6, 6, 0, 0],
            },
          })),
          ...(digest && digest.avgBuy12 > 0
            ? {
                markLine: {
                  silent: true,
                  symbol: 'none',
                  lineStyle: { color: theme.muted, type: 'dashed' as const, width: 1.5 },
                  label: {
                    position: 'insideEndTop',
                    color: theme.muted,
                    fontSize: 10,
                    backgroundColor: theme.card,
                    padding: [2, 5],
                    borderRadius: 4,
                    formatter: () => `${th ? 'เฉลี่ย' : 'Avg'} ฿${compact(digest.avgBuy12, locale)}`,
                  },
                  data: [{ yAxis: Math.round(digest.avgBuy12) }],
                },
              }
            : {}),
        },
        {
          name: th ? 'ยอดขาย (THB)' : 'Sold (THB)',
          type: 'bar',
          barMaxWidth: 18,
          itemStyle: { color: theme.negative, borderRadius: [6, 6, 0, 0] },
          data: digest?.recentSells ?? [],
        },
        {
          name: th ? 'เงินลงทุนสุทธิ' : 'Net Flow',
          type: 'line',
          smooth: true,
          symbolSize: 5,
          itemStyle: { color: theme.accent },
          lineStyle: { width: 2, color: theme.accent },
          data: digest?.recentNet ?? [],
        },
      ],
    }),
    [digest, month, th, theme, locale],
  );

  const monthDonut = useMemo<ChartOption>(() => {
    if (!digest) return {};
    const top = digest.topBought.slice(0, 6);
    const rest = digest.topBought.slice(6).reduce((s, [, v]) => s + v, 0);
    const pieData = [
      ...top.map(([sym, v]) => ({ name: sym, value: Math.round(v) })),
      ...(rest > 0 ? [{ name: th ? 'อื่นๆ' : 'Others', value: Math.round(rest) }] : []),
    ];
    return buildCleanDonut({
      data: pieData,
      theme,
      centerText: `฿${compact(digest.buyTHB, locale)}`,
      centerSubtext: `${digest.buys.length} ${th ? 'ไม้' : 'buys'}`,
      formatValue: (v) => `฿${money(v, locale, 0)}`,
      tickerLogos: true,
      compact: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digest, theme, locale, th, logoVer]);

  const fmtTHB = (v: number) =>
    `฿${v.toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

  const formatMonthLabel = (ym: string) => {
    const [y, m] = ym.split('-').map(Number);
    if (!y || !m) return ym;
    const d = new Date(y, m - 1, 1);
    return d.toLocaleDateString(th ? 'th-TH' : 'en-US', { month: 'long', year: 'numeric' });
  };

  return (
    <PageShell className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {th ? 'สรุปพอร์ตรายเดือน (Monthly Digest)' : 'Monthly Portfolio Digest'}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {th
              ? 'สรุปภาพรวมการลงทุนรายเดือนแบบภาษาคน เทียบกับเดือนก่อน ดูสัดส่วนที่เติม และเจาะรายการซื้อขายทุกไม้'
              : 'Your personal monthly investing newsletter — MoM deltas, FX execution vs average, and full trade log.'}
          </p>
        </div>

        {months.length > 0 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={monthIdx >= months.length - 1}
              onClick={() => monthIdx + 1 < months.length && setPickedMonth(months[monthIdx + 1]!)}
              aria-label={th ? 'เดือนก่อนหน้า' : 'Previous month'}
              className="flex size-10 items-center justify-center rounded-xl border border-border/80 bg-card text-muted-foreground transition hover:text-foreground disabled:opacity-35"
            >
              <ChevronLeft className="size-4" />
            </button>
            <CustomSelect
              value={month}
              onValueChange={setPickedMonth}
              aria-label={th ? 'เลือกเดือน' : 'Select month'}
              className="h-10 min-w-[190px]"
              options={months.map((m) => ({ value: m, label: formatMonthLabel(m) }))}
            />
            <button
              type="button"
              disabled={monthIdx <= 0}
              onClick={() => monthIdx > 0 && setPickedMonth(months[monthIdx - 1]!)}
              aria-label={th ? 'เดือนถัดไป' : 'Next month'}
              className="flex size-10 items-center justify-center rounded-xl border border-border/80 bg-card text-muted-foreground transition hover:text-foreground disabled:opacity-35"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        )}
      </div>

      {digest && (
        <>
          {/* Narrative Highlight Card */}
          <MotionCard delay={0.03} className="border-l-4 border-l-primary bg-card p-5">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                <Sparkles className="size-5" aria-hidden />
              </span>
              <div className="space-y-1">
                <p className="text-xs font-semibold tracking-wide text-primary uppercase">
                  {formatMonthLabel(month)}
                </p>
                <p className="text-base leading-relaxed font-medium text-foreground">
                  {th ? (
                    <>
                      เดือนนี้คุณเข้าซื้อทั้งหมด <span className="num font-bold text-primary">{digest.buys.length} ครั้ง</span> รวม{' '}
                      <span className="num font-bold">{fmtTHB(digest.buyTHB)}</span>
                      {digest.topBought[0] && (
                        <>
                          {' '}
                          โดยเติมหนักสุดที่{' '}
                          <button
                            type="button"
                            onClick={() => openTickerDrawer(digest.topBought[0]![0])}
                            className="font-bold text-primary underline underline-offset-2"
                          >
                            {digest.topBought[0][0]}
                          </button>{' '}
                          ({fmtTHB(digest.topBought[0][1])})
                        </>
                      )}
                      {digest.monthFx && digest.allFx && (
                        <>
                          {' '}
                          · ได้เรทแลกเงินเฉลี่ย <span className="num font-semibold">฿{digest.monthFx.toFixed(2)}</span> (
                          {digest.monthFx <= digest.allFx ? 'ดีกว่า' : 'สูงกว่า'}ค่าเฉลี่ยพอร์ต{' '}
                          <span className="num font-semibold">
                            {Math.abs(digest.monthFx - digest.allFx).toFixed(2)} บาท
                          </span>
                          )
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      You made <span className="num font-bold text-primary">{digest.buys.length} buys</span> totaling{' '}
                      <span className="num font-bold">{fmtTHB(digest.buyTHB)}</span>
                      {digest.topBought[0] && (
                        <>
                          , led by{' '}
                          <button
                            type="button"
                            onClick={() => openTickerDrawer(digest.topBought[0]![0])}
                            className="font-bold text-primary underline underline-offset-2"
                          >
                            {digest.topBought[0][0]}
                          </button>{' '}
                          ({fmtTHB(digest.topBought[0][1])})
                        </>
                      )}
                      {digest.monthFx && digest.allFx && (
                        <>
                          {' '}
                          · Avg FX <span className="num font-semibold">฿{digest.monthFx.toFixed(2)}</span> (
                          {digest.monthFx <= digest.allFx ? 'better' : 'higher'} than all-time avg by{' '}
                          <span className="num font-semibold">฿{Math.abs(digest.monthFx - digest.allFx).toFixed(2)}</span>)
                        </>
                      )}
                    </>
                  )}
                </p>
              </div>
            </div>
          </MotionCard>

          {/* 4 KPI Strip with MoM delta */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MotionCard delay={0.06} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <ShoppingBag className="size-3.5 text-primary" aria-hidden />
                  {th ? 'ยอดซื้อเดือนนี้' : 'Bought This Month'}
                </p>
                {digest.buyMomPct !== null && (
                  <span
                    className={cn(
                      'num rounded-full px-2 py-0.5 text-[10px] font-bold',
                      digest.buyMomPct >= 0 ? 'bg-positive/12 text-positive' : 'bg-muted text-muted-foreground',
                    )}
                    data-unmasked
                  >
                    {digest.buyMomPct >= 0 ? '+' : ''}
                    {digest.buyMomPct.toFixed(0)}% MoM
                  </span>
                )}
              </div>
              <p className="num mt-1 text-2xl font-extrabold">{fmtTHB(digest.buyTHB)}</p>
              <p className="num text-xs text-muted-foreground">
                {th ? `${digest.buys.length} รายการซื้อ` : `${digest.buys.length} buy orders`}
              </p>
            </MotionCard>

            <MotionCard delay={0.09} className="p-4">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CalendarCheck2 className="size-3.5 text-primary" aria-hidden />
                {th ? 'ยอดขาย / กระแสสุทธิ' : 'Sold / Net Flow'}
              </p>
              <p className="num mt-1 text-2xl font-extrabold">{fmtTHB(digest.sellTHB)}</p>
              <p className="num text-xs text-muted-foreground">
                {th ? 'สุทธิ' : 'Net'}: {digest.netFlowTHB >= 0 ? '+' : '−'}
                {fmtTHB(Math.abs(digest.netFlowTHB))} ({digest.sells.length} {th ? 'ขาย' : 'sells'})
              </p>
            </MotionCard>

            <MotionCard delay={0.12} className="p-4">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <ArrowLeftRight className="size-3.5 text-primary" aria-hidden />
                {th ? 'เรทค่าเงินเฉลี่ยเดือนนี้' : 'Month Avg FX'}
              </p>
              <p className="num mt-1 text-2xl font-extrabold">
                {digest.monthFx ? `฿${digest.monthFx.toFixed(2)}` : '–'}
              </p>
              <p
                className={cn(
                  'num text-xs',
                  digest.monthFx && digest.allFx && digest.monthFx <= digest.allFx
                    ? 'text-positive'
                    : 'text-muted-foreground',
                )}
              >
                {digest.allFx ? `${th ? 'เฉลี่ยรวม' : 'All-time'}: ฿${digest.allFx.toFixed(2)}` : '–'}
              </p>
            </MotionCard>

            <MotionCard delay={0.15} className="p-4">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Coins className="size-3.5 text-primary" aria-hidden />
                {th ? 'ปันผลรับเดือนนี้' : 'Dividends Received'}
              </p>
              <p className="num mt-1 text-2xl font-extrabold text-positive">{fmtTHB(digest.divTHB)}</p>
              <p className="text-xs text-muted-foreground">{th ? 'สุทธิหลังหักภาษี' : 'Net after WHT'}</p>
            </MotionCard>
          </div>

          {/* Chart + Interactive Monthly Breakdown */}
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
            <MotionCard delay={0.18} className="space-y-2 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">{th ? 'จังหวะซื้อ-ขาย & กระแสเงินสุทธิ 12 เดือน' : 'Last 12 Months Buy, Sell & Net Flow'}</h2>
                <span className="text-[11px] text-muted-foreground">
                  {th ? 'คลิกแท่งเพื่อสลับเดือน' : 'Click bar to switch month'}
                </span>
              </div>
              <EChart
                option={trendChart}
                height={285}
                label="Monthly DCA Trend"
                theme={theme}
                onClick={(p) => {
                  const idx = digest.recent12.findIndex((m) => monthLabel(m, locale) === p.name);
                  if (idx >= 0 && digest.recent12[idx]) setPickedMonth(digest.recent12[idx]);
                }}
              />
            </MotionCard>

            <MotionCard delay={0.2} className="flex flex-col space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">{th ? 'สัดส่วนหุ้นที่ซื้อเดือนนี้' : 'Monthly Buys Breakdown'}</h2>
                <SegmentedControl
                  size="sm"
                  value={sideMode}
                  onChange={setSideMode}
                  options={[
                    { value: 'donut', label: th ? 'โดนัท' : 'Donut' },
                    { value: 'bars', label: th ? 'รายการ' : 'List' },
                  ]}
                />
              </div>
              {digest.topBought.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  {th ? 'ไม่มีรายการซื้อในเดือนนี้' : 'No buy orders this month'}
                </p>
              ) : (
                <AnimatedSwitch viewKey={`${sideMode}-${month}`} className="flex flex-1 flex-col">
                  {sideMode === 'donut' ? (
                    <EChart
                      option={monthDonut}
                      height={265}
                      fill
                      label="Monthly Buy Donut"
                      theme={theme}
                      onClick={(p) => {
                        if (p.name && p.name !== 'อื่นๆ' && p.name !== 'Others') openTickerDrawer(p.name);
                      }}
                    />
                  ) : (
                    <div className="space-y-2.5 pt-1">
                      {digest.topBought.slice(0, 8).map(([sym, val]) => {
                        const share = digest.buyTHB > 0 ? (val / digest.buyTHB) * 100 : 0;
                        return (
                          <div key={sym} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <button
                                type="button"
                                onClick={() => openTickerDrawer(sym)}
                                className="inline-flex items-center gap-1.5 font-bold hover:text-primary hover:underline"
                              >
                                <TickerLogo symbol={sym} size="xs" />
                                {formatOptionLabel(sym, true)}
                              </button>
                              <span className="num font-medium">
                                {fmtTHB(val)} <span className="text-muted-foreground">({share.toFixed(0)}%)</span>
                              </span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                              <div className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </AnimatedSwitch>
              )}
            </MotionCard>
          </div>

          {/* Complete Month Trade Log */}
          <Disclosure
            variant="editorial"
            title={th ? `รายการซื้อขายทั้งหมดในเดือน ${formatMonthLabel(month)} (${digest.txs.length} รายการ)` : `All Trades in ${formatMonthLabel(month)} (${digest.txs.length})`}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="py-2 font-medium">{th ? 'วันที่' : 'Date'}</th>
                    <th className="py-2 font-medium">{th ? 'ประเภท' : 'Side'}</th>
                    <th className="py-2 font-medium">{th ? 'หลักทรัพย์' : 'Ticker'}</th>
                    <th className="py-2 text-right font-medium">{th ? 'จำนวนหุ้น' : 'Units'}</th>
                    <th className="py-2 text-right font-medium">{th ? 'ราคา' : 'Price'}</th>
                    <th className="py-2 text-right font-medium">{th ? 'มูลค่า (THB)' : 'Total (THB)'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {digest.txs.map((t) => {
                    const valTHB = t.total.thb ? n(t.total.thb) : n(t.total.ccy) * data.latestFx;
                    return (
                      <tr key={t.id} className="hover:bg-muted/25">
                        <td className="num py-2 text-muted-foreground">{t.tradeDate}</td>
                        <td className="py-2">
                          <span
                            className={cn(
                              'rounded px-1.5 py-0.5 text-[10px] font-bold',
                              t.type === 'BUY' ? 'bg-positive/15 text-positive' : 'bg-negative/15 text-negative',
                            )}
                          >
                            {t.type}
                          </span>
                        </td>
                        <td className="py-2 font-bold">
                          <button
                            type="button"
                            onClick={() => openTickerDrawer(t.symbol)}
                            className="inline-flex items-center gap-1.5 hover:text-primary hover:underline"
                          >
                            <TickerLogo symbol={t.symbol} size="xs" />
                            {formatOptionLabel(t.symbol, true)}
                          </button>
                        </td>
                        <td className="num py-2 text-right">{Number(t.units).toLocaleString(locale, { maximumFractionDigits: 4 })}</td>
                        <td className="num py-2 text-right text-muted-foreground">
                          {t.currency === 'THB' ? '฿' : '$'}
                          {Number(t.effectivePrice).toFixed(2)}
                        </td>
                        <td className="num py-2 text-right font-semibold">{fmtTHB(valTHB)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Disclosure>
        </>
      )}
    </PageShell>
  );
}
