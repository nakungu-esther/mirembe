import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, ArrowRight, Eye, EyeOff, FileText, Loader2, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { AuthShell } from '@/components/auth/AuthShell';
import { TextField, applyServerErrors } from '@/components/forms/fields';
import { useAuth } from '@/hooks/useAuth';
import { ROLE_BASE, ROLE_HOME } from '@/constants/navigation';
import { ApiError, errorMessage } from '@/services/api';

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Enter your email address').pipe(z.email('Enter a valid email address')),
  password: z.string().min(1, 'Enter your password'),
});
type LoginValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<LoginValues>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });

  const onSubmit = form.handleSubmit(async (v) => {
    setError(null);
    try {
      const user = await login(v.email, v.password);
      // Return to the page that asked for sign-in, but only inside this user's own area.
      navigate(from && from.startsWith(`${ROLE_BASE[user.role]}/`) ? from : ROLE_HOME[user.role], { replace: true });
    } catch (err) {
      if (applyServerErrors(form, err)) return;
      setError(
        err instanceof ApiError && err.status === 401 ? 'That email and password do not match an active account.'
          : err instanceof ApiError && err.status === 429 ? 'Too many sign-in attempts. Please wait a few minutes and try again.'
          : errorMessage(err),
      );
      form.setValue('password', '');
      form.setFocus('password');
    }
  });

  return (
    <AuthShell
      title="Sign in to Mirembe"
      subtitle="For Mirembe administrators and registered NGOs, CBOs and rehabilitation centres."
      aside={
        <div>
          <p className="text-2xl leading-snug font-semibold text-white">“One request. Many NGOs. No request left behind.”</p>
          <p className="mt-4 text-cream-100/70">Coordinate verified community needs, keep your services up to date, and be found by the people who need you.</p>
        </div>
      }
    >
      <Form {...form}>
        <form onSubmit={onSubmit} noValidate className="space-y-5" aria-label="Sign in">
          {error && (
            <p role="alert" className="flex items-start gap-2.5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-100">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />{error}
            </p>
          )}
          <TextField control={form.control} name="email" label="Email" type="email" autoComplete="email" autoFocus />
          <FormField control={form.control} name="password" render={({ field }) => (
            <FormItem>
              <FormLabel>Password</FormLabel>
              <div className="relative">
                <FormControl><Input type={show ? 'text' : 'password'} autoComplete="current-password" className="pr-11" {...field} /></FormControl>
                <button type="button" onClick={() => setShow((s) => !s)} className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-ink-subtle hover:text-forest-700" aria-label={show ? 'Hide password' : 'Show password'}>
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              <FormMessage />
            </FormItem>
          )} />
          <Button type="submit" size="lg" className="w-full" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? <><Loader2 className="animate-spin" /> Signing in…</> : 'Sign in'}
          </Button>
        </form>
      </Form>
      <div className="mt-8 rounded-2xl border border-cream-300 bg-white p-5 text-sm">
        <p className="font-semibold text-forest-900">New organisation?</p>
        <p className="mt-1 text-ink-muted">NGOs, CBOs and rehabilitation centres register here, list their services, and are verified by an administrator before going live.</p>
        <Link to="/register" className="mt-3 inline-flex items-center gap-1 font-semibold text-forest-700 hover:underline">Register your organisation <ArrowRight className="size-3.5" /></Link>
      </div>
      <div className="mt-6 border-t border-cream-300 pt-6">
        <p className="text-center text-xs font-semibold tracking-wide text-ink-subtle uppercase">Looking for help? No account needed</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button asChild variant="outline"><Link to="/find-support"><Search /> Find support</Link></Button>
          <Button asChild variant="outline"><Link to="/report"><FileText /> Report a need</Link></Button>
        </div>
      </div>
    </AuthShell>
  );
}
