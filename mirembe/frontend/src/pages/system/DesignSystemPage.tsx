import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { AlertTriangle, ArrowRight, CheckCircle2, Clock, FileSearch, Inbox, Search, Send, Trash2 } from 'lucide-react';
import { Logo, LogoMark } from '@/components/common/Logo';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { StatGridSkeleton, TableSkeleton } from '@/components/common/LoadingState';
import { StatCard } from '@/components/dashboard/StatCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CATEGORIES } from '@/constants/categories';
import { INTERVENTION_STATUS, REFERRAL_STATUS, REPORT_STATUS, REQUEST_STATUS, URGENCY, type StatusMeta } from '@/constants/status';
import { DISTRICTS } from '@/constants/districts';
import { ApiError } from '@/services/api';

/**
 * Living reference for the Mirembe design system. Every screen is built from these pieces.
 * Reachable at /design-system during development.
 */
export function DesignSystemPage() {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-mist-300 bg-mist-100/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <Logo withTagline />
          <span className="hidden rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold whitespace-nowrap sm:inline-flex text-brand-700 ring-1 ring-brand-100">Design system · v0.1</span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-16 px-6 py-12">
        <PageHeader
          eyebrow="Mirembe foundations"
          title="Design system"
          description="Colours, type, components and status language shared by the public site and the Admin, CBO and NGO workspaces."
        />

        <Section title="Colour" description="Purple leads: primary actions, active navigation and links. Black for headings, white for surfaces, lavender for the page. Green, amber and red only for status.">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Swatch name="Primary purple" hex="#54258F" className="bg-brand-600 text-white" note="Primary buttons, active navigation, links" />
            <Swatch name="Deep purple" hex="#3D176D" className="bg-brand-800 text-white" note="Hover states and dark surfaces" />
            <Swatch name="Black" hex="#17131D" className="bg-ink text-white" note="Headings and key text" />
            <Swatch name="White" hex="#FFFFFF" className="bg-white text-ink ring-1 ring-mist-300 ring-inset" note="Cards and content surfaces" />
            <Swatch name="Lavender" hex="#F6F3FA" className="bg-mist-100 text-ink ring-1 ring-mist-300 ring-inset" note="Page background" />
            <Swatch name="Light purple" hex="#EDE5F7" className="bg-brand-100 text-brand-800" note="Selected and highlighted states" />
            <Swatch name="Muted grey" hex="#6B6472" className="bg-ink-muted text-white" note="Secondary text" />
            <Swatch name="Border grey" hex="#E9E5EE" className="bg-mist-300 text-ink" note="Borders and dividers" />
          </div>
          <div className="mt-6 flex overflow-hidden rounded-2xl ring-1 ring-mist-300">
            {['bg-brand-50', 'bg-brand-100', 'bg-brand-200', 'bg-brand-300', 'bg-brand-400', 'bg-brand-500', 'bg-brand-600', 'bg-brand-700', 'bg-brand-800', 'bg-brand-900'].map((c) => (
              <div key={c} className={`h-12 flex-1 ${c}`} title={c} />
            ))}
          </div>
        </Section>

        <Section title="Typography" description="Inter, tight tracking on headings, tabular figures for numbers.">
          <Card className="gap-5 px-8 py-8">
            <p className="text-4xl leading-[1.05] font-bold tracking-tight text-brand-800 sm:text-display">From Vulnerability to Possibility.</p>
            <h2 className="text-3xl font-bold">Section heading — 30 / bold</h2>
            <h3 className="text-xl font-semibold">Card heading — 20 / semibold</h3>
            <p className="max-w-2xl text-[15px] leading-relaxed text-ink-muted">
              Body copy at 15px. Mirembe helps communities report a need and lets local organisations ask several NGOs for help at once, so that no request is left behind.
            </p>
            <p className="eyebrow">Eyebrow label</p>
            <p className="tabular text-2xl font-bold text-ink">1,284 · 96 · 3.2 days</p>
          </Card>
        </Section>

        <Section title="Brand" description="The mark: two arcs meeting, a hand reaching a hand.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Card className="items-center justify-center py-10"><Logo withTagline /></Card>
            <Card className="items-center justify-center border-brand-800 bg-brand-800 py-10"><Logo inverted withTagline /></Card>
          </div>
          <div className="mt-4 flex items-center gap-4"><LogoMark className="size-8" /><LogoMark className="size-12" /><LogoMark inverted className="size-12 rounded-xl ring-1 ring-mist-300" /></div>
        </Section>

        <Section title="Buttons">
          <div className="flex flex-wrap items-center gap-3">
            <Button>Primary action</Button>
            <Button variant="accent">Report a need <ArrowRight /></Button>
            <Button variant="outline"><Search /> Track a report</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="destructive-outline"><Trash2 /> Remove</Button>
            <Button variant="link">Text link</Button>
            <Button disabled>Disabled</Button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button size="lg">Large</Button><Button>Default</Button><Button size="sm">Small</Button><Button size="xs">Extra small</Button>
          </div>
          <div className="mt-4 flex flex-wrap gap-3 rounded-2xl bg-brand-800 p-5">
            <Button variant="accent">On dark: accent</Button>
            <Button variant="on-dark">On dark: subtle</Button>
          </div>
        </Section>

        <Section title="Status language" description="Six tones, always a dot plus a label. The same status reads the same in every workspace.">
          <div className="grid gap-6 md:grid-cols-2">
            <BadgeGroup title="Report" items={Object.values(REPORT_STATUS)} />
            <BadgeGroup title="Support request" items={Object.values(REQUEST_STATUS)} />
            <BadgeGroup title="Referral (one per NGO)" items={Object.values(REFERRAL_STATUS)} />
            <BadgeGroup title="Intervention" items={Object.values(INTERVENTION_STATUS)} />
            <BadgeGroup title="Urgency" items={Object.values(URGENCY)} />
          </div>
        </Section>

        <Section title="Statistic cards" description="Alert tone only lights up when there is something to act on.">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatCard label="Total reports" value={1284} icon={Inbox} to="/design-system" hint="Demonstration figure" />
            <StatCard label="Awaiting review" value={12} icon={Clock} tone="attention" />
            <StatCard label="Referrals accepted" value={318} icon={CheckCircle2} />
            <StatCard label="Unresolved requests" value={3} icon={AlertTriangle} tone="danger" />
          </div>
        </Section>

        <Section title="Forms" description="React Hook Form and Zod. Errors appear under the field, in plain language.">
          <DemoForm />
        </Section>

        <Section title="Data table">
          <DemoTable />
        </Section>

        <Section title="Feedback" description="Empty, loading and error states, confirmations and toasts.">
          <div className="grid gap-4 *:min-w-0 lg:grid-cols-2">
            <Card className="py-0"><EmptyState icon={FileSearch} title="No reports match these filters" description="Try a different district or clear the search." action={<Button variant="outline" size="sm">Clear filters</Button>} /></Card>
            <Card className="py-0"><ErrorState error={new ApiError('We could not reach Mirembe. Check your connection and try again.', 0, 'NETWORK_ERROR')} onRetry={() => toast.info('Retrying…')} /></Card>
            <Card className="py-0"><TableSkeleton rows={4} /></Card>
            <Card className="justify-center gap-4 px-6"><FeedbackButtons /></Card>
          </div>
          <div className="mt-4"><StatGridSkeleton /></div>
        </Section>

        <Section title="Support categories">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {CATEGORIES.map((c) => (
              <div key={c.value} className="flex gap-3.5 rounded-2xl border border-mist-300 bg-white p-4 shadow-card">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100"><c.icon className="size-[18px]" /></span>
                <span><span className="block text-sm font-semibold text-ink">{c.label}</span><span className="mt-0.5 block text-xs text-ink-muted">{c.description}</span></span>
              </div>
            ))}
          </div>
        </Section>
      </main>
    </div>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-5 border-b border-mist-300 pb-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function Swatch({ name, hex, note, className }: { name: string; hex: string; note: string; className: string }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-mist-300 bg-white shadow-card">
      <div className={`flex h-24 items-end p-4 ${className}`}><span className="text-sm font-semibold">{name}</span></div>
      <div className="flex items-center justify-between px-4 py-3 text-xs"><span className="text-ink-muted">{note}</span><code className="font-mono text-ink-subtle">{hex}</code></div>
    </div>
  );
}

function BadgeGroup({ title, items }: { title: string; items: StatusMeta[] }) {
  return (
    <div className="rounded-2xl border border-mist-300 bg-white p-5 shadow-card">
      <p className="mb-3 text-xs font-semibold tracking-wide text-ink-subtle uppercase">{title}</p>
      <div className="flex flex-wrap gap-2">{items.map((m) => <StatusBadge key={m.label} meta={m} />)}</div>
    </div>
  );
}

const demoSchema = z.object({
  category: z.string().min(1, 'Choose the kind of help needed'),
  district: z.string().min(1, 'Choose a district'),
  description: z.string().trim().min(20, 'Please describe the situation in at least 20 characters'),
  consent: z.boolean().refine((v) => v, 'Please confirm before continuing'),
});

function DemoForm() {
  const form = useForm<z.infer<typeof demoSchema>>({ resolver: zodResolver(demoSchema), defaultValues: { category: '', district: '', description: '', consent: false } });
  return (
    <Card className="px-6 sm:px-8">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(() => toast.success('Looks good', { description: 'This is a design preview; nothing was sent.' }))} noValidate className="grid gap-5 md:grid-cols-2">
          <FormField control={form.control} name="category" render={({ field }) => (
            <FormItem>
              <FormLabel>Support category</FormLabel>
              <Select onValueChange={field.onChange} value={field.value}>
                <FormControl><SelectTrigger className="w-full"><SelectValue placeholder="Select a category" /></SelectTrigger></FormControl>
                <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )} />
          <FormField control={form.control} name="district" render={({ field }) => (
            <FormItem>
              <FormLabel>District</FormLabel>
              <Select onValueChange={field.onChange} value={field.value}>
                <FormControl><SelectTrigger className="w-full"><SelectValue placeholder="Select a district" /></SelectTrigger></FormControl>
                <SelectContent className="max-h-72">{DISTRICTS.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )} />
          <FormField control={form.control} name="description" render={({ field }) => (
            <FormItem className="md:col-span-2">
              <FormLabel>What is happening?</FormLabel>
              <FormControl><Textarea placeholder="Describe the situation, who is affected and what help is needed." {...field} /></FormControl>
              <FormDescription>Do not include names of children or medical details.</FormDescription>
              <FormMessage />
            </FormItem>
          )} />
          <FormField control={form.control} name="consent" render={({ field }) => (
            <FormItem className="md:col-span-2">
              <div className="flex items-start gap-3">
                <FormControl><Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} className="mt-0.5" /></FormControl>
                <FormLabel className="font-normal leading-snug text-ink-muted">The information is accurate to the best of my knowledge.</FormLabel>
              </div>
              <FormMessage />
            </FormItem>
          )} />
          <div className="flex gap-2 md:col-span-2">
            <Button type="submit">Validate</Button>
            <Button type="button" variant="ghost" onClick={() => form.reset()}>Reset</Button>
          </div>
        </form>
      </Form>
      <div className="mt-6 grid gap-4 border-t border-mist-200 pt-6 md:grid-cols-2">
        <div><label className="mb-2 block text-sm font-medium" htmlFor="ds-search">Search</label>
          <div className="relative"><Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle" /><Input id="ds-search" className="pl-9" placeholder="Search by reference or community" /></div>
        </div>
        <div><p className="mb-2 text-sm font-medium">Intervention progress</p><Progress value={60} className="h-2 bg-brand-50 [&>div]:bg-brand-600" /><p className="tabular mt-1.5 text-xs text-ink-muted">60% · Second parcel delivered</p></div>
      </div>
    </Card>
  );
}

function DemoTable() {
  const rows = [
    { ngo: 'Bright Futures Education Trust', status: REFERRAL_STATUS.ACCEPTED, note: 'We can cover fees and uniforms for this term.' },
    { ngo: 'Community Food Bank Uganda', status: REFERRAL_STATUS.PENDING, note: '—' },
    { ngo: 'Youth Skills Collective', status: REFERRAL_STATUS.DECLINED, note: 'No capacity this term.' },
    { ngo: 'Hope Health Alliance', status: REFERRAL_STATUS.MORE_INFORMATION_REQUIRED, note: 'Do any of the children have a known medical condition?' },
  ];
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="border-b border-mist-200 py-5">
        <CardTitle>REQ-2026-00001 · School reintegration and food for three siblings</CardTitle>
        <CardDescription>One request, four NGOs, four independent answers. (Demonstration data)</CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader>
            <TableRow className="bg-mist-50 hover:bg-mist-50">
              <TableHead className="pl-6">NGO</TableHead><TableHead>Response</TableHead><TableHead className="pr-6">Message</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.ngo}>
                <TableCell className="pl-6 font-medium text-ink">{r.ngo}</TableCell>
                <TableCell><StatusBadge meta={r.status} /></TableCell>
                <TableCell className="max-w-sm truncate pr-6 text-ink-muted">{r.note}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function FeedbackButtons() {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  return (
    <>
      <p className="text-sm text-ink-muted">Toasts confirm what happened. Important actions ask first.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => toast.success('Referrals dispatched', { description: 'Sent to 4 NGOs. Each will respond independently.' })}>Success toast</Button>
        <Button variant="outline" size="sm" onClick={() => toast.warning('Request flagged as unresolved')}>Warning toast</Button>
        <Button variant="outline" size="sm" onClick={() => toast.error('Already referred to: Hope Health Alliance')}>Error toast</Button>
        <Button size="sm" onClick={() => setOpen(true)}><Send /> Dispatch…</Button>
      </div>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Send this request to 4 NGOs?"
        description="Each NGO will be notified and can accept, decline or ask for more information on its own."
        confirmLabel="Dispatch referrals"
        pending={pending}
        onConfirm={() => {
          setPending(true);
          setTimeout(() => { setPending(false); setOpen(false); toast.success('Preview only: nothing was sent'); }, 900);
        }}
      />
    </>
  );
}
