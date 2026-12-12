import { NavLink } from 'react-router-dom';
import { useLanguage } from '@/i18n/LanguageProvider';
import { translateText } from '@/i18n/translate';
import { cn } from '@/lib/utils';
import { Logo } from '@/components/common/Logo';
import { NAVIGATION, PENDING_NAVIGATION, ROLE_HOME, ROLE_SHORT } from '@/constants/navigation';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ORG_STATUS } from '@/constants/status';
import type { CurrentUser, OrgRole } from '@/types/api';

export function Sidebar({ user, onNavigate }: { user: CurrentUser; onNavigate?: () => void }) {
  const org = user.organization;
  const pending = user.role !== 'ADMIN' && !!org && org.verificationStatus !== 'VERIFIED';
  useLanguage();
  const sections = pending ? PENDING_NAVIGATION[user.role as OrgRole] : NAVIGATION[user.role];
  return (
    <div className="flex h-full flex-col bg-brand-800 text-white">
      <div className="px-4 pt-4 pb-3">
        <Logo to={ROLE_HOME[user.role]} inverted />
        <div className="mt-4">
          <span className="inline-block rounded-md bg-white/12 px-1.5 py-0.5 text-[11px] font-semibold text-white ring-1 ring-white/20 ring-inset">{ROLE_SHORT[user.role]} workspace</span>
          <p className="mt-1 truncate text-[13px] font-medium text-white/75" title={org?.name ?? 'Mirembe platform'}>
            {org?.name ?? 'Mirembe platform'}
          </p>
          {pending && org && <StatusBadge meta={ORG_STATUS[org.verificationStatus]} size="sm" className="mt-2" />}
        </div>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 pt-1 pb-5" aria-label="Workspace">
        {sections.map((section, i) => (
          <div key={section.title ?? i}>
            {section.title && <p className="mb-1 px-2.5 text-[10.5px] font-semibold tracking-[0.1em] text-white/65 uppercase">{translateText(section.title)}</p>}
            <ul className="space-y-px">
              {section.items.map(({ to, label, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn('relative flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors', isActive ? 'bg-white text-brand-800 shadow-sm' : 'text-white/85 hover:bg-white/10 hover:text-white')
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon className="size-4 shrink-0" strokeWidth={isActive ? 2.25 : 1.9} />
                        <span className="truncate">{translateText(label)}</span>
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
