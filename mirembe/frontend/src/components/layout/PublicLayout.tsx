import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ArrowRight, Mail, Menu, Phone, X } from 'lucide-react';
import { Logo } from '@/components/common/Logo';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { ROLE_HOME } from '@/constants/navigation';
import { SITE } from '@/constants/site';
import { cn } from '@/lib/utils';

const NAV = [
  { to: '/find-support', label: 'Find support' },
  { to: '/about', label: 'About' },
  { to: '/how-it-works', label: 'How it works' },
  { to: '/track', label: 'Track a report' },
  { to: '/contact', label: 'Contact' },
];

export function PublicLayout() {
  const [open, setOpen] = useState(false);
  const { pathname, hash } = useLocation();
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
      <header className={cn('sticky top-0 z-40 border-b backdrop-blur-md transition-[background-color,border-color,box-shadow] duration-300', scrolled ? 'border-mist-300/70 bg-white/85 shadow-[0_8px_30px_-18px_rgb(61_23_109/0.35)]' : 'border-transparent bg-mist-100/40')}>
        <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
          <Logo withTagline />
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
            {NAV.map((l) => (
              <NavLink key={l.to} to={l.to} className={({ isActive }) => cn('rounded-lg px-3 py-2 text-sm font-medium transition-colors', isActive ? 'text-brand-700' : 'text-ink-muted hover:text-brand-800')}>
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="hidden items-center gap-2 lg:flex">
            {user ? (
              <Button asChild variant="outline" size="sm"><Link to={ROLE_HOME[user.role]}>Go to workspace</Link></Button>
            ) : (
              <Button asChild variant="ghost" size="sm"><Link to="/login">Sign in</Link></Button>
            )}
            <Button asChild size="sm"><Link to="/report">Report a need <ArrowRight /></Link></Button>
          </div>
          <Button variant="ghost" size="icon-sm" className="lg:hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Menu">
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </Button>
        </div>
        {open && (
          <nav className="border-t border-mist-300 bg-mist-100 px-5 pt-3 pb-5 lg:hidden" aria-label="Mobile">
            <ul className="space-y-0.5">
              {NAV.map((l) => (
                <li key={l.to}><Link to={l.to} className="block rounded-lg px-3 py-2.5 text-[15px] font-medium text-ink hover:bg-brand-50">{l.label}</Link></li>
              ))}
            </ul>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Button asChild variant="outline">{user ? <Link to={ROLE_HOME[user.role]}>Workspace</Link> : <Link to="/login">Sign in</Link>}</Button>
              <Button asChild><Link to="/report">Report a need</Link></Button>
            </div>
          </nav>
        )}
      </header>

      <main id="main" className="flex-1"><Outlet /></main>

      <footer className="bg-ink text-white/85">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Logo inverted withTagline />
            <p className="mt-5 max-w-xs text-sm leading-relaxed text-white/60">
              Report a community need, or find a verified NGO, community organisation or rehabilitation centre that can help.
            </p>
          </div>
          <FooterColumn title="Get help" links={[['/find-support', 'Find support'], ['/report', 'Report a community need'], ['/track', 'Track a report'], ['/categories', 'Support categories']]} />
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
  return (
    <div>
      <p className="text-sm font-semibold text-white">{title}</p>
      <ul className="mt-4 space-y-2.5 text-sm text-white/60">
        {links.map(([to, label]) => <li key={to}><Link to={to} className="transition-colors hover:text-white">{label}</Link></li>)}
      </ul>
    </div>
  );
}
