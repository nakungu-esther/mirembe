import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Building2, CheckCircle2, Clock, FileText, HandHeart, Mail, MapPin, Phone, Plus, Search, Send, Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Reveal } from '@/components/common/Reveal';
import { CATEGORIES } from '@/constants/categories';
import { SITE } from '@/constants/site';

export function PageIntro({ eyebrow, title, children }: { eyebrow: string; title: ReactNode; children?: ReactNode }) {
  return (
    <section className="relative overflow-hidden border-b border-mist-300">
      <div aria-hidden className="bg-dots absolute inset-0 opacity-50 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
      <div className="relative mx-auto max-w-4xl px-5 pt-16 pb-14 text-center sm:px-8 md:pt-20">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-ink sm:text-[2.5rem] sm:leading-tight">{title}</h1>
        {children && <div className="mx-auto mt-5 max-w-2xl text-lg text-ink-muted">{children}</div>}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- About
export function AboutPage() {
  const example = [
    { icon: FileText, title: 'You tell us what’s needed', text: 'Say which school needs books and where it is. Keep the reference number Mirembe gives you.' },
    { icon: Users, title: 'A local group checks', text: 'The Mirembe team shares your report with a group near the school. The group checks what the school needs and asks other groups for help.' },
    { icon: HandHeart, title: 'Groups offer help if they can', text: 'A group that has books can offer to bring them. Use your reference number to check whether help is on the way.' },
  ];

  return (
    <>
      <section className="bg-[#fcfaf7] py-6 sm:py-10">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="grid overflow-hidden rounded-[1.5rem] bg-brand-900 lg:grid-cols-[1fr_1fr]">
            <div className="relative flex flex-col items-start justify-center bg-linear-to-br from-brand-600 via-brand-800 to-brand-900 p-6 sm:p-9 lg:p-10 xl:p-12">
              <div className="motion-safe:animate-fade-up">
                <p className="text-sm font-semibold text-brand-100">About Mirembe</p>
                <h1 className="mt-3 max-w-[15ch] text-3xl leading-[1.08] font-bold tracking-tight text-white sm:text-5xl">Find help near you</h1>
                <p className="mt-4 max-w-[45ch] text-base leading-relaxed text-brand-50">
                  Mirembe helps people in Uganda find local groups that offer things like food, school supplies or health support.
                  You can contact a group yourself or tell us what someone needs so a local group can look into it.
                </p>
                <div className="mt-6 flex flex-wrap gap-2.5">
                  <Button asChild variant="accent"><Link to="/find-support"><Search aria-hidden="true" /> Find support</Link></Button>
                  <Button asChild variant="on-dark"><Link to="/report">Report a need <ArrowRight aria-hidden="true" /></Link></Button>
                </div>
                <p className="mt-3 text-sm text-brand-100">You can do either without an account.</p>
              </div>
            </div>
            <figure className="relative min-h-56 overflow-hidden sm:min-h-72 lg:min-h-full">
              <img src="/images/about-neighbours.jpg" width={1448} height={1086} alt="Neighbours sorting supplies together around a table"
                className="absolute inset-0 size-full object-cover object-[50%_54%]" fetchPriority="high" />
              <figcaption className="absolute inset-x-0 bottom-0 bg-linear-to-t from-brand-950/90 to-transparent px-5 pt-8 pb-3 text-xs text-white">Illustration of neighbours sharing supplies</figcaption>
            </figure>
          </div>
        </div>
      </section>

      <section aria-label="Mission and vision" className="bg-[#fcfaf7] pb-7 sm:pb-10">
        <div className="mx-auto grid max-w-7xl gap-3 px-5 sm:grid-cols-2 sm:gap-4 sm:px-8">
          <Reveal className="flex items-start gap-3 rounded-xl border border-brand-200 bg-white p-4 sm:p-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-100 text-brand-700"><HandHeart aria-hidden="true" className="size-5" /></span>
            <div>
              <h2 className="text-lg font-semibold text-ink">Our mission</h2>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted sm:text-base">Help people in Uganda find local groups that can support them, and make it easy to report a need and see what happens next.</p>
            </div>
          </Reveal>
          <Reveal className="flex items-start gap-3 rounded-xl border border-brand-200 bg-white p-4 sm:p-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-100 text-brand-700"><Users aria-hidden="true" className="size-5" /></span>
            <div>
              <h2 className="text-lg font-semibold text-ink">Our vision</h2>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted sm:text-base">A Uganda where everyone knows where to turn for help, and local groups work together so people in need aren’t overlooked.</p>
            </div>
          </Reveal>
        </div>
      </section>

      <section aria-labelledby="about-example" className="bg-white py-10 sm:py-14">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <Reveal>
            <h2 id="about-example" className="text-2xl font-bold tracking-tight sm:text-3xl">What if a school near you needs books?</h2>
            <p className="mt-2 text-sm text-ink-muted sm:text-base">Here’s an example of what can happen after you report a need.</p>
          </Reveal>
          <ol className="mt-5 grid gap-3 sm:gap-4 lg:grid-cols-3">
            {example.map((step, index) => (
              <li key={step.title} className="flex items-start gap-3 rounded-xl border border-brand-100 bg-brand-50/80 p-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-700 text-white"><step.icon aria-hidden="true" className="size-4.5" /></span>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-ink sm:text-base">{index + 1}. {step.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-ink-muted">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-4 max-w-3xl text-sm leading-relaxed text-ink-muted">Sometimes no group can help right away. The Mirembe team can ask other groups, and you can check for updates.</p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand-200 bg-brand-100/70 p-5 sm:px-7">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white text-brand-700"><Clock aria-hidden="true" className="size-5" /></span>
            <div>
              <h2 className="text-lg font-semibold text-ink">Already sent a report?</h2>
              <p className="mt-1 text-sm text-ink-muted">Enter your reference number to see the latest update.</p>
            </div>
          </div>
          <Button asChild><Link to="/track">Track my report <ArrowRight aria-hidden="true" /></Link></Button>
        </div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- How it works
export function HowItWorksPage() {
  const steps = [
    { icon: FileText, title: 'You send a report', text: 'Tell us what is needed, where it is needed and how many people are affected. Save the reference number you get.' },
    { icon: Search, title: 'Mirembe reads it', text: 'The Mirembe team checks your report and sends it to a local group that knows the area.' },
    { icon: Users, title: 'A local group checks the need', text: 'The group follows up in the community to find out what help is needed.' },
    { icon: Send, title: 'The group asks for help', text: 'Once the need is confirmed, the local group can ask several organisations that offer the right kind of support.' },
    { icon: HandHeart, title: 'Organisations that can help respond', text: 'A group that agrees to help records what it is doing, so progress can be followed.' },
    { icon: CheckCircle2, title: 'The local group follows up', text: 'They check whether the support met the need. Use your reference number to see the latest update.' },
  ];
  const questions = [
    { title: 'Do I need to sign in?', text: 'Anyone can send a report or check its progress without an account.' },
    { title: 'Who sees my name and phone number?', text: 'You can leave them blank. If you share them, the Mirembe team and the local group handling your report can see them. They stay off the public tracking page.' },
    { title: 'What if nobody can help right away?', text: 'Mirembe alerts the team so they can follow up or ask other groups. You can still check for updates with your reference number.' },
    { title: 'Can I contact a group myself?', text: 'Yes. Search by the kind of help you need and your district.', link: { to: '/find-support', label: 'Find support' } },
    { title: 'How does my organisation join?', text: 'Register your group. The Mirembe team checks your details before you can work on cases.', link: { to: '/register', label: 'Register your organisation' } },
  ];

  return (
    <>
      <section className="bg-[#fcfaf7] py-6 sm:py-10">
        <header className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="grid items-center gap-5 rounded-2xl bg-linear-to-br from-brand-600 via-brand-800 to-brand-900 p-5 text-white sm:p-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-8 lg:p-10">
            <div className="motion-safe:animate-fade-up">
              <h1 className="text-3xl leading-tight font-bold tracking-tight text-white sm:text-[2.5rem]">How Mirembe works</h1>
              <p className="mt-3 max-w-[46ch] text-sm leading-relaxed text-brand-50 sm:text-base">
                If someone needs food, school supplies or health support, tell Mirembe. We share the report with a local group that can look into it and ask others for help.
              </p>
              <Button asChild variant="accent" className="mt-5"><Link to="/report">Report a need <ArrowRight aria-hidden="true" /></Link></Button>
            </div>
            <div className="rounded-xl border border-white/20 bg-white/10 p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white text-brand-700"><Clock aria-hidden="true" className="size-4.5" /></span>
                <div>
                  <h2 className="font-semibold text-white">Already sent a report?</h2>
                  <p className="mt-1 text-sm leading-relaxed text-brand-100">Use the reference number you got when you sent it.</p>
                  <Link to="/track" className="mt-3 inline-flex min-h-8 items-center gap-1.5 rounded text-sm font-semibold text-white underline underline-offset-4">Track my report <ArrowRight aria-hidden="true" className="size-4" /></Link>
                </div>
              </div>
            </div>
          </div>
        </header>
      </section>

      <section aria-labelledby="report-steps" className="bg-white py-8 sm:py-12">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <Reveal><h2 id="report-steps" className="text-2xl font-bold tracking-tight sm:text-3xl">What happens to your report</h2></Reveal>
          <ol className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {steps.map((step, index) => (
              <li key={step.title} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-xl border border-brand-100 bg-brand-50/65 p-4">
                <span aria-hidden="true" className="grid size-9 place-items-center rounded-lg bg-brand-700 text-white"><step.icon className="size-4.5" /></span>
                <div>
                  <h3 className="text-sm font-semibold leading-snug text-ink sm:text-base">{index + 1}. {step.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-ink-muted">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <ReferralExample />

      <section aria-labelledby="how-questions" className="bg-[#fcfaf7] py-8 sm:py-12">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <h2 id="how-questions" className="scroll-mt-24 text-2xl font-bold tracking-tight">Common questions</h2>
          <div className="mt-4 divide-y divide-brand-100 overflow-hidden rounded-xl border border-brand-100 bg-white">
            {questions.map((question) => (
              <details key={question.title} className="group px-4 py-2 sm:px-5">
                <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 rounded-md text-sm font-semibold text-ink marker:hidden [&::-webkit-details-marker]:hidden">
                  {question.title}
                  <Plus aria-hidden="true" className="size-4 shrink-0 text-brand-700 group-open:rotate-45 motion-safe:transition-transform" />
                </summary>
                <p className="max-w-prose pb-3 text-sm leading-relaxed text-ink-muted">
                  {question.text}{question.link && <> <Link to={question.link.to} className="font-semibold text-brand-700 underline underline-offset-4">{question.link.label}</Link>.</>}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

const EXAMPLE_GROUPS = ['Local food group', 'Community food bank', 'Family support group'] as const;
type ExampleGroup = typeof EXAMPLE_GROUPS[number];
const EXAMPLE_ANSWERS = {
  waiting: 'No answer yet',
  accepted: 'Can help',
  details: 'Needs more details',
  declined: 'Can’t help',
} as const;
type ExampleAnswer = keyof typeof EXAMPLE_ANSWERS;

function ReferralExample() {
  const [answers, setAnswers] = useState<Partial<Record<ExampleGroup, ExampleAnswer>>>({});
  const replies = EXAMPLE_GROUPS.map((group) => answers[group] ?? 'waiting');
  const accepted = replies.filter((reply) => reply === 'accepted').length;
  const allDeclined = replies.every((reply) => reply === 'declined');
  const needsDetails = replies.includes('details');
  const update = accepted > 0
    ? `${accepted === 1 ? 'One group has' : `${accepted} groups have`} offered to help. The local team can follow up with them.`
    : allDeclined ? 'All three groups said they can’t help. Mirembe alerts the team so they can ask other groups.'
      : needsDetails ? 'A group has asked for more details. The local team can reply before that group makes a decision.'
        : 'The local team is waiting to hear which groups can help.';

  return (
    <section aria-labelledby="example-responses" className="border-y border-brand-100 bg-brand-50/70 py-8 sm:py-12">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid gap-5 rounded-2xl border border-brand-100 bg-white p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-8">
          <div className="min-w-0">
            <h2 id="example-responses" className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">Try an example</h2>
            <p className="mt-2 max-w-[45ch] text-sm leading-relaxed text-ink-muted">A family needs food. Choose how each group replies to see what the local team can do next.</p>
            <div role="status" aria-atomic="true" className="mt-4 flex min-h-20 items-start gap-2 rounded-xl bg-brand-50 px-3.5 py-3 text-sm leading-relaxed text-brand-900">
              <HandHeart aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-700" />
              <p>{update}</p>
            </div>
          </div>
          <fieldset className="min-w-0 space-y-2">
            <legend className="pb-1 text-sm font-semibold text-ink">How do the groups answer?</legend>
            {EXAMPLE_GROUPS.map((group) => (
              <label key={group} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-lg border border-mist-300 px-3 py-2">
                <span className="text-sm font-medium text-ink">{group}</span>
                <select value={answers[group] ?? 'waiting'} onChange={(event) => {
                  const answer = event.currentTarget.value as ExampleAnswer;
                  setAnswers((previous) => ({ ...previous, [group]: answer }));
                }} className="min-h-9 max-w-full rounded-md border border-brand-200 bg-brand-50 px-2 text-sm text-brand-900">
                  {Object.entries(EXAMPLE_ANSWERS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            ))}
            <Button type="button" variant="ghost" size="sm" onClick={() => setAnswers({})} disabled={replies.every((reply) => reply === 'waiting')}>Reset example</Button>
          </fieldset>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- Categories
export function CategoriesPage() {
  return (
    <>
      <PageIntro eyebrow="Support categories" title="The kinds of help Mirembe coordinates">
        <p>Choose the category closest to the need when you report it. The organisations handling it can adjust it later.</p>
      </PageIntro>
      <section className="mx-auto grid max-w-7xl gap-5 px-5 py-14 sm:px-8 md:grid-cols-2">
        {CATEGORIES.map((c) => (
          <article key={c.value} className="flex gap-5 rounded-2xl border border-mist-300 bg-white p-6 shadow-card">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100"><c.icon className="size-6" /></span>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold">{c.label}</h2>
              <p className="mt-1 text-[15px] text-ink-muted">{c.description}</p>
              {c.examples.length > 0 && (
                <ul className="mt-4 flex flex-wrap gap-1.5">
                  {c.examples.map((e) => <li key={e} className="rounded-full bg-mist-100 px-2.5 py-1 text-xs font-medium text-ink-muted ring-1 ring-mist-300">{e}</li>)}
                </ul>
              )}
              <Link to={`/report?category=${c.value}`} className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:text-brand-800">Report this need <ArrowRight className="size-3.5" /></Link>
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
    { icon: Mail, label: 'Email', value: SITE.contactEmail, href: SITE.contactEmail ? `mailto:${SITE.contactEmail}` : undefined },
    { icon: Phone, label: 'Phone', value: SITE.contactPhone, href: SITE.contactPhone ? `tel:${SITE.contactPhone.replace(/\s/g, '')}` : undefined },
    { icon: MapPin, label: 'Address', value: SITE.contactAddress },
  ].filter((detail) => !!detail.value);
  const routes = [
    { icon: Search, title: 'Find support', text: 'Look for a local group by district and the kind of help you need.', to: '/find-support' },
    { icon: FileText, title: 'Report a need', text: 'Tell us what someone needs and where they are so a local group can check.', to: '/report' },
    { icon: Clock, title: 'Track a report', text: 'Use your reference number to check for updates.', to: '/track' },
    { icon: Building2, title: 'Register your organisation', text: 'Join Mirembe as a local group, NGO or rehabilitation centre.', to: '/register' },
  ];

  return (
    <div className="bg-[#fcfaf7]">
      <div className="mx-auto max-w-7xl space-y-6 px-5 py-6 sm:px-8 sm:py-10">
        <header className="grid overflow-hidden rounded-2xl bg-brand-900 lg:grid-cols-[1.25fr_1fr]">
          <div className="flex flex-col items-start justify-center bg-linear-to-br from-brand-600 via-brand-800 to-brand-900 p-5 text-white sm:p-9 lg:p-10">
            <h1 className="text-3xl leading-tight font-bold tracking-tight text-white sm:text-[2.5rem]">How can we help?</h1>
            <p className="mt-3 max-w-[44ch] text-sm leading-relaxed text-brand-50 sm:text-base">
              Find a group that offers the support you need, follow up on a report, or reach the Mirembe team with a question.
            </p>
            <Button asChild variant="accent" className="mt-5">
              <Link to="/find-support"><Search aria-hidden="true" /> Find help near you</Link>
            </Button>
          </div>
          <figure className="relative min-h-44 overflow-hidden sm:min-h-52">
            <img src="/images/community-women.jpg" alt="Women gathered together in Uganda" width={1280} height={850}
              className="absolute inset-0 size-full object-cover object-[50%_46%]" fetchPriority="high" />
          </figure>
        </header>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
          <section aria-labelledby="contact-options" className="overflow-hidden rounded-2xl border border-brand-100 bg-white">
            <h2 id="contact-options" className="border-b border-brand-100 bg-brand-50/75 px-4 py-3 text-base font-semibold text-ink sm:px-5">What do you need to do?</h2>
            <ul className="divide-y divide-mist-200">
              {routes.map((route) => (
                <li key={route.to}>
                  <Link to={route.to} className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3.5 hover:bg-brand-50 sm:px-5">
                    <span className="grid size-9 place-items-center rounded-lg bg-brand-100 text-brand-700"><route.icon aria-hidden="true" className="size-4.5" /></span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-ink sm:text-base">{route.title}</span>
                      <span className="mt-0.5 block text-sm leading-snug text-ink-muted">{route.text}</span>
                    </span>
                    <ArrowRight aria-hidden="true" className="size-4 text-brand-700 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="contact-team" className="overflow-hidden rounded-2xl border border-brand-100 bg-white">
            <div className="border-b border-brand-100 bg-brand-50/75 px-4 py-3 sm:px-5">
              <h2 id="contact-team" className="text-base font-semibold text-ink">Contact the Mirembe team</h2>
              <p className="mt-1 text-sm text-ink-muted">For questions about Mirembe, working together, or having your organisation verified.</p>
            </div>
            {details.length > 0 ? (
              <dl className="divide-y divide-mist-200">
                {details.map((detail) => (
                  <div key={detail.label} className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-100 text-brand-700"><detail.icon aria-hidden="true" className="size-4" /></span>
                    <div className="min-w-0">
                      <dt className="text-xs font-medium text-ink-muted">{detail.label}</dt>
                      <dd className="mt-0.5 wrap-anywhere text-sm font-semibold text-ink">
                        {detail.href ? <a href={detail.href} className="text-brand-700 underline-offset-4 hover:underline">{detail.value}</a> : detail.value}
                      </dd>
                    </div>
                  </div>
                ))}
              </dl>
            ) : (
              <div className="px-4 py-3.5 sm:px-5">
                <p className="text-sm leading-relaxed text-ink-muted">Mirembe hasn’t published its email address or phone number yet.</p>
                <Link to="/how-it-works#how-questions" className="mt-2 inline-flex min-h-8 items-center gap-2 rounded-md text-sm font-semibold text-brand-700 underline-offset-4 hover:underline">
                  Read common questions <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
