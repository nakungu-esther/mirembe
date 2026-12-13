import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { ArrowRight, Mail, Menu, Phone, X } from 'lucide-react';
import { Logo } from '@/components/common/Logo';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { ROLE_HOME } from '@/constants/navigation';
import { SITE } from '@/constants/site';
import { LanguageSwitcher } from '@/components/i18n/LanguageSwitcher';
import { OfflineBar } from '@/components/offline/OfflineBar';
import { useLanguage } from '@/i18n/LanguageProvider';
import { translateText } from '@/i18n/translate';
import { cn } from '@/lib/utils';

const NAV = [
  { to: '/find-support', label: 'Find support' },
  { to: '/report', label: 'Report a need' },
  { to: '/track', label: 'Track a report' },
  { to: '/find-support?type=CBO', label: 'Join a CBO' },
  { to: '/register', label: 'Register' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
];

export function PublicLayout() {
  const [open, setOpen] = useState(false);
  const { pathname, hash, search } = useLocation();
  const type = new URLSearchParams(search).get('type');
  const navActive = (to: string) => {
    const [path, query] = to.split('?');
    if (pathname !== path) return false;
    const wanted = query ? new URLSearchParams(query).get('type') : null;
    return (wanted ?? null) === (path === '/find-support' ? type : null);
  };
  useLanguage();
  const { user } = useAuth();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    setOpen(false);
    if (!hash) {
      window.scrollTo({ top: 0 });
      return;
    }
    // Pages load lazily: wait a few frames for the target section to exist.
    let tries = 0;
    let frame = 0;
    const seek = () => {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else if (tries++ < 30) frame = requestAnimationFrame(seek);
    };
    seek();
    return () => cancelAnimationFrame(frame);
  }, [pathname, hash]);

  return (
    <div className="flex min-h-screen flex-col bg-mist-100">
      <a href="#main" className="sr-only z-50 rounded-lg bg-brand-600 px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <header className={cn('public-header sticky top-0 z-40 border-b border-mist-200/90 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur-md', scrolled && 'shadow-[0_8px_30px_-18px_rgb(61_23_109/0.35)]')}>
        <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
          <div className="flex min-h-14 items-center justify-between gap-2 py-2">
            <Logo className="min-w-0 shrink" />
            <div className="flex min-w-0 items-center justify-end gap-2">
              <LanguageSwitcher className="w-[7.25rem] shrink sm:w-36" />
              {user ? (
                <Button asChild variant="outline" size="sm" className="hidden h-auto max-w-48 whitespace-normal px-2.5 py-1.5 text-center leading-snug lg:inline-flex"><Link to={ROLE_HOME[user.role]}>Go to workspace</Link></Button>
              ) : (
                <Button asChild variant="ghost" size="sm" className="hidden h-auto max-w-40 whitespace-normal px-2.5 py-1.5 text-center leading-snug lg:inline-flex"><Link to="/login">Sign in</Link></Button>
              )}
              <Button asChild size="sm" className="hidden h-auto max-w-48 whitespace-normal px-2.5 py-1.5 text-center leading-snug lg:inline-flex"><Link to="/report">Report a need <ArrowRight /></Link></Button>
              <Button variant="ghost" size="icon-lg" className="lg:hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Menu">
                {open ? <X className="size-5" /> : <Menu className="size-5" />}
              </Button>
            </div>
          </div>
          <nav className="hidden flex-wrap items-center gap-x-1 gap-y-1 border-t border-mist-200/80 py-1.5 lg:flex" aria-label="Main">
            {NAV.map((l) => (
              <Link key={l.to} to={l.to} aria-current={navActive(l.to) ? 'page' : undefined} className={cn('rounded-lg px-2.5 py-1.5 text-[13px] leading-snug font-medium transition-colors', navActive(l.to) ? 'bg-brand-50 text-brand-800' : 'text-ink-muted hover:bg-brand-50 hover:text-brand-800')}>
                {translateText(l.label)}
              </Link>
            ))}
          </nav>
        </div>
        {open && (
          <nav className="border-t border-mist-300 bg-white px-5 pt-3 pb-5 lg:hidden" aria-label="Mobile">
            <ul className="space-y-0.5">
              {NAV.map((l) => (
                <li key={l.to}><Link to={l.to} className="block min-h-11 rounded-lg px-3 py-3 text-base leading-snug font-medium text-ink hover:bg-brand-50">{translateText(l.label)}</Link></li>
              ))}
            </ul>
            <div className="mt-4">
              <LanguageSwitcher className="w-full" />
            </div>
            <div className="mt-4 grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
              <Button asChild variant="outline" className="h-auto min-h-11 w-full whitespace-normal px-2 py-2 text-center leading-snug">{user ? <Link to={ROLE_HOME[user.role]}>Workspace</Link> : <Link to="/login">Sign in</Link>}</Button>
              <Button asChild className="h-auto min-h-11 w-full whitespace-normal px-2 py-2 text-center leading-snug"><Link to="/report">Report a need</Link></Button>
            </div>
          </nav>
        )}
      </header>
      <OfflineBar />

      <main id="main" className="flex-1"><Outlet /></main>

      <footer className="bg-ink text-white/85">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 pb-[max(3rem,env(safe-area-inset-bottom))] sm:grid-cols-2 sm:px-8 lg:grid-cols-4">
          <div>
            <Logo inverted withTagline />
            <p className="mt-5 max-w-xs text-sm leading-relaxed text-white/60">
              Report a community need, or find a verified NGO, community organisation or rehabilitation centre that can help.
            </p>
          </div>
          <FooterColumn title="Get help" links={[['/find-support', 'Find support'], ['/report', 'Report a community need'], ['/track', 'Track a report'], ['/report-concern', 'Report a concern'], ['/find-support?type=CBO', 'Join a CBO'], ['/categories', 'Support categories']]} />
          <FooterColumn title="Mirembe" links={[['/about', 'About'], ['/how-it-works', 'How it works'], ['/#faqs', 'FAQs'], ['/contact', 'Contact']]} />
          <div>
            <FooterColumn title="Organisations" links={[['/register', 'Register your organisation'], ['/login', 'Sign in']]} />
            {(SITE.contactEmail || SITE.contactPhone) && (
              <ul className="mt-5 space-y-2 text-sm text-white/60">
                {SITE.contactEmail && <li className="flex items-center gap-2"><Mail className="size-4" /><a href={`mailto:${SITE.contactEmail}`} className="hover:text-white">{SITE.contactEmail}</a></li>}
                {SITE.contactPhone && <li className="flex items-center gap-2"><Phone className="size-4" />{SITE.contactPhone}</li>}
              </ul>
            )}
          </div>
        </div>
        <div className="border-t border-white/10">
          <p className="mx-auto max-w-7xl px-5 py-5 text-xs text-white/45 sm:px-8">© {new Date().getFullYear()} Mirembe · From Vulnerability to Possibility</p>
        </div>
      </footer>
    </div>
  );
}

function FooterColumn({ title, links }: { title: string; links: [string, string][] }) {
  useLanguage();
  return (
    <div>
      <p className="text-sm font-semibold text-white">{translateText(title)}</p>
      <ul className="mt-4 space-y-2.5 text-sm text-white/60">
        {links.map(([to, label]) => <li key={to}><Link to={to} className="transition-colors hover:text-white">{translateText(label)}</Link></li>)}
      </ul>
    </div>
  );
}
