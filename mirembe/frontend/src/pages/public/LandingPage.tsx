import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight, BadgeCheck, Building2, CheckCircle2, ClipboardCheck, FileText, HandHeart, Network, Search, ShieldCheck, Users, Lock, Eye, AlertTriangle,
  Compass, Mail, Map as MapIcon, MapPin, MessageCircle, Phone, Plus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { CountUp, Reveal } from '@/components/common/Reveal';
import { FindSupportSearch, type SupportSearchValues } from '@/components/directory/FindSupportSearch';
import { ORGANISATION_TYPES, SERVICE_CATEGORIES } from '@/constants/directory';
import { SITE } from '@/constants/site';
import { reportService } from '@/services/reportService';
import { formatNumber } from '@/utils/format';

export const STEPS = [
  { icon: FileText, title: 'Report', text: 'Anyone can describe a need in their community. No account is required.' },
  { icon: Eye, title: 'Admin review', text: 'An administrator checks each report and sends it to a suitable local organisation.' },
  { icon: BadgeCheck, title: 'CBO verification', text: 'A community-based organisation visits, confirms the need and records what it found.' },
  { icon: Network, title: 'NGO coordination', text: 'The CBO sends one support request to several NGOs at once. Each answers independently.' },
  { icon: HandHeart, title: 'Intervention', text: 'NGOs that accept deliver support and record their progress as they go.' },
  { icon: CheckCircle2, title: 'Outcome', text: 'The CBO confirms whether the need was met. Only then is the request resolved.' },
];

export function LandingPage() {
  return (
    <>
      <Hero />
      <FindSupport />
      <LiveFigures />
      <About />
      <HowItWorks />
      <Problem />
      <Categories />
      <Signature />
      <Organisations />
      <Faqs />
      <Contact />
      <FinalCta />
    </>
  );
}

function Hero() {
  return (
    <section className="grain relative overflow-hidden">
      <div aria-hidden className="absolute -top-48 -right-24 size-[40rem] animate-drift rounded-full bg-brand-200/55 blur-3xl" />
      <div aria-hidden className="absolute top-1/3 -left-40 size-[28rem] animate-drift rounded-full bg-[#F7E6D8]/60 blur-3xl [animation-delay:-9s]" />
      <div aria-hidden className="absolute bottom-0 left-1/3 size-[22rem] animate-drift rounded-full bg-brand-100/70 blur-3xl [animation-delay:-5s] [animation-duration:24s]" />
      <div aria-hidden className="hero-pattern absolute inset-0 animate-pan" />
      <HeartInPalms />
      <div className="relative z-[2] mx-auto grid max-w-7xl items-center gap-10 px-5 pt-6 pb-14 sm:px-8 md:pt-8 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:pb-20">
        <div>
          <h1 className="animate-rise text-[2.6rem] leading-[1.02] font-bold tracking-[-0.04em] text-ink [animation-delay:80ms] sm:text-6xl lg:text-[4rem]">
            From Vulnerability{' '}
            <span className="relative inline-block text-brand-600">
              to Possibility.
              <svg aria-hidden viewBox="0 0 300 14" preserveAspectRatio="none" className="absolute -bottom-2 left-0 h-3 w-full text-brand-300">
                <path d="M3 9.5C60 3.5 140 2 297 6.5" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" pathLength={1} strokeDasharray="1" className="animate-draw" />
              </svg>
            </span>
          </h1>
          <p className="mt-7 max-w-xl animate-rise text-lg leading-relaxed text-ink-muted [animation-delay:160ms]">
            When a family needs help, the right organisation is often close by, if anyone knows which one. With Mirembe you can find verified organisations yourself, or report a need and let local organisations coordinate the help.
          </p>
          <div className="mt-8 flex animate-rise flex-col gap-3 [animation-delay:240ms] sm:flex-row">
            <Button asChild size="lg" className="shadow-[0_10px_30px_-10px_rgb(84_37_143/0.6)] transition-[transform,box-shadow] hover:-translate-y-0.5"><Link to="/find-support"><Search /> Find support</Link></Button>
            <Button asChild size="lg" variant="outline" className="bg-white/70 backdrop-blur"><Link to="/report">Report a community need <ArrowRight /></Link></Button>
          </div>
          <p className="mt-4 animate-rise text-sm text-ink-muted [animation-delay:300ms]">Already reported a need? <Link to="/track" className="font-semibold text-brand-700 hover:underline">Track your report</Link></p>
          <ul className="mt-8 flex animate-rise flex-col gap-x-6 gap-y-2 border-t border-mist-300/80 pt-6 text-sm text-ink-muted [animation-delay:360ms] sm:flex-row sm:flex-wrap">
            {[[Lock, 'No account needed'], [ShieldCheck, 'Your details stay private'], [Users, 'Followed up by local people']].map(([Icon, t]) => {
              const I = Icon as typeof Lock;
              return <li key={t as string} className="flex items-center gap-2"><I className="size-4 text-brand-500" />{t as string}</li>;
            })}
          </ul>
        </div>
        <HeroPhotos />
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

/** Photographs of community life in Uganda (public domain, see public/images/CREDITS.md). Not Mirembe cases. */
function HeroPhotos() {
  return (
    <div className="relative animate-rise pb-10 [animation-delay:200ms] sm:pl-12">
      <div aria-hidden className="absolute top-8 right-0 bottom-2 left-16 rounded-[2rem] sm:-right-3 bg-brand-600/90 sm:left-20" />
      <figure className="relative overflow-hidden rounded-[1.75rem] shadow-overlay">
        <img src="/images/community-women.jpg" alt="Women celebrating together at a community gathering in Uganda" width={1280} height={850}
          className="aspect-[4/3.3] w-full animate-ken-burns object-cover" fetchPriority="high" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-ink/25 via-transparent to-transparent" />
      </figure>
      <img src="/images/classroom.jpg" alt="Children with their teacher in a Ugandan classroom" width={1280} height={853} loading="lazy"
        className="absolute bottom-0 left-0 hidden aspect-[4/3] w-44 -rotate-3 rounded-2xl object-cover shadow-overlay ring-[5px] ring-white transition-transform duration-500 hover:rotate-0 sm:block lg:w-52" />
      <div className="absolute top-6 right-4 flex animate-float items-center gap-2.5 rounded-2xl bg-white/90 px-3.5 py-2.5 shadow-raised ring-1 ring-white backdrop-blur-md sm:-right-4">
        <span className="grid size-9 place-items-center rounded-xl bg-brand-600 text-white"><ShieldCheck className="size-4.5" /></span>
        <span className="text-[13px] leading-tight"><span className="block font-semibold text-ink">Verified organisations</span><span className="text-ink-muted">checked before they are listed</span></span>
      </div>
      <div className="absolute right-6 bottom-16 hidden animate-float items-center gap-2.5 rounded-2xl bg-white/90 px-3.5 py-2.5 shadow-raised ring-1 ring-white backdrop-blur-md [animation-delay:-3s] sm:flex">
        <span className="grid size-9 place-items-center rounded-xl bg-brand-100 text-brand-700"><Network className="size-4.5" /></span>
        <span className="text-[13px] leading-tight"><span className="block font-semibold text-ink">One request, many NGOs</span><span className="text-ink-muted">coordinated by a local CBO</span></span>
      </div>
    </div>
  );
}

/** The landing page's search: hands the visitor's choices to the directory page. */
function FindSupport() {
  const navigate = useNavigate();
  const go = (v: SupportSearchValues) => {
    const p = new URLSearchParams();
    if (v.search) p.set('q', v.search);
    if (v.category) p.set('category', v.category);
    if (v.district) p.set('district', v.district);
    navigate(`/find-support${p.size ? `?${p}` : ''}`);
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
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button asChild variant="on-dark"><Link to="/find-support"><Search /> Search organisations</Link></Button>
              <Button asChild variant="accent"><Link to="/find-support/map"><MapIcon /> Explore on map</Link></Button>
            </div>
          </div>
          <FindSupportSearch className="mt-9" onSearch={go} />
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <Link to="/find-support" className="mr-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-200 hover:text-white">Browse all organisations <ArrowRight className="size-3.5" /></Link>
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

function About() {
  const paths = [
    { icon: Search, title: 'Find an organisation', text: 'Search verified NGOs, CBOs and rehabilitation centres by the services they provide and the districts they serve, and contact them directly.', to: '/find-support', cta: 'Find support' },
    { icon: FileText, title: 'Report a need', text: 'Describe a need in your community. Mirembe passes it to a local organisation that verifies it and coordinates the NGOs that can help.', to: '/report', cta: 'Report a need' },
  ];
  return (
    <section className="mx-auto max-w-7xl scroll-mt-20 px-5 py-16 sm:px-8 lg:py-24" id="about">
      <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
        <Reveal className="relative">
          <div aria-hidden className="absolute -top-4 -left-4 size-28 rounded-3xl bg-[radial-gradient(circle,var(--color-brand-300)_1.5px,transparent_1.5px)] [background-size:12px_12px]" />
          <figure className="grain relative overflow-hidden rounded-[1.75rem] shadow-overlay">
            <img src="/images/community-meeting.jpg" alt="A community meeting held outdoors in Uganda" width={1280} height={909} loading="lazy"
              className="aspect-[4/3.4] w-full object-cover transition-transform duration-[1.5s] hover:scale-105" />
            <figcaption className="absolute inset-x-0 bottom-0 z-[2] bg-gradient-to-t from-ink/80 to-transparent px-6 pt-16 pb-5 text-sm text-white/90">
              Help is closer than it looks: most needs can be met by organisations already working nearby.
            </figcaption>
          </figure>
        </Reveal>
        <div>
          <Reveal>
            <p className="eyebrow">About Mirembe</p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-[2.1rem] sm:leading-[1.15]">Two ways to reach the help that already exists.</h2>
            <p className="mt-5 text-lg text-ink-muted">Mirembe is a community support platform for Uganda. It is a public directory of verified organisations, and a coordination system that follows each reported need until it is met.</p>
          </Reveal>
          <div className="mt-8 divide-y divide-mist-300 border-y border-mist-300">
            {paths.map((p, i) => (
              <Reveal key={p.to} delay={120 + i * 120}>
                <Link to={p.to} className="group flex gap-5 py-6 transition-colors">
                  <span className="tabular pt-0.5 text-sm font-semibold text-brand-400">0{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-lg font-semibold text-ink transition-colors group-hover:text-brand-700"><p.icon className="size-5 text-brand-500" />{p.title}</span>
                    <span className="mt-1.5 block text-[15px] text-ink-muted">{p.text}</span>
                  </span>
                  <span className="grid size-10 shrink-0 place-items-center self-center rounded-full border border-mist-300 text-brand-700 transition-all duration-300 group-hover:border-brand-600 group-hover:bg-brand-600 group-hover:text-white"><ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></span>
                </Link>
              </Reveal>
            ))}
          </div>
          <Button asChild variant="link" className="mt-4 px-0"><Link to="/about">More about Mirembe <ArrowRight /></Link></Button>
        </div>
      </div>
    </section>
  );
}

/** Figures computed by the API from the live database. */
function LiveFigures() {
  const q = useQuery({ queryKey: ['public-stats'], queryFn: reportService.publicStats, staleTime: 60_000 });
  const items = q.data
    ? [
        { value: q.data.reportsReceived, label: 'Community reports received' },
        { value: q.data.verifiedCbos + q.data.verifiedNgos, label: 'Verified CBOs and NGOs' },
        { value: q.data.referralsSent, label: 'Referrals sent to NGOs' },
        { value: q.data.requestsResolved, label: 'Support requests resolved' },
      ]
    : [];
  return (
    <section className="border-y border-mist-300 bg-white">
      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
        <div className="mb-6 flex items-center gap-2">
          <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-brand-400 opacity-60" /><span className="relative inline-flex size-2 rounded-full bg-brand-500" /></span>
          <p className="text-xs font-semibold tracking-[0.12em] text-ink-subtle uppercase">Live from the Mirembe platform</p>
        </div>
        {q.isError ? (
          <p className="text-sm text-ink-muted">Live figures are unavailable right now.</p>
        ) : (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
            {(q.isLoading ? Array.from({ length: 4 }, () => null) : items).map((it, i) => (
              <Reveal key={i} delay={i * 90} className="border-l-2 border-brand-200 pl-5">
                {it ? (
                  <>
                    <dd className="tabular text-4xl font-bold tracking-tight text-brand-800 sm:text-5xl"><span className="sr-only">{formatNumber(it.value)}</span><span aria-hidden><CountUp value={it.value} format={formatNumber} /></span></dd>
                    <dt className="mt-1 text-sm text-ink-muted">{it.label}</dt>
                  </>
                ) : (
                  <><Skeleton className="h-9 w-20" /><Skeleton className="mt-2 h-4 w-40" /></>
                )}
              </Reveal>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}

function Problem() {
  const points = [
    { icon: Building2, title: 'Organisations work in isolation', text: 'Community groups and NGOs rarely see each other’s work, so help is duplicated in some places and missing in others.' },
    { icon: AlertTriangle, title: 'One “no” can end the search', text: 'A request sent to a single NGO stalls when that NGO cannot help, and nobody notices.' },
    { icon: Eye, title: 'Nobody can see the outcome', text: 'People who report a need rarely learn whether anyone acted on it.' },
  ];
  return (
    <section className="grain relative overflow-hidden bg-ink py-20 text-white lg:py-28">
      <img aria-hidden src="/images/classroom.jpg" alt="" loading="lazy" className="absolute inset-0 size-full animate-ken-burns object-cover opacity-50" />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-ink via-ink/80 to-brand-900/45" />
      <div className="relative z-[2] mx-auto grid max-w-7xl gap-12 px-5 sm:px-8 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
        <Reveal>
          <p className="text-xs font-semibold tracking-[0.14em] text-brand-300 uppercase" id="why">Why Mirembe</p>
          <h2 className="mt-4 text-2xl font-bold tracking-tight text-white sm:text-[2.2rem] sm:leading-[1.15]">Needs get lost between the person who sees them and the organisation that can help.</h2>
          <p className="mt-6 max-w-lg text-lg text-white/70">Mirembe keeps every request visible from the first report to a confirmed outcome, and flags any request that nobody has taken on.</p>
        </Reveal>
        <ul className="grid content-center gap-3">
          {points.map((p, i) => (
            <Reveal as="li" key={p.title} delay={i * 130} className="group flex gap-5 rounded-2xl bg-white/[0.06] p-6 ring-1 ring-white/10 backdrop-blur-md transition-colors hover:bg-white/[0.1]">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/10 text-brand-200 ring-1 ring-white/15 transition-colors group-hover:bg-brand-500 group-hover:text-white"><p.icon className="size-5" /></span>
              <span>
                <span className="block text-lg font-semibold text-white">{p.title}</span>
                <span className="mt-1 block text-[15px] text-white/65">{p.text}</span>
              </span>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section aria-labelledby="process-heading" className="scroll-mt-24 bg-[#fcfaf7] py-10 sm:py-14" id="how">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <Reveal className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <h2 id="process-heading" className="text-2xl font-semibold tracking-tight text-ink sm:text-[2rem]">What happens after you report a need?</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted sm:text-base">
              You can also contact an organisation directly through <Link to="/find-support" className="font-semibold text-brand-700 underline-offset-4 hover:underline">Find Support</Link>.
            </p>
          </div>
          <Link to="/how-it-works" className="group inline-flex min-h-10 items-center gap-2 rounded-md text-sm font-semibold text-brand-700 underline-offset-4 hover:underline">
            See the full process <ArrowRight aria-hidden="true" className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
          </Link>
        </Reveal>

        <Reveal as="ol" className="mt-5 grid gap-px overflow-hidden rounded-2xl border border-mist-300 bg-mist-300 sm:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="relative grid grid-cols-[2.25rem_minmax(0,1fr)] content-start items-start gap-x-3 bg-white px-3.5 py-3.5 sm:p-4">
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700"><step.icon className="size-4" /></span>
              <div>
                <h3 className="flex items-baseline gap-2 text-sm font-semibold text-ink sm:text-base">
                  <span aria-hidden="true" className="tabular shrink-0 text-xs text-brand-700">{index + 1}.</span>
                  {step.title}
                </h3>
                <p className="mt-1 max-w-[40ch] text-sm leading-snug text-ink-muted">{step.text}</p>
              </div>
            </li>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

function CoordinationDiagram() {
  const ngos = [
    { y: 34, label: 'Food NGO', answer: 'Accepts', tone: 'bg-emerald-400/15 text-emerald-200 ring-emerald-300/30' },
    { y: 110, label: 'Health NGO', answer: 'Asks for details', tone: 'bg-amber-400/15 text-amber-100 ring-amber-300/30' },
    { y: 186, label: 'Shelter NGO', answer: 'Accepts', tone: 'bg-emerald-400/15 text-emerald-200 ring-emerald-300/30' },
  ];
  return (
    <figure className="relative mx-auto w-full max-w-md" aria-label="Illustration: one support request is sent to a food, a health and a shelter NGO, and each answers independently.">
      <svg viewBox="0 0 400 220" className="w-full overflow-visible" aria-hidden>
        {ngos.map((n, i) => (
          <g key={n.label}>
            <path d={`M118 110 C 190 110, 180 ${n.y}, 252 ${n.y}`} fill="none" stroke="rgb(255 255 255 / 0.14)" strokeWidth="2" />
            <path d={`M118 110 C 190 110, 180 ${n.y}, 252 ${n.y}`} fill="none" stroke="var(--color-brand-300)" strokeWidth="2" strokeDasharray="4 12" strokeLinecap="round" className="animate-flow" style={{ animationDelay: `${i * -0.4}s` }} />
          </g>
        ))}
      </svg>
      <div className="absolute top-1/2 left-0 w-[29%] -translate-y-1/2 rounded-2xl bg-white p-3 text-ink shadow-overlay">
        <span className="grid size-8 place-items-center rounded-lg bg-brand-600 text-white"><FileText className="size-4" /></span>
        <span className="mt-2 block text-[13px] leading-tight font-semibold">Support request</span>
        <span className="mt-0.5 block text-[11px] text-ink-muted">sent by a CBO</span>
      </div>
      {ngos.map((n, i) => (
        <div key={n.label} className="pop-in absolute right-0 w-[37%] -translate-y-1/2 rounded-xl bg-white/[0.08] px-3 py-2 ring-1 ring-white/15 backdrop-blur" style={{ top: `${(n.y / 220) * 100}%`, animationDelay: `${300 + i * 180}ms` }}>
          <span className="block text-[13px] font-semibold text-white">{n.label}</span>
          <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${n.tone}`}>{n.answer}</span>
        </div>
      ))}
    </figure>
  );
}

function Signature() {
  const blocks = [
    { icon: Network, title: 'One request. Many NGOs.', text: 'A community organisation can send a single support request to several NGOs at the same time. Each NGO accepts, declines or asks for more information on its own, and the CBO sees every answer side by side.', points: ['Food, health and shelter can be covered by different NGOs', 'One NGO’s answer never changes another’s', 'No NGO is asked twice for the same request'] },
    { icon: ClipboardCheck, title: 'No request left behind.', text: 'If every NGO declines, or nobody answers in time, Mirembe flags the request as unresolved and alerts the CBO and the administrator, who can bring in other organisations. A request is never closed just because the first answers were “no”.', points: ['Automatic alerts when a request stalls', 'Escalation by the administrator', 'Resolved only when the CBO confirms the outcome'] },
  ];
  return (
    <section className="grain relative overflow-hidden bg-brand-900 py-20 text-mist-100 lg:py-28">
      <img aria-hidden src="/images/community-meeting.jpg" alt="" loading="lazy" className="absolute inset-0 size-full animate-ken-burns object-cover opacity-40 mix-blend-luminosity" />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-brand-900/55 via-brand-800/80 to-brand-900/95" />
      <div aria-hidden className="absolute -top-40 -right-40 size-[34rem] rounded-full bg-brand-500/40 blur-3xl" />
      <div aria-hidden className="absolute -bottom-52 -left-32 size-[30rem] rounded-full bg-brand-400/20 blur-3xl" />
      <div className="relative z-[2] mx-auto grid max-w-7xl items-center gap-14 px-5 sm:px-8 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
        <Reveal className="rounded-[1.75rem] bg-brand-900/40 p-6 shadow-overlay ring-1 ring-white/15 backdrop-blur-xl sm:p-10">
          <p className="mb-6 text-xs font-semibold tracking-[0.14em] text-brand-200 uppercase">How coordination works</p>
          <CoordinationDiagram />
        </Reveal>
        <div className="space-y-8">
          {blocks.map((b, i) => (
            <Reveal key={b.title} delay={i * 150} className="flex gap-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-brand-800 shadow-raised"><b.icon className="size-5" /></span>
              <div>
                <h2 className="text-xl font-bold tracking-tight text-white sm:text-[1.4rem]">{b.title}</h2>
                <p className="mt-2 text-[15px] leading-relaxed text-mist-100/75">{b.text}</p>
                <ul className="mt-3 space-y-1.5 text-[13.5px] text-mist-100/85">
                  {b.points.map((t) => <li key={t} className="flex gap-2.5"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-brand-300" />{t}</li>)}
                </ul>
              </div>
            </Reveal>
          ))}
        </div>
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
              <Link to={`/find-support?category=${c.value}`} className="group relative flex h-full gap-4 overflow-hidden rounded-2xl bg-white p-5 shadow-card ring-1 ring-mist-300/70 transition-all duration-300 hover:-translate-y-1 hover:shadow-raised hover:ring-brand-200">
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

const ORG_POINTS: Record<string, string[]> = {
  NGO: ['Listed in Find Support for every service you register', 'Receive verified referrals matched to your services', 'Accept, decline or ask for details, then record outcomes'],
  CBO: ['Receive reports from your area and verify them in person', 'Send one support request to many NGOs at once', 'Be found by families in the districts you serve'],
  REHABILITATION_CENTRE: ['Register with your facility licence, not an NGO Bureau number', 'Appear in searches for rehabilitation and counselling', 'Show availability so people know when you have space'],
};

function Organisations() {
  return (
    <section className="bg-white py-16 lg:py-24" id="organisations">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <Reveal className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="eyebrow">For NGOs, CBOs and rehabilitation centres</p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-[2rem] sm:leading-tight">Be found by the people who need you</h2>
            <p className="mt-4 text-ink-muted">Register once and choose the services you provide. After a Mirembe administrator verifies your organisation, those services make you discoverable in Find Support and eligible for referrals.</p>
          </div>
          <Button asChild><Link to="/register">Register your organisation <ArrowRight /></Link></Button>
        </Reveal>
        <div className="mt-10 grid gap-5 lg:grid-cols-3">
          {ORGANISATION_TYPES.map((t, i) => {
            const dark = i === 1;
            return (
              <Reveal key={t.value} delay={i * 120} className={`grain group flex flex-col overflow-hidden rounded-[1.5rem] p-7 transition-transform duration-300 hover:-translate-y-1 ${dark ? 'bg-brand-800 text-white shadow-overlay' : 'bg-mist-50 ring-1 ring-mist-300'}`}>
                <div className="relative z-[2] flex flex-1 flex-col">
                  <span className={`grid size-12 place-items-center rounded-2xl transition-transform duration-300 group-hover:rotate-6 ${dark ? 'bg-white text-brand-800' : 'bg-brand-600 text-white'}`}><t.icon className="size-6" /></span>
                  <h3 className={`mt-6 text-xl font-semibold ${dark ? 'text-white' : ''}`}>{t.label}s</h3>
                  <p className={`mt-2 text-[15px] ${dark ? 'text-white/70' : 'text-ink-muted'}`}>{t.description}</p>
                  <ul className={`mt-5 flex-1 space-y-2 text-sm ${dark ? 'text-white/90' : 'text-ink'}`}>
                    {ORG_POINTS[t.value]!.map((p) => <li key={p} className="flex gap-2"><CheckCircle2 className={`mt-0.5 size-4 shrink-0 ${dark ? 'text-brand-300' : 'text-brand-500'}`} />{p}</li>)}
                  </ul>
                  <Link to={`/register?type=${t.value}`} className={`mt-7 inline-flex items-center gap-1 text-sm font-semibold hover:underline ${dark ? 'text-brand-200' : 'text-brand-700'}`}>Register as {t.short === 'Rehabilitation centre' ? 'a rehabilitation centre' : `an ${t.short}`} <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-1" /></Link>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}

const FAQS: [string, string][] = [
  ['Do I need an account to find support or report a need?', 'No. Anyone can search the directory and report a need without signing in. Accounts are only for organisations and Mirembe administrators.'],
  ['Which organisations appear in Find Support?', 'Only NGOs, community-based organisations and rehabilitation centres that a Mirembe administrator has verified. Organisations that are still waiting for verification, or were rejected, are never listed.'],
  ['How does an organisation appear under a support category?', 'When an organisation registers, it chooses the services it actually provides. It appears in searches only for those services, in the districts it serves.'],
  ['How does Mirembe verify an organisation?', 'An administrator reviews the registration details and supporting documents the organisation submits, such as its certificate of registration or operating licence, before approving it.'],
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
    SITE.contactAddress && { icon: MapPin, label: 'Address', value: SITE.contactAddress },
  ].filter(Boolean) as { icon: typeof Mail; label: string; value: React.ReactNode }[];
  const routes = [
    { icon: Compass, text: 'Search verified organisations by service and district.', to: '/find-support', cta: 'Find support' },
    { icon: FileText, text: 'Report it. A local organisation will follow up.', to: '/report', cta: 'Report a need' },
    { icon: Building2, text: 'Register and list the services you provide.', to: '/register', cta: 'Register your organisation' },
  ];
  return (
    <section className="scroll-mt-24 bg-white py-10 sm:py-14" id="contact">
      <Reveal className="mx-auto grid max-w-7xl gap-6 px-5 sm:px-8 lg:grid-cols-[1fr_1fr] lg:items-center lg:gap-12">
        <div>
          <p className="eyebrow">Contact</p>
          <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-[2rem] sm:leading-tight">Talk to the Mirembe team</h2>
          <p className="mt-4 text-ink-muted">For questions about the platform, partnerships or an organisation’s verification.</p>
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
    <section className="mx-auto max-w-7xl px-5 py-14 sm:px-8">
      <Reveal className="grain relative overflow-hidden rounded-[1.75rem] bg-brand-800 px-8 py-16 text-center shadow-overlay sm:px-16 lg:py-20">
        <img aria-hidden src="/images/community-women.jpg" alt="" loading="lazy" className="absolute inset-0 size-full animate-ken-burns object-cover opacity-30 mix-blend-luminosity" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-brand-900/90 via-brand-800/80 to-brand-700/70" />
        <h2 className="relative text-3xl font-bold tracking-tight text-white sm:text-4xl">Do you know someone who needs support?</h2>
        <p className="relative mx-auto mt-4 max-w-xl text-brand-50/85">It takes a few minutes. You will get a reference number to follow the report’s progress.</p>
        <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Button asChild size="lg" variant="accent"><Link to="/report">Report a community need <ArrowRight /></Link></Button>
          <Button asChild size="lg" variant="on-dark"><Link to="/track">Track a report</Link></Button>
        </div>
      </Reveal>
    </section>
  );
}
