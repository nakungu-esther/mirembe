import { useState } from 'react';
import './login.css';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, ArrowLeft, ArrowRight, Eye, EyeOff, FileText, Loader2, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Logo } from '@/components/common/Logo';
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
    <main className="login-page grid h-dvh overflow-hidden bg-[#fcfaf7] lg:grid-cols-[minmax(0,1fr)_minmax(0,0.84fr)]">
      <div className="flex min-h-0 min-w-0 flex-col overflow-y-auto px-5 sm:px-9 xl:px-12">
        <header className="flex items-center justify-between gap-4 py-3 sm:py-6">
          <Logo />
          <Link to="/" className="group inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-ink-muted hover:text-brand-800">
            <ArrowLeft aria-hidden="true" className="size-4 motion-safe:transition-transform motion-safe:group-hover:-translate-x-0.5" />
            Back to site
          </Link>
        </header>

        <div className="login-content flex flex-1 items-center-safe justify-center pb-4 sm:pb-8">
          <div className="w-full max-w-[25rem] motion-safe:animate-fade-up">
            <h1 className="text-[clamp(2rem,4vw,2.75rem)] leading-tight font-semibold tracking-[-0.05em] text-ink">Sign in to Mirembe</h1>
            <p className="login-intro mt-2 mb-5 max-w-[36ch] text-sm leading-relaxed text-ink-muted sm:text-base">
              For Mirembe administrators and registered NGOs, CBOs and rehabilitation centres.
            </p>
            <Form {...form}>
              <form onSubmit={onSubmit} noValidate className="login-form grid gap-3" aria-label="Sign in" aria-busy={form.formState.isSubmitting}>
                {error && (
                  <p role="alert" className="flex items-start gap-2.5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-100">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" />{error}
                  </p>
                )}
                <TextField control={form.control} name="email" label="Email" type="email" autoComplete="username" className="[&_input]:h-12 [&_input]:bg-white" />
                <FormField control={form.control} name="password" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Password</FormLabel>
                    <div className="relative">
                      <FormControl><Input type={show ? 'text' : 'password'} autoComplete="current-password" className="h-12 bg-white pr-12" {...field} /></FormControl>
                      <button type="button" onClick={() => setShow((s) => !s)} className="absolute top-1/2 right-1 grid size-10 -translate-y-1/2 place-items-center rounded-md text-ink-subtle hover:text-brand-700" aria-label={show ? 'Hide password' : 'Show password'}>
                        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                    <FormMessage />
                  </FormItem>
                )} />
                <Button type="submit" size="lg" className="group h-12 w-full" disabled={form.formState.isSubmitting}>
                  {form.formState.isSubmitting ? (
                    <><Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> Signing in…</>
                  ) : (
                    <>Sign in <ArrowRight aria-hidden="true" className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" /></>
                  )}
                </Button>
              </form>
            </Form>
            <p className="login-registration mt-4 flex flex-wrap items-baseline gap-x-2 text-sm text-ink-muted">
              New organisation?
              <Link to="/register" className="font-semibold text-brand-700 underline-offset-4 hover:underline">Register your organisation</Link>
            </p>

            <nav aria-label="Public support" className="login-support mt-4 border-t border-mist-300 pt-3">
              <p className="text-sm text-ink-muted">You can get support without an account.</p>
              <div className="flex flex-wrap gap-x-5">
                <Link to="/find-support" className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold text-brand-700 underline-offset-4 hover:underline"><Search aria-hidden="true" className="size-4" /> Find support</Link>
                <Link to="/report" className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold text-brand-700 underline-offset-4 hover:underline"><FileText aria-hidden="true" className="size-4" /> Report a need</Link>
              </div>
            </nav>
          </div>
        </div>
      </div>

      <div aria-hidden="true" className="login-art relative isolate hidden overflow-hidden lg:flex lg:items-end">
        <img src="/images/login-heart-and-palms.jpg" alt="" className="login-art-image absolute inset-0 size-full object-cover" />
        <div className="login-art-light absolute inset-0" />
        <p className="login-art-caption relative max-w-[18ch] font-serif text-[clamp(1.875rem,3.2vw,3.625rem)] leading-[1.06] tracking-[-0.035em] text-white">
          From vulnerability <span className="block italic text-[#ffdab5]">to possibility.</span>
        </p>
      </div>
    </main>
  );
}
