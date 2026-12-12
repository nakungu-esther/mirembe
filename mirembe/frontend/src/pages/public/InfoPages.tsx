import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, BadgeCheck, Building2, CheckCircle2, Clock, HandHeart, Home, Mail, MapPin, Phone, Search, ShieldCheck, Users, AlertTriangle, FileText,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CATEGORIES } from '@/constants/categories';
import { SITE } from '@/constants/site';
import { STEPS } from './LandingPage';

export function PageIntro({ eyebrow, title, children }: { eyebrow: string; title: ReactNode; children?: ReactNode }) {
  return (
    <section className="relative overflow-hidden border-b border-cream-300">
      <div aria-hidden className="bg-dots absolute inset-0 opacity-50 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
      <div className="relative mx-auto max-w-4xl px-5 pt-16 pb-14 text-center sm:px-8 md:pt-20">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight text-forest-800 sm:text-5xl">{title}</h1>
        {children && <div className="mx-auto mt-5 max-w-2xl text-lg text-ink-muted">{children}</div>}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- About
export function AboutPage() {
  const roles = [
    { icon: Home, title: 'Community members', text: 'Report a need they see, without an account, and follow its progress with a reference number.' },
    { icon: ShieldCheck, title: 'Administrators', text: 'Review every report, verify organisations, assign cases and step in when a request stalls.' },
    { icon: Users, title: 'Community-based organisations', text: 'Verify needs in person and coordinate the NGOs that can respond to them.' },
    { icon: HandHeart, title: 'NGOs', text: 'Receive verified referrals that match their services and record the support they deliver.' },
  ];
  const principles = [
    { title: 'Local knowledge first', text: 'Needs are confirmed by organisations that know the community before anyone is asked to act.' },
    { title: 'Several answers, not one', text: 'A request goes to several NGOs at once, so one “no” never ends the search for help.' },
    { title: 'Privacy by default', text: 'Reporter details are seen only by the people handling the case. Public tracking shows the stage, nothing else.' },
    { title: 'Nothing closes quietly', text: 'A request is resolved only when the CBO confirms the outcome. Stalled requests are flagged and escalated.' },
  ];
  return (
    <>
      <PageIntro eyebrow="About Mirembe" title="Coordinating help where it is needed most">
        <p><em className="font-medium text-forest-700 not-italic">Mirembe</em> means peace. The platform connects people who see a need with the local organisations and NGOs that can meet it, and keeps every request visible until it is resolved.</p>
      </PageIntro>
      <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
        <div className="max-w-2xl">
          <p className="eyebrow">Who takes part</p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight">Four roles, one shared record</h2>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {roles.map((r) => (
            <div key={r.title} className="rounded-2xl border border-cream-300 bg-white p-6 shadow-card">
              <span className="grid size-11 place-items-center rounded-xl bg-forest-600 text-white"><r.icon className="size-5" /></span>
              <h3 className="mt-5 font-semibold">{r.title}</h3>
              <p className="mt-1.5 text-sm text-ink-muted">{r.text}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="bg-white py-20">
        <div className="mx-auto grid max-w-7xl gap-12 px-5 sm:px-8 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <p className="eyebrow">How we work</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight">Principles behind the platform</h2>
            <Button asChild className="mt-8"><Link to="/how-it-works">See how it works <ArrowRight /></Link></Button>
          </div>
          <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {principles.map((p) => (
              <div key={p.title} className="border-t-2 border-forest-100 pt-5">
                <dt className="font-semibold text-forest-900">{p.title}</dt>
                <dd className="mt-2 text-[15px] text-ink-muted">{p.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <CtaBand />
    </>
  );
}

// ---------------------------------------------------------------- How it works
export function HowItWorksPage() {
  const who = ['Anyone', 'Administrator', 'CBO', 'CBO', 'NGO', 'CBO'];
  const faq = [
    { q: 'Do I need an account to report a need?', a: 'No. Anyone can submit a report. You will receive a reference number to track it.' },
    { q: 'Who sees my name and phone number?', a: 'Only the administrator and the community organisation handling the case. They are optional, and never shown on the public tracking page.' },
    { q: 'What happens if no NGO can help?', a: 'The request is marked unresolved and the administrator is alerted. They can escalate it and bring in other NGOs. It is never closed automatically.' },
    { q: 'How do organisations join?', a: 'CBOs and NGOs register on the platform. An administrator verifies each organisation before it can work on cases.' },
  ];
  return (
    <>
      <PageIntro eyebrow="How it works" title="From a report to a confirmed outcome">
        <p>Every step is recorded, and each organisation sees exactly what it needs to act, and no more.</p>
      </PageIntro>
      <section className="mx-auto max-w-4xl px-5 py-20 sm:px-8">
        <ol className="relative space-y-6 before:absolute before:top-4 before:bottom-4 before:left-[23px] before:w-0.5 before:bg-forest-100">
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative flex gap-6">
              <span className="relative z-10 grid size-12 shrink-0 place-items-center rounded-2xl bg-forest-600 text-white shadow-raised ring-4 ring-cream-100"><s.icon className="size-5" /></span>
              <div className="flex-1 rounded-2xl border border-cream-300 bg-white p-6 shadow-card">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="tabular text-xs font-semibold text-ink-subtle">STEP {i + 1}</span>
                  <span className="rounded-full bg-forest-50 px-2.5 py-0.5 text-xs font-semibold text-forest-700 ring-1 ring-forest-100">{who[i]}</span>
                </div>
                <h2 className="mt-2 text-lg font-semibold">{s.title}</h2>
                <p className="mt-1 text-[15px] text-ink-muted">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-14 rounded-3xl bg-forest-800 p-8 text-cream-100 sm:p-10">
          <div className="flex items-start gap-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-ember-400 text-forest-950"><AlertTriangle className="size-5" /></span>
            <div>
              <h2 className="text-xl font-semibold text-white">When nobody accepts</h2>
              <p className="mt-2 text-cream-100/75">Each request has a response window. If every NGO declines, or none accepts before the window ends, the request is flagged as unresolved. The CBO and the administrator are alerted, and the administrator can escalate the request to other NGOs.</p>
              <div className="mt-6 grid gap-3 text-sm sm:grid-cols-3">
                {[[Clock, 'Response window ends'], [AlertTriangle, 'Request flagged unresolved'], [BadgeCheck, 'Administrator escalates']].map(([Icon, t], i) => {
                  const I = Icon as typeof Clock;
                  return <div key={i} className="flex items-center gap-2.5 rounded-xl bg-white/5 px-3.5 py-3 ring-1 ring-white/10"><I className="size-4 text-ember-300" />{t as string}</div>;
                })}
              </div>
            </div>
          </div>
        </div>
      </section>
      <section className="bg-white py-20">
        <div className="mx-auto max-w-4xl px-5 sm:px-8">
          <h2 className="text-3xl font-bold tracking-tight">Common questions</h2>
          <dl className="mt-8 divide-y divide-cream-300 border-y border-cream-300">
            {faq.map((f) => (
              <div key={f.q} className="py-6">
                <dt className="font-semibold text-forest-900">{f.q}</dt>
                <dd className="mt-2 text-ink-muted">{f.a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <CtaBand />
    </>
  );
}

// ---------------------------------------------------------------- Categories
export function CategoriesPage() {
  return (
    <>
      <PageIntro eyebrow="Support categories" title="The kinds of help Mirembe coordinates">
        <p>Choose the category closest to the need when you report it. The organisations handling it can adjust it later.</p>
      </PageIntro>
      <section className="mx-auto grid max-w-7xl gap-5 px-5 py-20 sm:px-8 md:grid-cols-2">
        {CATEGORIES.map((c) => (
          <article key={c.value} className="flex gap-5 rounded-2xl border border-cream-300 bg-white p-6 shadow-card">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-forest-50 text-forest-600 ring-1 ring-forest-100"><c.icon className="size-6" /></span>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold">{c.label}</h2>
              <p className="mt-1 text-[15px] text-ink-muted">{c.description}</p>
              {c.examples.length > 0 && (
                <ul className="mt-4 flex flex-wrap gap-1.5">
                  {c.examples.map((e) => <li key={e} className="rounded-full bg-cream-100 px-2.5 py-1 text-xs font-medium text-ink-muted ring-1 ring-cream-300">{e}</li>)}
                </ul>
              )}
              <Link to={`/report?category=${c.value}`} className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-forest-600 hover:text-forest-800">Report this need <ArrowRight className="size-3.5" /></Link>
            </div>
          </article>
        ))}
      </section>
    </>
  );
}

// ---------------------------------------------------------------- Contact
export function ContactPage() {
  const details = [
    SITE.contactEmail && { icon: Mail, label: 'Email', value: <a href={`mailto:${SITE.contactEmail}`} className="hover:underline">{SITE.contactEmail}</a> },
    SITE.contactPhone && { icon: Phone, label: 'Phone', value: <a href={`tel:${SITE.contactPhone.replace(/\s/g, '')}`} className="hover:underline">{SITE.contactPhone}</a> },
    SITE.contactAddress && { icon: MapPin, label: 'Address', value: SITE.contactAddress },
  ].filter(Boolean) as { icon: typeof Mail; label: string; value: ReactNode }[];
  const routes = [
    { icon: FileText, title: 'Someone needs support', text: 'Submit a report. It goes straight to the review queue.', to: '/report', cta: 'Report a need' },
    { icon: Search, title: 'You already reported a need', text: 'Use your reference number to see its current stage.', to: '/track', cta: 'Track a report' },
    { icon: Building2, title: 'You run a CBO or NGO', text: 'Register your organisation to join the network.', to: '/register', cta: 'Register' },
  ];
  return (
    <>
      <PageIntro eyebrow="Contact" title="Get in touch">
        <p>The fastest way to get help for someone is to report the need directly.</p>
      </PageIntro>
      <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
        <div className="grid gap-4 md:grid-cols-3">
          {routes.map((r) => (
            <div key={r.title} className="flex flex-col rounded-2xl border border-cream-300 bg-white p-6 shadow-card">
              <span className="grid size-11 place-items-center rounded-xl bg-forest-50 text-forest-600 ring-1 ring-forest-100"><r.icon className="size-5" /></span>
              <h2 className="mt-5 font-semibold">{r.title}</h2>
              <p className="mt-1.5 flex-1 text-sm text-ink-muted">{r.text}</p>
              <Button asChild variant="outline" className="mt-5 w-fit"><Link to={r.to}>{r.cta} <ArrowRight /></Link></Button>
            </div>
          ))}
        </div>
        <div className="mt-10 rounded-3xl border border-cream-300 bg-cream-50 p-8">
          <h2 className="text-lg font-semibold">Contact the Mirembe team</h2>
          {details.length > 0 ? (
            <dl className="mt-6 grid gap-6 sm:grid-cols-3">
              {details.map((d) => (
                <div key={d.label} className="flex gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-forest-600 ring-1 ring-cream-300"><d.icon className="size-4" /></span>
                  <div><dt className="text-xs font-medium tracking-wide text-ink-subtle uppercase">{d.label}</dt><dd className="mt-0.5 text-sm font-medium text-forest-900">{d.value}</dd></div>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-2 text-sm text-ink-muted">Direct contact details have not been published yet. Please use the options above.</p>
          )}
        </div>
      </section>
    </>
  );
}

function CtaBand() {
  return (
    <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
      <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-forest-600 px-8 py-10 sm:flex-row sm:items-center sm:px-12">
        <div>
          <h2 className="text-2xl font-bold text-white">Know of a need in your community?</h2>
          <p className="mt-1 text-forest-50/80">Report it in a few minutes. No account needed.</p>
        </div>
        <div className="flex gap-3">
          <Button asChild variant="accent" size="lg"><Link to="/report">Report a need <ArrowRight /></Link></Button>
        </div>
      </div>
      <p className="mt-6 flex items-center justify-center gap-2 text-sm text-ink-muted"><CheckCircle2 className="size-4 text-forest-500" /> Organisations can <Link to="/register" className="font-semibold text-forest-700 hover:underline">register here</Link>.</p>
    </section>
  );
}
