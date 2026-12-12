// /invite/:token — a colleague invited by a CBO sets up their own sign-in. The link works once and
// expires after 7 days; the API checks both.
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle2, Loader2, Link2Off } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { EmptyState } from '@/components/common/EmptyState';
import { TextField, applyServerErrors } from '@/components/forms/fields';
import { STAFF_ROLE } from '@/constants/cbo';
import { useActionMutation } from '@/hooks/useActionMutation';
import { staffService } from '@/services/cboService';
import { formatDateTime } from '@/utils/format';
import { PageIntro } from './InfoPages';

const schema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(120),
  phone: z.string().trim().max(40),
  password: z.string().min(8, 'Use at least 8 characters').max(128).regex(/[A-Za-z]/, 'Include at least one letter').regex(/\d/, 'Include at least one number'),
  confirm: z.string().min(1, 'Confirm your password'),
}).refine((v) => v.password === v.confirm, { message: 'Passwords do not match', path: ['confirm'] });
type Values = z.infer<typeof schema>;

export function AcceptInvitationPage() {
  const { token = '' } = useParams();
  const info = useQuery({ queryKey: ['invitation', token], queryFn: () => staffService.describeInvitation(token), retry: false });
  const [done, setDone] = useState<string | null>(null);
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { fullName: '', phone: '', password: '', confirm: '' } });
  useEffect(() => { if (info.data && !form.getValues('fullName')) form.setValue('fullName', info.data.fullName); }, [info.data, form]);
  const accept = useActionMutation({
    mutationFn: (v: Values) => staffService.acceptInvitation(token, { fullName: v.fullName, phone: v.phone || undefined, password: v.password }),
    success: 'Your account is ready',
    onSuccess: (r) => setDone(r.email),
    onError: (err) => applyServerErrors(form, err),
  });

  return (
    <>
      <PageIntro eyebrow="Invitation" title={info.data ? `Join ${info.data.organization.name} on Mirembe` : 'Join your organisation on Mirembe'} />
      <section className="mx-auto max-w-xl px-5 py-12 sm:px-8">
        <div className="rounded-xl border border-mist-300 bg-white p-6 shadow-card">
          {info.isLoading ? <div className="h-48 animate-pulse" /> : info.isError || !info.data ? (
            <EmptyState icon={Link2Off} title="This invitation cannot be used" description="It may have expired, been withdrawn or already been used. Ask your organisation’s administrator for a new link." />
          ) : done ? (
            <EmptyState icon={CheckCircle2} title="Your account is ready" description={`Sign in with ${done} and the password you chose.`} action={<Button asChild><Link to="/login">Sign in</Link></Button>} />
          ) : (
            <Form {...form}>
              <form onSubmit={form.handleSubmit((v) => accept.mutate(v))} noValidate className="space-y-5">
                <p className="text-sm text-ink-muted">
                  You are invited as <span className="font-medium text-ink">{STAFF_ROLE[info.data.staffRole].label}</span> with the email <span className="font-medium text-ink">{info.data.email}</span>.
                  This link expires {formatDateTime(info.data.expiresAt)}.
                </p>
                <TextField control={form.control} name="fullName" label="Full name" autoComplete="name" />
                <TextField control={form.control} name="phone" label="Phone" optional inputMode="tel" autoComplete="tel" />
                <TextField control={form.control} name="password" label="Password" type="password" autoComplete="new-password" description="8+ characters, with a letter and a number." />
                <TextField control={form.control} name="confirm" label="Confirm password" type="password" autoComplete="new-password" />
                <Button type="submit" className="w-full" disabled={accept.isPending}>{accept.isPending && <Loader2 className="animate-spin" />} Create my account</Button>
              </form>
            </Form>
          )}
        </div>
      </section>
    </>
  );
}
