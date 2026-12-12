// /organisations/:id/membership — apply to join a verified CBO. The application goes to the CBO's
// membership officers; it does not create a Mirembe account.
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { EmptyState } from '@/components/common/EmptyState';
import { DistrictField, TextareaField, TextField, applyServerErrors } from '@/components/forms/fields';
import { useActionMutation } from '@/hooks/useActionMutation';
import i18n from '@/i18n';
import { api, data } from '@/services/api';
import { directoryKeys, directoryService } from '@/services/directoryService';
import type { ApiData } from '@/types/api';
import { PageIntro } from './InfoPages';

const schema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(120),
  phone: z.string().trim().min(7, 'Enter a phone number').max(30),
  email: z.union([z.literal(''), z.email('Enter a valid email address')]),
  district: z.string().min(2, 'Choose your district'),
  subcounty: z.string().trim().max(80),
  reason: z.string().trim().min(10, 'Explain why in at least 10 characters').max(2000),
  experience: z.string().trim().max(2000),
  consent: z.boolean().refine((v) => v, 'Your consent is needed to send the application'),
  website: z.string().max(0),
});
type Values = z.infer<typeof schema>;

export function MembershipApplicationPage() {
  const { id = '' } = useParams();
  const org = useQuery({ queryKey: directoryKeys.detail(id), queryFn: () => directoryService.get(id) });
  const [sent, setSent] = useState(false);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { fullName: '', phone: '', email: '', district: '', subcounty: '', reason: '', experience: '', consent: false, website: '' },
  });
  const apply = useActionMutation({
    mutationFn: async (v: Values) => data(await api.post<ApiData<{ id: string }>>(`/public/organizations/${id}/membership-applications`, {
      ...v, email: v.email || undefined, subcounty: v.subcounty || undefined, experience: v.experience || undefined, website: v.website || undefined,
      language: (i18n.language ?? 'en').split('-')[0],
    })),
    success: 'Application sent',
    onSuccess: () => setSent(true),
    onError: (err) => applyServerErrors(form, err),
  });
  const isCbo = org.data?.type === 'CBO';
  return (
    <>
      <PageIntro eyebrow="Membership" title={org.data ? `Apply to join ${org.data.name}` : 'Apply for membership'}>
        <p>Your application goes to the organisation. It decides on membership; Mirembe does not.</p>
      </PageIntro>
      <section className="mx-auto max-w-2xl px-5 py-12 sm:px-8">
        <div className="surface p-6">
          {org.isLoading ? <div className="h-64 animate-pulse" /> : !org.data || !isCbo ? (
            <EmptyState title="Membership applications are not available" description="Only verified community-based organisations accept applications here." action={<Button asChild variant="outline"><Link to="/find-support"><ArrowLeft /> Find support</Link></Button>} />
          ) : sent ? (
            <EmptyState icon={CheckCircle2} title="Application sent" description={`${org.data.name} will contact you on the phone number you gave.`} action={<Button asChild variant="outline"><Link to={`/organisations/${id}`}>Back to the organisation</Link></Button>} />
          ) : (
            <Form {...form}>
              <form onSubmit={form.handleSubmit((v) => apply.mutate(v))} noValidate className="space-y-5">
                <div className="grid gap-5 sm:grid-cols-2">
                  <TextField control={form.control} name="fullName" label="Full name" autoComplete="name" />
                  <TextField control={form.control} name="phone" label="Phone" inputMode="tel" autoComplete="tel" />
                  <TextField control={form.control} name="email" label="Email" type="email" optional autoComplete="email" />
                  <DistrictField control={form.control} name="district" label="District" />
                  <TextField control={form.control} name="subcounty" label="Subcounty" optional />
                </div>
                <TextareaField control={form.control} name="reason" label="Why do you want to join?" rows={4} maxLength={2000} />
                <TextareaField control={form.control} name="experience" label="Relevant experience" optional rows={3} maxLength={2000} />
                {/* Left empty by people; filled by bots. */}
                <input type="text" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" {...form.register('website')} />
                <FormField control={form.control} name="consent" render={({ field }) => (
                  <FormItem><div className="flex items-start gap-2"><FormControl><Checkbox checked={field.value} onCheckedChange={(x) => field.onChange(x === true)} className="mt-0.5" /></FormControl><FormLabel className="font-normal">I agree to {org.data!.name} storing these details on Mirembe to process my application.</FormLabel></div><FormMessage /></FormItem>
                )} />
                <Button type="submit" className="w-full" disabled={apply.isPending}>{apply.isPending && <Loader2 className="animate-spin" />} Send application</Button>
              </form>
            </Form>
          )}
        </div>
      </section>
    </>
  );
}
