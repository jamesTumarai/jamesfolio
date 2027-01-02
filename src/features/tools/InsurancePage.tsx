import { useMemo, useState } from 'react';
import { Info } from 'lucide-react';
import { usePrefs } from '@/app/prefs';
import { usePortfolioData } from './usePortfolioData';
import { PageShell, MotionCard } from '@/components/ui/page-motion';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { TickerLogo } from '@/components/TickerLogo';
import { Slider } from '@/components/ui/slider';
import { EChart } from '@/features/dashboard/charts/EChart';
import { useChartTheme } from '@/features/dashboard/charts/theme';
import type { ChartOption } from '@/features/dashboard/charts/echarts';
import { axisLabelFmt, axisStyle, compact, money, shadowTooltip } from '@/features/dashboard/fmt';
import { PriceDate } from '@/features/holdings/LatestPrice';
import { outcomeAt, summarizePut, type PutPlan } from '@/domain/insurance';
import { readPref, writePref } from '@/lib/safeStorage';
import { cn } from '@/lib/cn';

const PREF_KEY = 'jamesfolio.insurance.v1';
const STEPS = [20, 10, 0, -10, -20, -30, -40, -50];

interface PutForm {
  strike: string;
  premium: string;
  contracts: string;
}

const EMPTY: PutForm = { strike: '', premium: '', contracts: '' };

export function InsurancePage() {
  const locale = usePrefs((s) => s.locale);
  const th = locale === 'th';
  const data = usePortfolioData();
  const theme = useChartTheme();

  const [ccy, setCcy] = useState<'THB' | 'USD'>('THB');
  const [selected, setSelected] = useState<string | null>(null);
  const [forms, setForms] = useState(() => readPref<Record<string, PutForm>>(PREF_KEY, {}));
  const [movePct, setMovePct] = useState(-20);

  const stocks = useMemo(
    () => data.positions.filter((p) => p.instrument === 'STOCK' && p.market === 'OFFSHORE' && p.priceCcy > 0),
    [data.positions],
  );
  const pos = stocks.find((p) => p.symbol === selected) ?? stocks[0];
  const symbol = pos?.symbol ?? '';
  const form = forms[symbol] ?? EMPTY;
  const units = pos?.units ?? 0;
  const priceNow = pos?.priceCcy ?? 0;

  const setField = (key: keyof PutForm, value: string) => {
    const next = { ...forms, [symbol]: { ...form, [key]: value } };
    setForms(next);
    writePref(PREF_KEY, next);
  };

  const plan = useMemo<PutPlan | null>(() => {
    const strike = Number(form.strike);
    const premium = Number(form.premium);
    const contracts = Number(form.contracts);
    if (!(strike > 0) || !(premium > 0) || !(contracts > 0) || !Number.isInteger(contracts)) return null;
    return { shares: units, strike, premium, contracts };
  }, [form.strike, form.premium, form.contracts, units]);

  const fx = data.latestFx || 34;
  const rate = ccy === 'THB' ? fx : 1;
  const sym = ccy === 'THB' ? '฿' : '$';
  const fmtVal = (usd: number) => `${sym}${money(usd * rate, locale, 0)}`;
  const fmtSigned = (usd: number) => `${usd >= 0 ? '+' : '−'}${fmtVal(Math.abs(usd))}`;

  const summary = plan ? summarizePut(plan) : null;
  const target = priceNow * (1 + movePct / 100);
  const atTarget = plan ? outcomeAt(plan, target) : null;
  const rows = plan ? STEPS.map((pct) => ({ pct, ...outcomeAt(plan, priceNow * (1 + pct / 100)) })) : [];

  const chart = useMemo<ChartOption>(() => {
    if (!plan) return {};
    const points = Array.from({ length: 15 }, (_, i) => outcomeAt(plan, priceNow * (0.5 + i * 0.05)));
    return {
      tooltip: { ...shadowTooltip(theme), valueFormatter: (v: number) => `${sym}${money(v, locale, 0)}` },
      legend: { top: 0, textStyle: { color: theme.fg, fontSize: 11 }, icon: 'roundRect', itemWidth: 12, itemHeight: 8 },
      grid: { left: 10, right: 18, top: 34, bottom: 22, containLabel: true },
      xAxis: {
        type: 'category',
        data: points.map((p) => `$${p.price.toFixed(0)}`),
        ...axisStyle(theme),
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        scale: true,
        ...axisStyle(theme),
        axisLabel: axisLabelFmt(theme, (v: number) => `${sym}${compact(v, locale)}`),
      },
      series: [
        {
          name: th ? 'ไม่มีประกัน' : 'Without put',
          type: 'line',
          symbolSize: 6,
          itemStyle: { color: theme.info },
          lineStyle: { width: 2, type: 'dashed', color: theme.info },
          data: points.map((p) => Math.round(p.stock * rate)),
        },
        {
          name: th ? 'มีประกัน' : 'With put',
          type: 'line',
          symbolSize: 6,
          itemStyle: { color: theme.positive },
          lineStyle: { width: 2.5, color: theme.positive },
          areaStyle: { opacity: 0.14, color: theme.positive },
          data: points.map((p) => Math.round(p.withPut * rate)),
        },
      ],
    };
  }, [plan, priceNow, rate, sym, theme, th, locale]);

  const fields = [
    ['strike', th ? 'Strike (ราคาที่ประกัน, $)' : 'Strike ($)', 'any'],
    ['premium', th ? 'ราคา put ต่อหุ้น ($)' : 'Put price per share ($)', 'any'],
    ['contracts', th ? 'จำนวนสัญญา (1 = 100 หุ้น)' : 'Contracts (1 = 100 shares)', '1'],
  ] as const;

  return (
    <PageShell className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{th ? 'ประกันพอร์ตด้วย Put' : 'Portfolio Insurance (Put)'}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {th
              ? 'ใส่ put ที่สนใจ แล้วดูว่าถ้าหุ้นลง พอร์ตเหลือเท่าไรในวันหมดอายุ'
              : 'Enter a put and see what the holding is worth on its expiry day if the stock falls.'}
          </p>
        </div>
        <SegmentedControl
          size="sm"
          value={ccy}
          onChange={setCcy}
          ariaLabel={th ? 'สกุลเงิน' : 'Currency'}
          options={[
            { value: 'THB', label: 'THB (฿)' },
            { value: 'USD', label: 'USD ($)' },
          ]}
        />
      </div>

      {!data.loading && stocks.length === 0 && (
        <MotionCard className="p-5">
          <p className="py-8 text-center text-sm text-muted-foreground">
            {th ? 'ยังไม่มีหุ้นสหรัฐที่ถืออยู่' : 'No US stocks held.'}
          </p>
        </MotionCard>
      )}

      <div className="flex flex-wrap gap-1.5">
        {stocks.map((p) => (
          <button
            key={p.symbol}
            type="button"
            onClick={() => setSelected(p.symbol)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all',
              p.symbol === symbol
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-border/75 bg-card text-muted-foreground hover:border-foreground/25 hover:text-foreground',
            )}
          >
            <TickerLogo symbol={p.symbol} size="xs" />
            {p.symbol}
          </button>
        ))}
      </div>

      {pos && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)]">
          <MotionCard delay={0.04} className="space-y-4 p-5">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-sm font-semibold">{th ? `ตั้งค่า put: ${symbol}` : `Put for ${symbol}`}</h2>
              <div className="num text-right text-xs text-muted-foreground">
                <div>
                  {units.toLocaleString(locale, { maximumFractionDigits: 4 })} {th ? 'หุ้น' : 'shares'} @ ${priceNow.toFixed(2)}
                </div>
                <PriceDate p={pos} locale={locale} />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              {fields.map(([key, label, step]) => (
                <label key={key} className="flex flex-col justify-between space-y-1 text-xs">
                  <span className="text-muted-foreground">{label}</span>
                  <input
                    type="number"
                    min={0}
                    step={step}
                    value={form[key]}
                    onChange={(e) => setField(key, e.target.value)}
                    className="num h-10 w-full rounded-xl border bg-background px-3 text-sm font-bold"
                    data-testid={`put-${key}`}
                  />
                </label>
              ))}
            </div>

            <Slider
              value={movePct}
              min={-60}
              max={30}
              step={1}
              onChange={setMovePct}
              label={th ? `ถ้า ${symbol} ไปอยู่ที่` : `If ${symbol} ends at`}
              valueLabel={`$${target.toFixed(2)} (${movePct >= 0 ? '+' : ''}${movePct}%)`}
              minLabel="−60%"
              maxLabel="+30%"
            />

            <p className="flex items-start gap-2 rounded-xl bg-muted/45 p-3 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span>
                {th
                  ? 'คิดมูลค่า ณ วันหมดอายุเท่านั้น ยังไม่รวมค่าธรรมเนียมและภาษี ก่อนวันหมดอายุราคา put จะต่างจากนี้ และค่า put เสียทั้งหมดถ้าหุ้นปิดสูงกว่า strike'
                  : 'Value on expiry day only, before fees and tax. Before expiry the put trades at a different price, and it expires worthless if the stock closes above the strike.'}
              </span>
            </p>
          </MotionCard>

          <div className="space-y-4">
            {!plan || !summary || !atTarget ? (
              <MotionCard delay={0.06} className="p-5">
                <p className="py-12 text-center text-sm text-muted-foreground">
                  {th
                    ? 'กรอก strike, ราคา put และจำนวนสัญญา (จำนวนเต็ม) จากแอพโบรกเกอร์ก่อน'
                    : 'Enter the strike, put price and a whole number of contracts from your broker first.'}
                </p>
              </MotionCard>
            ) : (
              <>
                <div className="grid gap-3.5 sm:grid-cols-3">
                  <MotionCard delay={0.06} className="space-y-2.5 p-4">
                    <span className="inline-block rounded-md bg-muted px-2 py-0.5 text-[11px] font-bold">
                      {th ? 'ค่าประกัน' : 'Cost'}
                    </span>
                    <p className="num text-xl font-extrabold text-warn" data-testid="put-cost">
                      {fmtVal(summary.cost)}
                    </p>
                    <p className="num border-t border-border/50 pt-2 text-xs text-muted-foreground" data-unmasked>
                      {((summary.cost / (units * priceNow)) * 100).toFixed(1)}% {th ? 'ของมูลค่าหุ้น' : 'of the holding'}
                    </p>
                  </MotionCard>

                  <MotionCard delay={0.09} className="space-y-2.5 p-4">
                    <span className="inline-block rounded-md bg-muted px-2 py-0.5 text-[11px] font-bold">
                      {th ? 'คลุมหุ้น' : 'Covered'}
                    </span>
                    <p className="num text-xl font-extrabold">
                      {((summary.coveredShares / units) * 100).toFixed(0)}%
                    </p>
                    <p
                      className={cn(
                        'num border-t border-border/50 pt-2 text-xs',
                        summary.extraShares > 0 ? 'text-warn' : 'text-muted-foreground',
                      )}
                    >
                      {summary.extraShares > 0
                        ? th
                          ? `เกินหุ้นที่ถือ ${summary.extraShares.toFixed(1)} หุ้น ส่วนนี้เป็นการเก็งลง ไม่ใช่ประกัน`
                          : `${summary.extraShares.toFixed(1)} shares more than held: that part is a bet, not cover`
                        : th
                          ? `ไม่ถูกคลุม ${summary.uncoveredShares.toFixed(1)} หุ้น`
                          : `${summary.uncoveredShares.toFixed(1)} shares not covered`}
                    </p>
                  </MotionCard>

                  <MotionCard delay={0.12} className="space-y-2.5 border-primary/35 p-4">
                    <span className="inline-block rounded-md bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary">
                      {th ? 'เริ่มคุ้มเมื่อต่ำกว่า' : 'Pays off below'}
                    </span>
                    <p className="num text-xl font-extrabold" data-testid="put-breakeven">
                      ${summary.breakEven.toFixed(2)}
                    </p>
                    <p className="border-t border-border/50 pt-2 text-xs text-muted-foreground">
                      {th ? 'ราคาหุ้นวันหมดอายุ' : 'stock price on expiry day'}
                    </p>
                  </MotionCard>
                </div>

                <MotionCard delay={0.15} className="space-y-3 p-5">
                  <h3 className="text-sm font-semibold">
                    {th ? `มูลค่าวันหมดอายุ ถ้า ${symbol} = $${target.toFixed(2)}` : `Value on expiry if ${symbol} = $${target.toFixed(2)}`}
                  </h3>
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    {(
                      [
                        [th ? 'ไม่มีประกัน' : 'Without put', fmtVal(atTarget.stock), ''],
                        [th ? 'มีประกัน (หักค่า put แล้ว)' : 'With put (cost deducted)', fmtVal(atTarget.withPut), ''],
                        [
                          th ? 'ต่างกัน' : 'Difference',
                          fmtSigned(atTarget.difference),
                          atTarget.difference >= 0 ? 'text-positive' : 'text-negative',
                        ],
                      ] as const
                    ).map(([label, value, tone]) => (
                      <div key={label}>
                        <p className="text-muted-foreground">{label}</p>
                        <p className={cn('num mt-1 text-base font-extrabold', tone)}>{value}</p>
                      </div>
                    ))}
                  </div>
                  <EChart option={chart} height={250} label="Put Insurance Chart" theme={theme} />
                </MotionCard>

                <MotionCard delay={0.18} className="p-5">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b text-muted-foreground">
                          <th className="py-2 font-medium">{th ? 'ราคาหุ้น' : 'Stock price'}</th>
                          <th className="py-2 text-right font-medium">{th ? 'ไม่มีประกัน' : 'Without put'}</th>
                          <th className="py-2 text-right font-medium">{th ? 'มีประกัน' : 'With put'}</th>
                          <th className="py-2 text-right font-medium">{th ? 'ต่างกัน' : 'Difference'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {rows.map((r) => (
                          <tr key={r.pct}>
                            <td className="num py-2 font-medium" data-unmasked>
                              ${r.price.toFixed(2)}{' '}
                              <span className="text-muted-foreground">
                                ({r.pct >= 0 ? '+' : ''}
                                {r.pct}%)
                              </span>
                            </td>
                            <td className="num py-2 text-right">{fmtVal(r.stock)}</td>
                            <td className="num py-2 text-right font-semibold">{fmtVal(r.withPut)}</td>
                            <td
                              className={cn(
                                'num py-2 text-right font-semibold',
                                r.difference >= 0 ? 'text-positive' : 'text-negative',
                              )}
                            >
                              {fmtSigned(r.difference)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </MotionCard>
              </>
            )}
          </div>
        </div>
      )}
    </PageShell>
  );
}
