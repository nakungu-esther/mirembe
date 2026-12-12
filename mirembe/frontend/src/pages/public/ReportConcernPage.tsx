import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { api, data } from '@/services/api';

const CATEGORIES = [
  ['FAKE_ORGANISATION', 'Fake organisation'],
  ['IMPERSONATION', 'Impersonation'],
  ['FORGED_CERTIFICATE', 'Forged certificate'],
  ['UNAUTHORISED_FUNDRAISING', 'Unauthorised fundraising'],
  ['PAYMENT_FOR_REFERRAL', 'Asked for payment in exchange for a referral'],
  ['SERVICE_MISREPRESENTATION', 'Services were misrepresented'],
  ['BENEFICIARY_MISUSE', 'Misuse of someone’s information'],
  ['OTHER', 'Something else'],
] as const;

/** A person can report a suspicious organisation without an account. The report does not suspend anyone by itself. */
export function ReportConcernPage() {
  const [params] = useSearchParams();
  const organizationId = params.get('organisation') ?? undefined;
  const [organisationName, setOrganisationName] = useState(params.get('name') ?? '');
  const [category, setCategory] = useState<string>('PAYMENT_FOR_REFERRAL');
  const [description, setDescription] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [reporterContact, setReporterContact] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = data(await api.post<{ data: { referenceNumber: string } }>('/fraud-complaints', {
        organizationId, organisationName, category, description, confidential: true,
        reporterName: reporterName || undefined, reporterContact: reporterContact || undefined,
      }));
      setReference(result.referenceNumber);
    } catch {
      setError('The report could not be sent. Check the organisation name and describe what happened in a few sentences.');
    } finally { setPending(false); }
  }

  return (
    <main className="mx-auto max-w-2xl px-5 py-12 sm:px-8">
      <p className="text-sm font-semibold text-brand-700">Beneficiary protection</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-ink">Report a concern</h1>
      <p className="mt-3 text-ink-muted">Organisations must not ask people to pay for a Mirembe referral. Your report is confidential and is read by an administrator. Sending it does not by itself suspend the organisation.</p>
      {reference ? (
        <p className="mt-8 rounded-2xl border border-mist-300 bg-white p-5 text-ink">Your reference is <strong>{reference}</strong>. Keep it. An administrator will investigate.</p>
      ) : (
        <form onSubmit={(event) => void submit(event)} className="mt-8 space-y-4">
          <label className="block text-sm font-medium text-ink">Organisation name
            <Input className="mt-1" value={organisationName} onChange={(event) => setOrganisationName(event.target.value)} required minLength={3} />
          </label>
          <label className="block text-sm font-medium text-ink">What happened
            <select className="mt-1 h-10 w-full rounded-lg border border-mist-300 bg-white px-3 text-sm" value={category} onChange={(event) => setCategory(event.target.value)}>
              {CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium text-ink">Description
            <Textarea className="mt-1" value={description} onChange={(event) => setDescription(event.target.value)} required minLength={20} />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-ink">Your name (optional)
              <Input className="mt-1" value={reporterName} onChange={(event) => setReporterName(event.target.value)} />
            </label>
            <label className="block text-sm font-medium text-ink">Phone or email (optional)
              <Input className="mt-1" value={reporterContact} onChange={(event) => setReporterContact(event.target.value)} />
            </label>
          </div>
          {error && <p className="text-sm text-danger-700">{error}</p>}
          <Button type="submit" disabled={pending}>{pending ? 'Sending…' : 'Submit report'}</Button>
        </form>
      )}
      <p className="mt-6 text-sm text-ink-muted"><Link to="/find-support" className="font-semibold text-brand-700 hover:underline">Back to Find support</Link></p>
    </main>
  );
}
