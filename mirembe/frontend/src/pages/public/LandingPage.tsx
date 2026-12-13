import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight, BadgeCheck, CheckCircle2, ClipboardCheck, FileText, HandHeart, Network, Search, Eye,
  Compass, ExternalLink, Mail, Map as MapIcon, MapPin, MessageCircle, Phone, Plus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CountUp, Reveal } from '@/components/common/Reveal';
import { Skeleton } from '@/components/ui/skeleton';
import { reportService } from '@/services/reportService';
import { formatNumber } from '@/utils/format';
import { FindSupportSearch, type SupportSearchValues } from '@/components/directory/FindSupportSearch';
import { directorySearch, SEARCHED } from '@/hooks/useDirectoryQuery';
import { SERVICE_CATEGORIES } from '@/constants/directory';
import { SITE } from '@/constants/site';
import { formatStatisticValue } from '@/constants/statistics';
import { statisticsKeys, statisticsService } from '@/services/statisticsService';

export const STEPS = [
  { icon: FileText, title: 'Report', text: 'Anyone can describe a need in their community. No account is required.' },
  { icon: Eye, title: 'Admin review', text: 'An administrator checks each report and sends it to a suitable local organisation.' },
  { icon: BadgeCheck, title: 'CBO verification', text: 'A community-based organisation visits, confirms the need and records what it found.' },
  { icon: Network, title: 'NGO coordination', text: 'The CBO sends one support request to several NGOs at once. Each answers independently.' },
  { icon: HandHeart, title: 'Intervention', text: 'NGOs that accept deliver support and record their progress as they go.' },
  { icon: CheckCircle2, title: 'Outcome', text: 'The CBO confirms whether the need was met. Only then is the request resolved.' },
] as const;

export function LandingPage() {
  return (
    <>
      <Hero />
      <Assurance />
      <FindSupport />
      <LiveFigures />
      <About />
      <NationalStatistics />
      <HowItWorks />
      <Categories />
      <Faqs />
      <Contact />
      <FinalCta />
    </>
  );
}

function Hero() {
  return (
    <section className="grain relative overflow-hidden bg-linear-to-b from-brand-50/70 to-[#fcfaf7]">
      <div aria-hidden className="absolute -top-48 -right-24 size-[40rem] animate-drift rounded-full bg-brand-200/55 blur-3xl" />
      <div aria-hidden className="absolute top-1/3 -left-40 size-[28rem] animate-drift rounded-full bg-[#F7E6D8]/60 blur-3xl [animation-delay:-9s]" />
      <div aria-hidden className="absolute bottom-0 left-1/3 size-[22rem] animate-drift rounded-full bg-brand-100/70 blur-3xl [animation-delay:-5s] [animation-duration:24s]" />
      <div aria-hidden className="hero-pattern absolute inset-0 animate-pan" />
      <HeartInPalms />
      <div className="relative z-[2] mx-auto grid max-w-7xl items-center gap-5 px-5 pt-4 pb-5 sm:px-8 sm:pt-5 sm:pb-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)] lg:gap-12 lg:pt-6 lg:pb-7">
        <div className="min-w-0">
          <h1 className="max-w-[13ch] motion-safe:animate-rise [animation-delay:80ms] text-[clamp(2.35rem,5vw,4rem)] leading-[1.04] font-bold tracking-[-0.045em] text-ink">
            From Vulnerability <span className="relative inline-block text-brand-600">
              to Possibility.
              <svg aria-hidden viewBox="0 0 300 14" preserveAspectRatio="none" className="absolute -bottom-2 left-0 h-3 w-full text-brand-300">
                <path d="M3 9.5C60 3.5 140 2 297 6.5" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" pathLength={1} strokeDasharray="1" className="animate-draw" />
              </svg>
            </span>
          </h1>
          <p className="mt-4 max-w-[44ch] text-base leading-relaxed text-ink-muted motion-safe:animate-rise [animation-delay:160ms] sm:text-lg">
            Find verified organisations near you in Uganda, or report a need so a local group can follow up.
            You don’t need an account.
          </p>
          <div className="mt-5 flex flex-col gap-2.5 motion-safe:animate-rise [animation-delay:240ms] sm:flex-row sm:flex-wrap">
            <Button asChild size="lg" className="h-auto min-h-11 w-full whitespace-normal sm:w-auto"><Link to="/find-support"><Search aria-hidden="true" /> Find support</Link></Button>
            <Button asChild size="lg" variant="outline" className="h-auto min-h-11 w-full whitespace-normal bg-white sm:w-auto"><Link to="/report">Report a need <ArrowRight aria-hidden="true" /></Link></Button>
          </div>
          <Link to="/track" className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-md text-sm font-semibold text-brand-700 underline-offset-4 hover:underline motion-safe:animate-rise [animation-delay:300ms]">
            Track your report <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
        </div>
        <figure className="group relative isolate min-w-0 px-2 py-1 motion-safe:animate-rise [animation-delay:200ms] sm:px-4 sm:py-2">
          <div aria-hidden="true" className="pointer-events-none absolute -inset-x-1 inset-y-[6%] -z-10 rotate-[-7deg] rounded-[29%_63%_33%_67%/62%_34%_66%_38%] bg-brand-300/55 motion-safe:transition-[border-radius,rotate] motion-safe:duration-700 motion-safe:ease-in-out motion-safe:group-hover:rotate-[-2deg] motion-safe:group-hover:rounded-[43%_57%_47%_53%/55%_42%_58%_45%]" />
          <div className="relative overflow-hidden rounded-[37%_61%_59%_30%/39%_45%_55%_47%] bg-brand-100 motion-safe:transition-[border-radius,translate] motion-safe:duration-700 motion-safe:ease-in-out motion-safe:group-hover:-translate-y-1 motion-safe:group-hover:rounded-[47%_53%_47%_38%/35%_52%_48%_53%]">
            <img src="/images/student-returning-to-school.jpg" alt="Illustrated story of a pregnant Ugandan student sitting alone, then studying at school with a local mentor" width={1448} height={1086}
              className="aspect-[16/11] w-full object-cover object-[50%_47%] motion-safe:animate-ken-burns lg:aspect-[6/5]" fetchPriority="high" />
            <div className="absolute bottom-[12%] left-1/2 flex w-[min(92%,18rem)] -translate-x-1/2 items-center justify-center gap-2 rounded-full bg-white px-3 py-1.5 text-center text-xs leading-snug font-semibold text-brand-800 shadow-lg sm:gap-2.5 sm:px-4 sm:py-2 sm:text-sm">
              <img src="/images/mirembe-dove-mark.png" alt="" width={32} height={32} className="size-6 shrink-0 object-contain sm:size-8" />
              <span>Support found through Mirembe</span>
              <ArrowRight aria-hidden="true" className="hidden size-4 shrink-0 sm:block" />
            </div>
          </div>
          <figcaption className="mx-auto mt-2 max-w-sm text-center text-xs leading-relaxed text-ink-muted">A fictional story about returning to school with local support.</figcaption>
        </figure>
      </div>
    </section>
  );
}

const HEART = 'M200 214C152 180 124 152 124 122c0-23 17-40 39-40 17 0 30 9 37 23 7-14 20-23 37-23 22 0 39 17 39 40 0 30-28 58-76 92z';
/** One open hand, palm up, fingers curving out to the left. The right hand is its mirror image. */
const HAND = [
  'M128 392C122 344 98 306 78 270C64 245 60 222 74 214C88 206 100 218 110 236C126 264 152 284 202 286',
  'M74 214C64 200 68 184 84 184C96 184 104 198 112 216',
  'M84 184C80 168 90 158 104 162C116 166 120 182 124 204',
  'M104 162C104 148 116 142 128 148C138 154 140 170 140 192',
  'M202 286C188 304 178 336 174 392',
];

/** Two palms holding a heart: Mirembe's idea of care, drawn once, then breathing. Decorative. */
function HeartInPalms() {
  const hearts: [number, number, number][] = [[-90, 0, 0.9], [70, 2.2, 0.7], [-30, 4.1, 0.55], [110, 5.3, 0.8], [10, 3.2, 0.6]];
  return (
    <div aria-hidden className="pointer-events-none absolute top-1/2 left-[26%] hidden lg:block w-[30rem] -translate-y-[58%] opacity-80 sm:w-[38rem] lg:left-[30%]">
      <svg viewBox="0 0 400 400" className="w-full overflow-visible">
        <defs>
          <linearGradient id="heart-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#C2A5E2" stopOpacity="0.55" />
            <stop offset="1" stopColor="#7444B0" stopOpacity="0.35" />
          </linearGradient>
        </defs>
        <g fill="none" stroke="rgb(116 68 176 / 0.34)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          {[false, true].map((mirror) => (
            <g key={String(mirror)} transform={mirror ? 'translate(400 0) scale(-1 1)' : undefined}>
              {HAND.map((d, i) => <path key={i} d={d} pathLength={1} strokeDasharray="1" className="animate-draw" style={{ animationDelay: `${0.2 + i * 0.12}s`, animationDuration: '1.8s' }} />)}
            </g>
          ))}
        </g>
        <g className="origin-[200px_150px] animate-heartbeat [transform-box:view-box]">
          <circle cx="200" cy="150" r="70" fill="#C2A5E2" fillOpacity="0.35" className="origin-[200px_150px] animate-glow [transform-box:view-box]" />
          <path d={HEART} fill="url(#heart-fill)" className="animate-fill-in" />
          <path d={HEART} fill="none" stroke="rgb(84 37 143 / 0.45)" strokeWidth="2.4" strokeLinejoin="round" pathLength={1} strokeDasharray="1" className="animate-draw [animation-delay:0.9s]" />
        </g>
        {hearts.map(([x, delay, s], i) => (
          <g key={i} transform={`translate(${200 + x} 120)`}>
            <path d="M0 10c-6-4.5-10-8-10-12.4C-10-5.8-7.6-8-4.6-8-2.6-8-1-7 0-5.4 1-7 2.6-8 4.6-8 7.6-8 10-5.8 10-2.4 10 2 6 5.5 0 10z" fill="#9A6FCF" className="animate-float-up" style={{ animationDelay: `${delay}s`, scale: String(s) }} />
          </g>
        ))}
      </svg>
    </div>
  );
}

/** The landing page's search: hands the visitor's choices to the directory page. */
function FindSupport() {
  const navigate = useNavigate();
  const go = (v: SupportSearchValues) => {
    const p = new URLSearchParams(directorySearch(v));
    p.set(SEARCHED, '1');
    navigate(`/find-support?${p}`);
  };
  return (
    <section className="relative scroll-mt-20 px-5 pb-12 sm:px-8 lg:pb-16" id="find-support">
      <Reveal className="grain relative mx-auto max-w-7xl overflow-hidden rounded-[1.75rem] bg-brand-800 px-5 py-12 shadow-overlay sm:px-10 lg:px-14 lg:py-14">
        <div aria-hidden className="absolute -top-44 -right-28 size-[32rem] rounded-full bg-brand-600/50 blur-3xl" />
        <div aria-hidden className="absolute -bottom-48 -left-24 size-[28rem] rounded-full bg-brand-400/25 blur-3xl" />
        <div className="relative z-[2]">
          <p className="text-xs font-semibold tracking-[0.14em] text-brand-200 uppercase">Find support</p>
          <div className="mt-3 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-bold tracking-tight text-white sm:text-[2rem] sm:leading-tight">Find Organisations That Can Help You.</h2>
              <p className="mt-4 text-lg text-mist-100/75">Discover verified organisations, community groups and rehabilitation centres providing the support you or your community needs.</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <Button asChild variant="on-dark" className="h-auto min-h-11 w-full whitespace-normal sm:w-auto"><Link to="/find-support"><Search /> Search organisations</Link></Button>
              <Button asChild variant="accent" className="h-auto min-h-11 w-full whitespace-normal sm:w-auto"><Link to="/find-support/map"><MapIcon /> Explore on map</Link></Button>
            </div>
          </div>
          <FindSupportSearch className="mt-9" onSearch={go} />
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <Link to={`/find-support?${SEARCHED}=1`} className="mr-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-200 hover:text-white">Browse all organisations <ArrowRight className="size-3.5" /></Link>
            <span className="mr-1 text-sm text-mist-100/60">Popular:</span>
            {SERVICE_CATEGORIES.filter((c) => ['EDUCATION', 'FOOD', 'HEALTH', 'REHABILITATION', 'COUNSELLING'].includes(c.value)).map((c) => (
              <Link key={c.value} to={`/find-support?category=${c.value}`} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm text-white ring-1 ring-white/15 transition-colors hover:bg-white/20">
                <c.icon className="size-3.5 text-brand-200" />{c.short}
              </Link>
            ))}
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/** Counts computed by the API from the live Mirembe database (GET /api/stats). */
function LiveFigures() {
  const q = useQuery({ queryKey: ['public-stats'], queryFn: reportService.publicStats, staleTime: 60_000 });
  const stats = q.data;
  const figures = [
    { label: 'Verified CBOs available', value: stats?.verifiedCbos },
    { label: 'Verified NGOs available', value: stats?.verifiedNgos },
    { label: 'People helped', value: stats?.peopleSupported },
  ];
  return (
    <section id="impact" aria-labelledby="impact-heading" className="scroll-mt-24 bg-[#fcfaf7] py-8 sm:py-12">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <header className="text-center">
          <h2 id="impact-heading" className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">Mirembe in numbers</h2>
          <p className="mt-2 text-sm text-ink-muted">Live figures from organisations and support requests recorded on Mirembe</p>
        </header>
        {q.isError && !stats ? (
          <p className="mt-5 border-t border-brand-100 pt-5 text-center text-sm text-ink-muted">Figures are unavailable right now.</p>
        ) : (
          <dl aria-busy={q.isLoading} className="mt-5 grid border-y border-brand-200 sm:grid-cols-3">
            {figures.map((figure) => (
              <div key={figure.label} className="flex min-w-0 flex-col items-center gap-2 px-3 py-4 text-center max-sm:border-t max-sm:border-brand-200 max-sm:first:border-t-0 sm:border-r sm:border-brand-200 sm:px-5 sm:py-5 sm:last:border-r-0">
                <dt className="order-last max-w-[22ch] text-sm leading-snug font-medium text-ink-muted">{figure.label}</dt>
                <dd className="tabular text-3xl leading-none font-bold tracking-tight text-brand-800 sm:text-4xl lg:text-5xl">
                  {figure.value === undefined ? <Skeleton className="h-[1em] w-[1.5em] bg-brand-100" /> : (
                    <>
                      <span className="sr-only">{formatNumber(figure.value)}</span>
                      <span aria-hidden="true"><CountUp value={figure.value} format={formatNumber} /></span>
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}

function About() {
  const paths = [
    { icon: Search, title: 'Find help near you', text: 'Choose the kind of help you need and your district. Then contact a local group directly.', to: '/find-support' },
    { icon: FileText, title: 'Report a need', text: 'Tell us what someone needs and where they are. A local group checks the need and asks other groups if they can help.', to: '/report' },
  ];
  return (
    <section className="mx-auto max-w-7xl scroll-mt-24 px-5 py-10 sm:px-8 lg:py-16" id="about">
      <div className="grid items-center gap-6 lg:grid-cols-2 lg:gap-12">
        <Reveal>
          <figure className="relative overflow-hidden rounded-2xl bg-brand-800 shadow-card">
            <img src="/images/community-meeting.jpg" alt="People at an outdoor community meeting in Uganda" width={1280} height={909} loading="lazy"
              className="aspect-[16/10] w-full object-cover object-[50%_42%]" />
            <figcaption className="absolute inset-x-0 bottom-0 bg-linear-to-t from-brand-950/90 to-transparent px-5 pt-8 pb-3 text-xs text-white">
              A community meeting in Uganda
            </figcaption>
          </figure>
        </Reveal>
        <Reveal>
          <p className="eyebrow">About Mirembe</p>
          <h2 className="mt-2 text-2xl leading-tight font-bold tracking-tight sm:text-[2rem]">Need help or know someone who does?</h2>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-muted sm:text-base">
            Mirembe helps people in Uganda find support for needs like food, school supplies or health care. You can look for help or send a report without an account.
          </p>
          <ul className="mt-4 divide-y divide-brand-100 overflow-hidden rounded-xl border border-brand-100 bg-white">
            {paths.map((path) => (
              <li key={path.to}>
                <Link to={path.to} className="group flex items-start gap-3 p-3.5 hover:bg-brand-50 sm:p-4">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-100 text-brand-700"><path.icon aria-hidden="true" className="size-4.5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink sm:text-base">{path.title}</span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-ink-muted">{path.text}</span>
                  </span>
                  <ArrowRight aria-hidden="true" className="mt-1 size-4 shrink-0 text-brand-700 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
                </Link>
              </li>
            ))}
          </ul>
          <Button asChild variant="link" className="mt-2 px-0"><Link to="/about">More about Mirembe <ArrowRight /></Link></Button>
        </Reveal>
      </div>
    </section>
  );
}

function Assurance() {
  const points = [
    { title: 'No account needed', text: 'Anyone can search for help or report a need.' },
    { title: 'Verified organisations', text: 'Only groups a Mirembe administrator has checked appear in the directory.' },
    { title: 'You can follow it', text: 'A report comes back with a reference number.' },
  ];
  return (
    <section aria-label="What to expect" className="mx-auto max-w-7xl px-5 pb-4 sm:px-8">
      <ul className="grid gap-3 sm:grid-cols-3">
        {points.map((point, index) => (
          <li key={point.title} className="surface flex gap-3 p-4">
            <span className="tabular grid size-8 shrink-0 place-items-center rounded-full bg-brand-600 text-sm font-semibold text-white">{index + 1}</span>
            <span>
              <span className="block text-sm font-semibold text-ink">{point.title}</span>
              <span className="mt-0.5 block text-sm leading-relaxed text-ink-muted">{point.text}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Verified national figures, each with its publisher and source. Hidden until there are any. */
function NationalStatistics() {
  const { data: stats } = useQuery({ queryKey: statisticsKeys.highlights(), queryFn: statisticsService.highlights, staleTime: 10 * 60_000, retry: false });
  if (!stats?.length) return null;
  return (
    <section aria-labelledby="statistics-heading" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-10 sm:px-8 lg:py-14" id="statistics">
      <Reveal>
        <p className="eyebrow">Uganda in numbers</p>
        <h2 id="statistics-heading" className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-[2rem]">Why community support matters</h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted sm:text-base">
          Official national figures from their publishers, checked by a Mirembe administrator before they are shown. Mirembe does not produce these figures.
        </p>
      </Reveal>
      <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((s) => (
          <li key={s.id} className="surface flex flex-col p-5">
            <span className="tabular text-[11px] font-semibold tracking-[0.12em] text-brand-600 uppercase">{s.categoryLabel}</span>
            <span className="tabular mt-2 text-3xl font-bold tracking-tight text-ink">{formatStatisticValue(s, { compact: true })}</span>
            <span className="mt-1 block text-base font-semibold text-ink">{s.title}</span>
            <span className="mt-1 block text-sm leading-relaxed text-ink-muted">{s.geographicArea} · {s.populationGroup} · {s.dataPeriod}</span>
            <a href={s.source.url} target="_blank" rel="noopener noreferrer" className="mt-auto inline-flex items-start gap-1.5 pt-3 text-sm font-semibold text-brand-700 underline-offset-4 hover:underline">
              <span>Source: {s.source.organization}, {s.publicationYear}</span><ExternalLink aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              <span className="sr-only">(opens the publisher’s page)</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function HowItWorks() {
  return (
    <section aria-labelledby="process-heading" className="scroll-mt-24 bg-[#fcfaf7] py-12 sm:py-16" id="how">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <Reveal className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <p className="eyebrow">After you report</p>
            <h2 id="process-heading" className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-[2rem]">Six steps, from the report to a confirmed outcome</h2>
          </div>
          <Link to="/how-it-works" className="group inline-flex min-h-10 items-center gap-2 rounded-md text-sm font-semibold text-brand-700 underline-offset-4 hover:underline">
            See the full process <ArrowRight aria-hidden="true" className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
          </Link>
        </Reveal>
        <ol className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="surface flex gap-4 p-5">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100">
                <step.icon aria-hidden="true" className="size-5" />
              </span>
              <span>
                <span className="tabular text-[11px] font-semibold tracking-[0.12em] text-brand-600 uppercase">Step {index + 1}</span>
                <span className="mt-1 block text-base font-semibold text-ink">{step.title}</span>
                <span className="mt-1 block text-sm leading-relaxed text-ink-muted">{step.text}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Categories() {
  return (
    <section className="py-16 lg:py-24" id="categories">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <Reveal className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="eyebrow">Support categories</p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-[2.1rem] sm:leading-[1.15]">What kind of help do you need?</h2>
            <p className="mt-4 text-lg text-ink-muted">Choose a category to see the verified organisations that registered a service in it.</p>
          </div>
          <Button asChild variant="outline" className="bg-white"><Link to="/find-support">Browse all organisations <ArrowRight /></Link></Button>
        </Reveal>
        <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {SERVICE_CATEGORIES.map((c, i) => (
            <Reveal key={c.value} delay={(i % 4) * 70}>
              <Link to={`/find-support?category=${c.value}`} className="group relative flex h-full gap-4 overflow-hidden rounded-2xl border border-mist-300/80 bg-white p-5 shadow-card transition-all duration-300 before:absolute before:inset-x-0 before:top-0 before:h-1 before:bg-brand-600 hover:-translate-y-1 hover:shadow-raised hover:border-brand-200">
                <span aria-hidden className="absolute -right-10 -bottom-10 size-28 rounded-full bg-brand-50 transition-transform duration-500 group-hover:scale-[2.2]" />
                <span className="relative grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 transition-colors duration-300 group-hover:bg-brand-600 group-hover:text-white"><c.icon className="size-5" /></span>
                <span className="relative min-w-0">
                  <span className="block leading-snug font-semibold text-ink">{c.label}</span>
                  <span className="mt-1 block text-sm text-ink-muted">{c.description}</span>
                </span>
              </Link>
            </Reveal>
          ))}
        </div>
        <p className="mt-8 text-sm text-ink-muted">Can’t find what you need? <Link to="/report" className="font-semibold text-brand-700 hover:underline">Report the need</Link> and Mirembe will look for help.</p>
      </div>
    </section>
  );
}

const FAQS: [string, string][] = [
  ['Do I need an account to find support or report a need?', 'No. Anyone can search the directory and report a need without signing in. Accounts are only for organisations and Mirembe administrators.'],
  ['Which organisations appear in Find Support?', 'Only NGOs, community-based organisations and rehabilitation centres that a Mirembe administrator has verified. Organisations that are still waiting for verification, or were rejected, are never listed.'],
  ['What happens after I report a need?', 'An administrator reviews the report and passes it to a local community-based organisation, which checks the need in person and coordinates NGOs that can help. You get a reference number to follow progress.'],
  ['Is my information kept private?', 'Yes. Details in a report are only seen by the administrator and the organisations working on it. Tracking a report shows its progress, not personal details, and organisation profiles never show information about the people they support.'],
  ['Does Mirembe provide support itself?', 'No. Mirembe connects people and communities with organisations that provide support, and keeps track of each request until it is resolved.'],
];

function Faqs() {
  return (
    <section className="mx-auto max-w-7xl scroll-mt-24 px-5 py-10 sm:px-8 sm:py-14" id="faqs">
      <Reveal className="grid items-start gap-6 lg:grid-cols-[1fr_1.65fr] lg:gap-10">
        <div>
          <p className="eyebrow">FAQs</p>
          <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-[2rem] sm:leading-tight">Questions people ask</h2>
          <p className="mt-4 text-ink-muted">Something else? <Link to="/contact" className="font-semibold text-brand-700 hover:underline">Contact the Mirembe team</Link>.</p>
          <Link to="/track" className="group mt-5 grid max-w-md grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl bg-brand-800 p-4 text-white hover:bg-brand-700 motion-safe:transition-colors">
            <span className="grid size-9 place-items-center rounded-lg bg-white/15 text-brand-100"><ClipboardCheck aria-hidden="true" className="size-5" /></span>
            <span>
              <span className="block text-sm font-semibold">Track a report</span>
              <span className="mt-1 block text-sm text-brand-50/85">Use your reference number to check its progress.</span>
            </span>
            <ArrowRight aria-hidden="true" className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
          </Link>
        </div>
        <div className="divide-y divide-mist-300 rounded-2xl border border-mist-300 bg-white px-6 shadow-card sm:px-8">
          {FAQS.map(([q, a]) => (
            <details key={q} className="group py-3.5 [&_summary::-webkit-details-marker]:hidden motion-safe:[&[open]_p]:animate-fade-up">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-ink marker:hidden">
                {q}
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-mist-100 text-brand-700 transition-all duration-300 group-open:rotate-45 group-open:bg-brand-600 group-open:text-white"><Plus className="size-4" /></span>
              </summary>
              <p className="mt-3 pr-10 text-[15px] leading-relaxed text-ink-muted">{a}</p>
            </details>
          ))}
        </div>
      </Reveal>
    </section>
  );
}

function Contact() {
  const details = [
    SITE.contactEmail && { icon: Mail, label: 'Email', value: <a href={`mailto:${SITE.contactEmail}`} className="hover:underline">{SITE.contactEmail}</a> },
    SITE.contactPhone && { icon: Phone, label: 'Phone', value: <a href={`tel:${SITE.contactPhone.replace(/\s/g, '')}`} className="hover:underline">{SITE.contactPhone}</a> },
    SITE.contactAddress && !/^https?:\/\//i.test(SITE.contactAddress) && { icon: MapPin, label: 'Address', value: SITE.contactAddress },
  ].filter(Boolean) as { icon: typeof Mail; label: string; value: React.ReactNode }[];
  const routes = [
    { icon: Compass, text: 'Search verified organisations by service and district.', to: '/find-support', cta: 'Find support' },
    { icon: FileText, text: 'Report it. A local organisation will follow up.', to: '/report', cta: 'Report a need' },
    { icon: ClipboardCheck, text: 'Use your reference number to see what has happened.', to: '/track', cta: 'Track a report' },
  ];
  return (
    <section className="scroll-mt-24 bg-white py-10 sm:py-14" id="contact">
      <Reveal className="mx-auto grid max-w-7xl gap-6 px-5 sm:px-8 lg:grid-cols-[1fr_1fr] lg:items-center lg:gap-12">
        <div>
          <p className="eyebrow">Contact</p>
          <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-[2rem] sm:leading-tight">Talk to the Mirembe team</h2>
          <p className="mt-4 text-ink-muted">For questions about finding help or a report you have already sent.</p>
          {details.length > 0 ? (
            <ul className="mt-7 space-y-4">
              {details.map((d) => (
                <li key={d.label} className="flex gap-3.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100"><d.icon className="size-4.5" /></span>
                  <span><span className="block text-xs font-semibold text-ink-subtle">{d.label}</span><span className="text-ink">{d.value}</span></span>
                </li>
              ))}
            </ul>
          ) : (
            <Button asChild variant="outline" className="mt-7"><Link to="/contact"><MessageCircle /> Contact page</Link></Button>
          )}
          <figure className="relative mt-5 h-28 overflow-hidden rounded-xl bg-brand-800 sm:h-36">
            <img src="/images/community-meeting.jpg" alt="A community meeting in Uganda" loading="lazy" decoding="async" className="size-full object-cover object-[center_42%]" />
            <div aria-hidden="true" className="absolute inset-0 bg-linear-to-r from-brand-900/35 to-transparent" />
          </figure>
        </div>
        <div className="grid gap-2">
          {routes.map((r) => (
            <Link key={r.to} to={r.to} className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-mist-300 bg-mist-50 px-3.5 py-3 hover:border-brand-200 hover:bg-brand-50 motion-safe:transition-colors sm:px-4">
              <span className="grid size-9 place-items-center rounded-lg bg-brand-100 text-brand-700"><r.icon aria-hidden="true" className="size-4.5" /></span>
              <span>
                <span className="block text-sm font-semibold text-ink">{r.cta}</span>
                <span className="mt-0.5 block text-sm text-ink-muted">{r.text}</span>
              </span>
              <ArrowRight aria-hidden="true" className="size-4 text-brand-700 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
            </Link>
          ))}
        </div>
      </Reveal>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-10">
      <Reveal className="grain relative overflow-hidden rounded-2xl bg-brand-800 px-6 py-8 text-center shadow-overlay sm:px-10 lg:py-10">
        <img aria-hidden src="/images/community-women.jpg" alt="" loading="lazy" className="absolute inset-0 size-full animate-ken-burns object-cover opacity-30 mix-blend-luminosity" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-brand-900/90 via-brand-800/80 to-brand-700/70" />
        <h2 className="relative text-xl font-bold tracking-tight text-white sm:text-2xl">Do you know someone who needs support?</h2>
        <p className="relative mx-auto mt-2 max-w-xl text-sm text-brand-50/85 sm:text-base">It takes a few minutes. You will get a reference number to follow the report’s progress.</p>
        <div className="relative mt-5 flex flex-col justify-center gap-3 sm:flex-row">
          <Button asChild variant="accent"><Link to="/report">Report a community need <ArrowRight /></Link></Button>
          <Button asChild variant="on-dark"><Link to="/track">Track a report</Link></Button>
        </div>
      </Reveal>
    </section>
  );
}
