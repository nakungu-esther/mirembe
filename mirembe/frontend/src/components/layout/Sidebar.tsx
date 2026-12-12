import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { Logo } from '@/components/common/Logo';
import { NAVIGATION, PENDING_NAVIGATION, ROLE_HOME, ROLE_SHORT } from '@/constants/navigation';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ORG_STATUS } from '@/constants/status';
import type { CurrentUser, OrgRole, Role } from '@/types/api';

/**
 * One brand, four operating environments:
 *  Admin           deep pine "command centre"
 *  CBO             forest green, the coordination hub
 *  NGO             light cream, a calm service workspace
 *  Rehabilitation  warm ember sand, a care setting
 */
export const SIDEBAR_THEME: Record<Role, {
  shell: string; inverted: boolean; section: string; item: string; active: string; activeBar: string; badge: string; meta: string;
}> = {
  ADMIN: {
    shell: 'bg-forest-900 text-cream-100 border-r border-white/5',
    inverted: true,
    section: 'text-cream-100/40',
    item: 'text-cream-100/70 hover:bg-white/[0.06] hover:text-white',
    active: 'bg-white/[0.09] text-white',
    activeBar: 'bg-ember-400',
    badge: 'bg-ember-400/15 text-ember-300 ring-ember-400/25',
    meta: 'text-cream-100/50',
  },
  CBO: {
    shell: 'bg-forest-600 text-white border-r border-forest-700',
    inverted: true,
    section: 'text-white/45',
    item: 'text-white/75 hover:bg-white/10 hover:text-white',
    active: 'bg-white text-forest-800 shadow-sm',
    activeBar: 'bg-ember-400',
    badge: 'bg-white/12 text-white ring-white/20',
    meta: 'text-white/55',
  },
  NGO: {
    shell: 'bg-cream-50 text-ink border-r border-cream-300',
    inverted: false,
    section: 'text-ink-subtle',
    item: 'text-ink-muted hover:bg-forest-50 hover:text-forest-800',
    active: 'bg-forest-600 text-white shadow-sm',
    activeBar: 'bg-ember-400',
    badge: 'bg-forest-50 text-forest-700 ring-forest-100',
    meta: 'text-ink-subtle',
  },
  REHABILITATION_CENTRE: {
    shell: 'bg-ember-50 text-ink border-r border-ember-100',
    inverted: false,
    section: 'text-ember-700/70',
    item: 'text-ink-muted hover:bg-ember-100/70 hover:text-ember-800',
    active: 'bg-forest-800 text-white shadow-sm',
    activeBar: 'bg-ember-400',
    badge: 'bg-ember-100 text-ember-800 ring-ember-200',
    meta: 'text-ink-subtle',
  },
};

export function Sidebar({ user, onNavigate }: { user: CurrentUser; onNavigate?: () => void }) {
  const theme = SIDEBAR_THEME[user.role];
  const org = user.organization;
  const pending = user.role !== 'ADMIN' && !!org && org.verificationStatus !== 'VERIFIED';
  const sections = pending ? PENDING_NAVIGATION[user.role as OrgRole] : NAVIGATION[user.role];
  return (
    <div className={cn('flex h-full flex-col', theme.shell)}>
      <div className="px-5 pt-5 pb-4">
        <Logo to={ROLE_HOME[user.role]} inverted={theme.inverted} />
        <div className="mt-5 flex items-center gap-2">
          <span className={cn('rounded-md px-2 py-0.5 text-[11px] font-semibold tracking-wide ring-1 ring-inset', theme.badge)}>{ROLE_SHORT[user.role]} workspace</span>
        </div>
        <p className={cn('mt-1.5 truncate text-[13px] font-medium', theme.meta)} title={user.organization?.name ?? 'Mirembe platform'}>
          {user.organization?.name ?? 'Mirembe platform'}
        </p>
        {pending && org && <StatusBadge meta={ORG_STATUS[org.verificationStatus]} size="sm" className="mt-2" />}
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-6" aria-label="Workspace">
        {sections.map((section, i) => (
          <div key={section.title ?? i}>
            {section.title && <p className={cn('mb-1.5 px-3 text-[10.5px] font-semibold tracking-[0.12em] uppercase', theme.section)}>{section.title}</p>}
            <ul className="space-y-0.5">
              {section.items.map(({ to, label, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn('group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors', isActive ? theme.active : theme.item)
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && user.role === 'ADMIN' && <span aria-hidden className={cn('absolute top-2 bottom-2 left-0 w-[3px] rounded-r', theme.activeBar)} />}
                        <Icon className="size-[17px] shrink-0" strokeWidth={isActive ? 2.25 : 1.9} />
                        <span className="truncate">{label}</span>
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}
