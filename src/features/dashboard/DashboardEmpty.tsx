import { useState, type DragEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { motion } from 'motion/react';
import {
  Activity,
  ArrowRight,
  Compass,
  FileSpreadsheet,
  FileUp,
  FlaskConical,
  Landmark,
  Layers,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { usePrefs } from '@/app/prefs';
import { setPendingFiles } from '@/features/import/pendingFiles';
import { startTour } from '@/features/tour/tourStore';
import { DashboardWhtBanner } from '@/features/tax/WhtBanner';
import { cn } from '@/lib/cn';

export function DashboardEmpty({ touch }: { touch: boolean }) {
  const locale = usePrefs((s) => s.locale);
  const th = locale === 'th';
  const navigate = useNavigate();
  const [dragging, setDragging] = useState(false);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = [...e.dataTransfer.files];
    if (files.length === 0) return;
    setPendingFiles(files);
    navigate('/import');
  };

  const capabilities = [
    {
      num: '01',
      icon: Layers,
      title: th ? 'พอร์ต & ต้นทุนแม่นยำ' : 'Precision Cost & Splits',
      desc: th
        ? 'คำนวณต้นทุน FIFO / ถัวเฉลี่ย ผลกระทบค่าเงิน และรองรับหุ้นแตกพาร์อัตโนมัติ'
        : 'FIFO & Average cost lots, FX attribution, and automatic stock split adjustments.',
    },
    {
      num: '02',
      icon: Activity,
      title: th ? 'วางแผน DCA & ตรวจความเสี่ยง' : 'DCA & Risk Lab',
      desc: th
        ? 'คำนวณยอดซื้อปรับสมดุลพอร์ต จำลองค่าเงินบาท วิกฤตตลาด และเป้าหมายดอกเบี้ยทบต้น'
        : 'Target allocation calculator, FX & crash stress tests, and compounding goals.',
    },
    {
      num: '03',
      icon: Landmark,
      title: th ? 'ภาษีหุ้นนอก 2567–2569' : 'Thai Tax & HIFO',
      desc: th
        ? 'ประมาณการภาษีเงินได้จากต่างประเทศ เทียบ FIFO vs HIFO และออกชุดเอกสาร ภ.ง.ด.90'
        : '2024–2026 foreign income tax estimator, HIFO savings, and filing pack export.',
    },
    {
      num: '04',
      icon: ShieldCheck,
      title: th ? 'ข้อมูลอยู่บนเครื่อง 100%' : '100% Local-First',
      desc: th
        ? 'ไม่มีเซิร์ฟเวอร์ เข้ารหัส AES-GCM ได้ ซ่อนตัวเลขแชร์จอได้ และซิงค์ไฟล์สำรองได้'
        : 'Zero cloud uploads, optional AES-GCM vault, mask mode, and local folder backup.',
    },
  ];

  return (
    <div
      className="relative py-2 sm:py-6"
      data-mask-text
      data-testid="dashboard-empty"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setDragging(false);
      }}
      onDrop={onDrop}
    >
      <DashboardWhtBanner />

      {/* Open-Canvas Editorial Split Hero — balanced typography + mascot proportions */}
      <section className="grid items-center gap-8 pt-2 pb-10 sm:pt-5 sm:pb-12 lg:grid-cols-[minmax(0,1.14fr)_minmax(0,0.92fr)] lg:gap-8 lg:pt-6 lg:pb-14">
        {/* Left: Commanding, spacious typography + sleek actions */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="min-w-0 space-y-6"
        >
          <div className="inline-flex items-center gap-2 text-[13px] font-semibold tracking-wide text-muted-foreground">
            <span className="size-1.5 rounded-full bg-primary" aria-hidden />
            <span>{th ? 'Jamesfolio · ทำงานบนเครื่องของคุณ 100%' : 'Jamesfolio · 100% Local-First Workspace'}</span>
          </div>

          <h1 className="text-4xl leading-[1.09] font-extrabold tracking-[-0.02em] text-foreground sm:text-5xl lg:text-[62px] xl:text-[68px]">
            {th ? (
              <>
                พอร์ตลงทุนและภาษี
                <span className="mt-1.5 block text-primary">จัดการง่ายในที่เดียว</span>
              </>
            ) : (
              <>
                Your portfolio &amp; tax,
                <span className="mt-1.5 block text-primary">effortlessly clear.</span>
              </>
            )}
          </h1>

          <p className="max-w-xl text-base leading-[1.65] text-muted-foreground sm:text-[17px]">
            {th
              ? 'โยนไฟล์ยืนยันซื้อขาย PDF หรือ .mbox จาก Dime! หรือจะจดรายการเองและนำเข้า CSV จากโบรกอื่นก็ได้ ทุกการคำนวณเกิดขึ้นในเบราว์เซอร์ของคุณเท่านั้น'
              : 'Drop Dime! confirmation PDFs or .mbox exports, or log trades manually and via brokerage CSV. Everything is computed privately in your browser.'}
          </p>

          {/* Primary Actions — clean pill geometry */}
          <div className="flex flex-wrap items-center gap-3.5 pt-1">
            <Link
              to="/import"
              className="inline-flex h-12 items-center gap-2 rounded-full bg-primary px-7 text-[15px] font-semibold text-primary-foreground transition-all hover:brightness-105 active:scale-[0.98]"
            >
              <FileUp className="size-4 shrink-0" aria-hidden />
              {th ? 'นำเข้าเอกสาร Dime!' : 'Import Dime! Files'}
            </Link>

            <Link
              to="/?sample=1"
              data-testid="try-sample"
              className="inline-flex h-12 items-center gap-2 rounded-full border border-border bg-transparent px-6 text-[15px] font-semibold text-foreground transition-all hover:border-foreground/30 hover:bg-muted/50 active:scale-[0.98]"
            >
              <FlaskConical className="size-4 text-primary" aria-hidden />
              {th ? 'ลองดูพอร์ตตัวอย่าง' : 'Explore Sample'}
            </Link>
          </div>

          {/* Quiet secondary actions */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] font-medium text-muted-foreground">
            <Link
              to="/tools/manual"
              className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
            >
              <FileSpreadsheet className="size-3.5 text-primary/80" aria-hidden />
              <span>{th ? 'จดรายการเอง / นำเข้า CSV' : 'Manual Entry / CSV'}</span>
            </Link>
            <span className="text-border" aria-hidden>
              ·
            </span>
            <button
              type="button"
              onClick={startTour}
              data-testid="empty-tour"
              className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
            >
              <Compass className="size-3.5 text-primary/80" aria-hidden />
              <span>{th ? 'เริ่มพาชมแอปทีละขั้น' : 'Take a guided tour'}</span>
              <ArrowRight className="size-3" aria-hidden />
            </button>
          </div>

          {/* Understated inline drop hint (whole page is droppable) */}
          <Link
            to="/import"
            className={cn(
              'group flex max-w-lg items-center justify-between gap-3 rounded-2xl border border-dashed px-4 py-3 text-[13px] transition-all',
              dragging
                ? 'border-primary bg-primary/10 text-foreground'
                : 'border-border/70 bg-transparent text-muted-foreground hover:border-foreground/25 hover:bg-muted/30 hover:text-foreground',
            )}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Upload className="size-4 shrink-0 text-primary" aria-hidden />
              <span className="truncate">
                {touch
                  ? th
                    ? 'แตะเพื่อเลือกไฟล์ PDF, .mbox หรือ CSV'
                    : 'Tap to choose PDF, .mbox or CSV files'
                  : th
                    ? 'หรือลากไฟล์ PDF, .mbox, .eml, CSV มาวางที่หน้านี้ได้เลย'
                    : 'Or drag & drop PDF, .mbox, .eml, or CSV anywhere here'}
              </span>
            </span>
            <ArrowRight className="size-3.5 shrink-0 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100" />
          </Link>
        </motion.div>

        {/* Right: Pure Native Seamless-Loop Cat Video (symmetric 5:4 crop, zero cross-blend)
            Putting dark:bg-background on the isolated motion parent guarantees mix-blend-screen ALWAYS has the exact
            page background to blend against on frame 0 — zero black-rectangle flash during route/tab transitions! */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="relative mx-auto w-full max-w-[600px] dark:bg-background"
        >
          <div
            className={cn(
              'relative aspect-[5/4] w-full overflow-hidden',
              'rounded-[32px] bg-[#000000] ring-1 ring-black/10',
              'dark:rounded-none dark:bg-transparent dark:mix-blend-screen dark:ring-0',
              'dark:[mask-image:radial-gradient(ellipse_92%_92%_at_50%_50%,black_78%,transparent_100%)]',
            )}
          >
            <video
              src={`${import.meta.env.BASE_URL}media/welcome-cat.webm`}
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              aria-label="Jamesfolio welcome mascot animation"
              className="pointer-events-none h-full w-full object-cover object-center select-none"
            />
          </div>
        </motion.div>
      </section>

      {/* Editorial Hairline Capabilities Strip — zero boxed cards */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
        aria-label={th ? 'ความสามารถหลัก' : 'Key capabilities'}
        className="border-t border-border/60 pt-8 sm:pt-10"
      >
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-border/50">
          {capabilities.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.num}
                data-testid="dashboard-features"
                className="flex flex-col lg:px-7 lg:first:pl-0 lg:last:pr-0"
              >
                <div className="flex items-center justify-between">
                  <span className="num text-[11px] font-bold tracking-widest text-primary/85">{item.num}</span>
                  <Icon className="size-4 text-muted-foreground/75" aria-hidden />
                </div>
                <h2 className="mt-3 text-sm font-bold text-foreground">{item.title}</h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </motion.section>
    </div>
  );
}
