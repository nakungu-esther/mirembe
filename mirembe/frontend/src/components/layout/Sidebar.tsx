import { NavLink, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { Logo } from '@/components/common/Logo';
import { NAVIGATION, PENDING_NAVIGATION, ROLE_HOME, ROLE_SHORT, type NavItem } from '@/constants/navigation';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ORG_STATUS } from '@/constants/status';
import type { CurrentUser, OrgRole, Role } from '@/types/api';

/**
 * One brand, four workspaces, so people always know where they are:
 *  Admin           black: the platform control room
 *  CBO             deep purple: the coordination hub
 *  NGO             white: a calm service workspace
 *  Rehabilitation  soft lavender: a care setting
 */
export const SIDEBAR_THEME: Record<Role, {
  shell: string; inverted: boolean; section: string; item: string; active: string; marker: string; chip: string; org: string;
}> = {
  ADMIN: {
    shell: 'bg-ink text-white',
    inverted: true,
    section: 'text-white/40',
    item: 'text-white/70 hover:bg-white/[0.07] hover:text-white',
    active: 'bg-white/[0.1] text-white',
    marker: 'bg-brand-300',
    chip: 'bg-brand-300/15 text-brand-200 ring-brand-300/25',
    org: 'text-white/55',
  },
  CBO: {
    shell: 'bg-brand-800 text-white',
    inverted: true,
    section: 'text-white/45',
    item: 'text-white/75 hover:bg-white/10 hover:text-white',
    active: 'bg-white text-brand-800 shadow-sm',
    marker: '',
    chip: 'bg-white/12 text-white ring-white/20',
    org: 'text-white/60',
  },
  NGO: {
    shell: 'bg-white text-ink border-r border-mist-300',
    inverted: false,
    section: 'text-ink-subtle',
    item: 'text-ink-muted hover:bg-brand-50 hover:text-brand-800',
    active: 'bg-brand-600 text-white shadow-sm',
    marker: '',
    chip: 'bg-brand-50 text-brand-700 ring-brand-100',
    org: 'text-ink-muted',
  },
  REHABILITATION_CENTRE: {
    shell: 'bg-brand-100 text-ink border-r border-brand-200/70',
    inverted: false,
    section: 'text-brand-800/60',
    item: 'text-ink-muted hover:bg-white/70 hover:text-brand-800',
    active: 'bg-white text-brand-800 shadow-sm ring-1 ring-brand-200',
    marker: 'bg-brand-600',
    chip: 'bg-white text-brand-800 ring-brand-200',
    org: 'text-ink-muted',
  },
};

export function Sidebar({ user, onNavigate }: { user: CurrentUser; onNavigate?: () => void }) {
  const theme = SIDEBAR_THEME[user.role];
  const org = user.organization;
  const pending = user.role !== 'ADMIN' && !!org && org.verificationStatus !== 'VERIFIED';
  const sections = pending ? PENDING_NAVIGATION[user.role as OrgRole] : NAVIGATION[user.role];
  const { pathname } = useLocation();
  // Items needing a permission are hidden from colleagues without it (the page and API refuse them too).
  const allowed = (item: NavItem) => !item.permission || (user.permissions ?? []).includes(item.permission);
  // A parent stays highlighted on its detail pages, but not while one of its listed children is open.
  const under = (to: string) => pathname === to || pathname.startsWith(`${to}/`);
  const parentActive = (item: NavItem) => (item.children ? under(item.to) && !item.children.some((c) => under(c.to)) : undefined);
  return (
    <div className={cn('flex h-full flex-col', theme.shell)}>
      <div className="px-4 pt-4 pb-3">
        <Logo to={ROLE_HOME[user.role]} inverted={theme.inverted} />
        <div className="mt-4">
          <span className={cn('inline-block rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset', theme.chip)}>{ROLE_SHORT[user.role]} workspace</span>
          <p className={cn('mt-1 truncate text-[13px] font-medium', theme.org)} title={org?.name ?? 'Mirembe platform'}>
            {org?.name ?? 'Mirembe platform'}
          </p>
          {pending && org && <StatusBadge meta={ORG_STATUS[org.verificationStatus]} size="sm" className="mt-2" />}
        </div>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 pt-1 pb-5" aria-label="Workspace">
        {sections.map((section, i) => (
          <div key={section.title ?? i}>
            {section.title && <p className={cn('mb-1 px-2.5 text-[10.5px] font-semibold tracking-[0.1em] uppercase', theme.section)}>{section.title}</p>}
            <ul className="space-y-px">
              {section.items.filter(allowed).map((item) => (
                <li key={item.to}>
                  <NavItemLink item={item} theme={theme} onNavigate={onNavigate} active={parentActive(item)} />
                  {item.children && item.children.filter(allowed).length > 0 && (
                    <ul className="mt-px space-y-px pl-4">
                      {item.children.filter(allowed).map((child) => (
                        <li key={child.to}><NavItemLink item={child} theme={theme} onNavigate={onNavigate} nested /></li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}

function NavItemLink({ item, theme, onNavigate, active, nested }: {
  item: NavItem; theme: (typeof SIDEBAR_THEME)[Role]; onNavigate?: () => void; active?: boolean; nested?: boolean;
}) {
  const { to, label, icon: Icon, end } = item;
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      className={({ isActive }) => {
        const on = active ?? isActive;
        return cn('relative flex items-center gap-2.5 rounded-md px-2.5 font-medium transition-colors', nested ? 'h-7 text-[12.5px]' : 'h-8 text-[13px]', on ? theme.active : theme.item);
      }}
      aria-current={active ? 'page' : undefined}
    >
      {({ isActive }) => {
        const on = active ?? isActive;
        return (
          <>
            {on && theme.marker && <span aria-hidden className={cn('absolute top-1.5 bottom-1.5 -left-2.5 w-[3px] rounded-r', theme.marker)} />}
            <Icon className={cn('shrink-0', nested ? 'size-3.5' : 'size-4')} strokeWidth={on ? 2.25 : 1.9} />
            <span className="truncate">{label}</span>
          </>
        );
      }}
    </NavLink>
  );
}
