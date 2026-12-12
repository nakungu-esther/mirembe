import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight, BadgeCheck, Building2, CheckCircle2, ClipboardCheck, FileText, HandHeart, Network, Search, ShieldCheck, Sparkles, Users, Lock, Eye, AlertTriangle,
  Compass, Mail, Map as MapIcon, MapPin, MessageCircle, Phone, Plus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { CoordinationIllustration } from '@/components/illustrations/Illustrations';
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
      <Categories />
      <Problem />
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
    <section className="relative overflow-hidden">
      <div aria-hidden className="bg-dots absolute inset-0 [mask-image:linear-gradient(to_bottom,black,transparent_70%)] opacity-60" />
      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 pt-14 pb-16 sm:px-8 md:pt-20 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pb-24">
        <div className="animate-fade-up">
          <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-forest-700 shadow-card ring-1 ring-cream-300">
            <Sparkles className="size-3.5 text-ember-500" /> Community social support, coordinated
          </p>
          <h1 className="mt-6 text-[2.6rem] leading-[1.04] font-bold tracking-[-0.035em] text-forest-800 sm:text-6xl lg:text-[4rem]">
            From Vulnerability <span className="text-forest-500">to Possibility.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-muted">
            When a family needs help, the right organisation is often close by, if anyone knows which one. With Mirembe you can find verified organisations yourself, or report a need and let local organisations coordinate the help.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg"><Link to="/find-support"><Search /> Find support</Link></Button>
            <Button asChild size="lg" variant="outline"><Link to="/report">Report a community need <ArrowRight /></Link></Button>
          </div>
          <p className="mt-4 text-sm text-ink-muted">Already reported a need? <Link to="/track" className="font-semibold text-forest-700 hover:underline">Track your report</Link></p>
          <ul className="mt-9 grid gap-3 text-sm text-ink-muted sm:grid-cols-3">
            {[[Lock, 'No account needed'], [ShieldCheck, 'Your details stay private'], [Users, 'Followed up by local people']].map(([Icon, t]) => {
              const I = Icon as typeof Lock;
              return <li key={t as string} className="flex items-center gap-2"><I className="size-4 text-forest-500" />{t as string}</li>;
            })}
          </ul>
        </div>
        <CoordinationIllustration className="aspect-[13/11] w-full animate-fade-up overflow-hidden rounded-[2.25rem] shadow-overlay [animation-delay:120ms]" />
      </div>
    </section>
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
    <section className="relative scroll-mt-20 px-5 pb-16 sm:px-8 lg:pb-24" id="find-support">
      <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-forest-800 px-5 py-12 sm:px-10 lg:px-14 lg:py-16">
        <div aria-hidden className="absolute -top-44 -right-28 size-[32rem] rounded-full bg-forest-600/50 blur-3xl" />
        <div aria-hidden className="absolute -bottom-48 -left-24 size-[28rem] rounded-full bg-ember-500/15 blur-3xl" />
        <div className="relative">
          <p className="text-xs font-semibold tracking-[0.14em] text-ember-300 uppercase">Find support</p>
          <div className="mt-3 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight text-white sm:text-[2.6rem] sm:leading-[1.1]">Find Organisations That Can Help You.</h2>
              <p className="mt-4 text-lg text-cream-100/75">Discover verified organisations, community groups and rehabilitation centres providing the support you or your community needs.</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button asChild variant="on-dark"><Link to="/find-support"><Search /> Search organisations</Link></Button>
              <Button asChild variant="accent"><Link to="/find-support/map"><MapIcon /> Explore on map</Link></Button>
            </div>
          </div>
          <FindSupportSearch className="mt-9" onSearch={go} />
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <Link to="/find-support" className="mr-3 inline-flex items-center gap-1 text-sm font-semibold text-ember-300 hover:text-ember-200">Browse all organisations <ArrowRight className="size-3.5" /></Link>
            <span className="mr-1 text-sm text-cream-100/60">Popular:</span>
            {SERVICE_CATEGORIES.filter((c) => ['EDUCATION', 'FOOD', 'HEALTH', 'REHABILITATION', 'COUNSELLING'].includes(c.value)).map((c) => (
              <Link key={c.value} to={`/find-support?category=${c.value}`} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm text-white ring-1 ring-white/15 transition-colors hover:bg-white/20">
                <c.icon className="size-3.5 text-ember-300" />{c.short}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function About() {
  const paths = [
    { icon: Search, title: 'Find an organisation', text: 'Search verified NGOs, CBOs and rehabilitation centres by the services they provide and the districts they serve, and contact them directly.', to: '/find-support', cta: 'Find support' },
    { icon: FileText, title: 'Report a need', text: 'Describe a need in your community. Mirembe passes it to a local organisation that verifies it and coordinates the NGOs that can help.', to: '/report', cta: 'Report a need' },
  ];
  return (
    <section className="mx-auto max-w-7xl scroll-mt-20 px-5 py-20 sm:px-8 lg:py-28" id="about">
      <div className="grid gap-12 lg:grid-cols-[1fr_1.3fr] lg:gap-20">
        <div>
          <p className="eyebrow">About Mirembe</p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Two ways to reach the help that already exists.</h2>
          <p className="mt-5 text-ink-muted">Mirembe is a community support platform for Uganda. It is a public directory of verified organisations, and a coordination system that follows each reported need until it is met.</p>
          <Button asChild variant="link" className="mt-4"><Link to="/about">More about Mirembe <ArrowRight /></Link></Button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {paths.map((p, i) => (
            <Link key={p.to} to={p.to} className="group flex flex-col rounded-3xl border border-cream-300 bg-white p-7 shadow-card transition-all hover:-translate-y-0.5 hover:shadow-raised">
              <div className="flex items-center justify-between">
                <span className="grid size-12 place-items-center rounded-2xl bg-forest-600 text-white"><p.icon className="size-5" /></span>
                <span className="text-sm font-semibold text-ink-subtle">Option {i + 1}</span>
              </div>
              <h3 className="mt-6 text-xl font-semibold">{p.title}</h3>
              <p className="mt-2 flex-1 text-[15px] text-ink-muted">{p.text}</p>
              <span className="mt-6 inline-flex items-center gap-1 font-semibold text-forest-700">{p.cta} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></span>
            </Link>
          ))}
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
    <section className="border-y border-cream-300 bg-white">
      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
        <div className="mb-6 flex items-center gap-2">
          <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-forest-400 opacity-60" /><span className="relative inline-flex size-2 rounded-full bg-forest-500" /></span>
          <p className="text-xs font-semibold tracking-[0.12em] text-ink-subtle uppercase">Live from the Mirembe platform</p>
        </div>
        {q.isError ? (
          <p className="text-sm text-ink-muted">Live figures are unavailable right now.</p>
        ) : (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
            {(q.isLoading ? Array.from({ length: 4 }, () => null) : items).map((it, i) => (
              <div key={i} className="border-l-2 border-forest-100 pl-4">
                {it ? (
                  <>
                    <dd className="tabular text-3xl font-bold tracking-tight text-forest-800 sm:text-4xl">{formatNumber(it.value)}</dd>
                    <dt className="mt-1 text-sm text-ink-muted">{it.label}</dt>
                  </>
                ) : (
                  <><Skeleton className="h-9 w-20" /><Skeleton className="mt-2 h-4 w-40" /></>
                )}
              </div>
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
    <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
      <div className="grid gap-12 lg:grid-cols-[1fr_1.2fr] lg:gap-20">
        <div>
          <p className="eyebrow" id="why">Why Mirembe</p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Needs get lost between the person who sees them and the organisation that can help.</h2>
          <p className="mt-5 text-ink-muted">Mirembe keeps every request visible from the first report to a confirmed outcome, and flags any request that nobody has taken on.</p>
        </div>
        <ul className="grid gap-4">
          {points.map((p) => (
            <li key={p.title} className="flex gap-5 rounded-2xl border border-cream-300 bg-white p-6 shadow-card">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-ember-50 text-ember-600 ring-1 ring-ember-100"><p.icon className="size-5" /></span>
              <span>
                <span className="block font-semibold text-forest-900">{p.title}</span>
                <span className="mt-1 block text-[15px] text-ink-muted">{p.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section className="scroll-mt-20 bg-white py-20 lg:py-28" id="how">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="eyebrow">How it works</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">From a report to a confirmed outcome, in six steps</h2>
            <p className="mt-4 text-ink-muted">When you report a need, this is what happens. If you would rather contact an organisation yourself, <Link to="/find-support" className="font-semibold text-forest-700 hover:underline">use Find Support</Link>.</p>
          </div>
          <Button asChild variant="outline"><Link to="/how-it-works">See the full process <ArrowRight /></Link></Button>
        </div>
        <ol className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="group relative rounded-2xl border border-cream-300 bg-cream-50 p-6 transition-shadow hover:shadow-raised">
              <div className="flex items-center justify-between">
                <span className="grid size-11 place-items-center rounded-xl bg-forest-600 text-white shadow-card"><s.icon className="size-5" /></span>
                <span className="tabular text-4xl font-bold text-cream-300">{String(i + 1).padStart(2, '0')}</span>
              </div>
              <h3 className="mt-5 text-lg font-semibold">{s.title}</h3>
              <p className="mt-1.5 text-[15px] text-ink-muted">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Signature() {
  return (
    <section className="relative overflow-hidden bg-forest-800 py-20 text-cream-100 lg:py-28">
      <div aria-hidden className="absolute -top-40 -right-40 size-[34rem] rounded-full bg-forest-600/40 blur-3xl" />
      <div className="relative mx-auto grid max-w-7xl gap-10 px-5 sm:px-8 lg:grid-cols-2">
        <div className="rounded-3xl bg-white/[0.04] p-8 ring-1 ring-white/10 sm:p-10">
          <span className="grid size-12 place-items-center rounded-2xl bg-ember-400 text-forest-950"><Network className="size-6" /></span>
          <h2 className="mt-6 text-3xl font-bold tracking-tight text-white">One request. Many NGOs.</h2>
          <p className="mt-4 text-cream-100/75">
            A community organisation can send a single support request to several NGOs at the same time. Each NGO accepts, declines or asks for more information on its own, and the CBO sees every answer side by side.
          </p>
          <ul className="mt-6 space-y-2.5 text-sm text-cream-100/80">
            {['Food, health and shelter can be covered by different NGOs', 'One NGO’s answer never changes another’s', 'No NGO is asked twice for the same request'].map((t) => (
              <li key={t} className="flex gap-2.5"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ember-300" />{t}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-3xl bg-white/[0.04] p-8 ring-1 ring-white/10 sm:p-10">
          <span className="grid size-12 place-items-center rounded-2xl bg-white text-forest-700"><ClipboardCheck className="size-6" /></span>
          <h2 className="mt-6 text-3xl font-bold tracking-tight text-white">No request left behind.</h2>
          <p className="mt-4 text-cream-100/75">
            If every NGO declines, or nobody answers in time, Mirembe flags the request as unresolved and alerts the CBO and the administrator, who can bring in other organisations. A request is never closed just because the first answers were “no”.
          </p>
          <ul className="mt-6 space-y-2.5 text-sm text-cream-100/80">
            {['Automatic alerts when a request stalls', 'Escalation by the administrator', 'Resolved only when the CBO confirms the outcome'].map((t) => (
              <li key={t} className="flex gap-2.5"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ember-300" />{t}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Categories() {
  return (
    <section className="bg-white py-20 lg:py-28" id="categories">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="eyebrow">Support categories</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">What kind of help do you need?</h2>
            <p className="mt-4 text-ink-muted">Choose a category to see the verified organisations that registered a service in it.</p>
          </div>
          <Button asChild variant="outline"><Link to="/find-support">Browse all organisations <ArrowRight /></Link></Button>
        </div>
        <div className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {SERVICE_CATEGORIES.map((c) => (
            <Link key={c.value} to={`/find-support?category=${c.value}`} className="group flex gap-4 rounded-2xl border border-cream-300 bg-cream-50 p-5 transition-all hover:-translate-y-0.5 hover:border-forest-200 hover:bg-white hover:shadow-raised">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-forest-600 ring-1 ring-cream-300 transition-colors group-hover:bg-forest-600 group-hover:text-white group-hover:ring-forest-600"><c.icon className="size-5" /></span>
              <span className="min-w-0">
                <span className="block leading-snug font-semibold text-forest-900">{c.label}</span>
                <span className="mt-1 block text-sm text-ink-muted">{c.description}</span>
              </span>
            </Link>
          ))}
        </div>
        <p className="mt-6 text-sm text-ink-muted">Can’t find what you need? <Link to="/report" className="font-semibold text-forest-700 hover:underline">Report the need</Link> and Mirembe will look for help.</p>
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
    <section className="bg-white py-20 lg:py-28" id="organisations">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="eyebrow">For NGOs, CBOs and rehabilitation centres</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Be found by the people who need you</h2>
            <p className="mt-4 text-ink-muted">Register once and choose the services you provide. After a Mirembe administrator verifies your organisation, those services make you discoverable in Find Support and eligible for referrals.</p>
          </div>
          <Button asChild><Link to="/register">Register your organisation <ArrowRight /></Link></Button>
        </div>
        <div className="mt-12 grid gap-5 lg:grid-cols-3">
          {ORGANISATION_TYPES.map((t) => (
            <div key={t.value} className="flex flex-col rounded-3xl border border-cream-300 bg-cream-50 p-7">
              <span className="grid size-12 place-items-center rounded-2xl bg-forest-600 text-white"><t.icon className="size-6" /></span>
              <h3 className="mt-6 text-xl font-semibold">{t.label}s</h3>
              <p className="mt-2 text-[15px] text-ink-muted">{t.description}</p>
              <ul className="mt-5 flex-1 space-y-2 text-sm text-forest-900">
                {ORG_POINTS[t.value]!.map((p) => <li key={p} className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-forest-500" />{p}</li>)}
              </ul>
              <Link to={`/register?type=${t.value}`} className="mt-6 inline-flex items-center gap-1 text-sm font-semibold text-forest-700 hover:underline">Register as {t.short === 'Rehabilitation centre' ? 'a rehabilitation centre' : `an ${t.short}`} <ArrowRight className="size-3.5" /></Link>
            </div>
          ))}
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
    <section className="mx-auto max-w-7xl scroll-mt-20 px-5 py-20 sm:px-8 lg:py-28" id="faqs">
      <div className="grid gap-12 lg:grid-cols-[1fr_1.6fr] lg:gap-20">
        <div>
          <p className="eyebrow">FAQs</p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Questions people ask</h2>
          <p className="mt-4 text-ink-muted">Something else? <Link to="/contact" className="font-semibold text-forest-700 hover:underline">Contact the Mirembe team</Link>.</p>
        </div>
        <div className="divide-y divide-cream-300 rounded-3xl border border-cream-300 bg-white px-6 shadow-card sm:px-8">
          {FAQS.map(([q, a]) => (
            <details key={q} className="group py-5 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-forest-900 marker:hidden">
                {q}
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-cream-100 text-forest-700 transition-transform group-open:rotate-45"><Plus className="size-4" /></span>
              </summary>
              <p className="mt-3 pr-10 text-[15px] leading-relaxed text-ink-muted">{a}</p>
            </details>
          ))}
        </div>
      </div>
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
    { icon: Compass, title: 'Looking for help?', text: 'Search verified organisations by service and district.', to: '/find-support', cta: 'Find support' },
    { icon: FileText, title: 'Know someone in need?', text: 'Report it. A local organisation will follow up.', to: '/report', cta: 'Report a need' },
    { icon: Building2, title: 'Run an organisation?', text: 'Register and list the services you provide.', to: '/register', cta: 'Register' },
  ];
  return (
    <section className="bg-white py-20 lg:py-28" id="contact">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 sm:px-8 lg:grid-cols-[1fr_1.4fr] lg:gap-16">
        <div>
          <p className="eyebrow">Contact</p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Talk to the Mirembe team</h2>
          <p className="mt-4 text-ink-muted">For questions about the platform, partnerships or an organisation’s verification.</p>
          {details.length > 0 ? (
            <ul className="mt-7 space-y-4">
              {details.map((d) => (
                <li key={d.label} className="flex gap-3.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-forest-50 text-forest-600 ring-1 ring-forest-100"><d.icon className="size-4.5" /></span>
                  <span><span className="block text-xs font-semibold text-ink-subtle">{d.label}</span><span className="text-forest-900">{d.value}</span></span>
                </li>
              ))}
            </ul>
          ) : (
            <Button asChild variant="outline" className="mt-7"><Link to="/contact"><MessageCircle /> Contact page</Link></Button>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
          {routes.map((r) => (
            <Link key={r.to} to={r.to} className="group flex flex-col rounded-2xl border border-cream-300 bg-cream-50 p-6 transition-all hover:border-forest-200 hover:bg-white hover:shadow-raised">
              <r.icon className="size-6 text-forest-500" />
              <span className="mt-4 font-semibold text-forest-900">{r.title}</span>
              <span className="mt-1 flex-1 text-sm text-ink-muted">{r.text}</span>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-forest-700">{r.cta} <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /></span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
      <div className="relative overflow-hidden rounded-[2rem] bg-forest-600 px-8 py-14 text-center sm:px-16">
        <div aria-hidden className="bg-dots absolute inset-0 opacity-20 invert" />
        <h2 className="relative text-3xl font-bold tracking-tight text-white sm:text-4xl">Do you know someone who needs support?</h2>
        <p className="relative mx-auto mt-4 max-w-xl text-forest-50/85">It takes a few minutes. You will get a reference number to follow the report’s progress.</p>
        <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Button asChild size="lg" variant="accent"><Link to="/report">Report a community need <ArrowRight /></Link></Button>
          <Button asChild size="lg" variant="on-dark"><Link to="/track">Track a report</Link></Button>
        </div>
      </div>
    </section>
  );
}
