import { Building2, HandHeart, Home, ShieldCheck, Users } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Brand illustrations. They are deliberately abstract (shapes and skeleton lines, no names or
 * numbers) so nothing on the public site can be mistaken for a real record.
 */

/** Hero: one community need travelling through a CBO to several NGOs at once. */
export function CoordinationIllustration({ className }: { className?: string }) {
  const ngos = [
    { tone: 'bg-forest-500', label: 'Accepted', pill: 'bg-forest-50 text-forest-700 ring-forest-100' },
    { tone: 'bg-ember-400', label: 'Pending', pill: 'bg-ember-50 text-ember-800 ring-ember-100' },
    { tone: 'bg-[#3B7EA8]', label: 'Asked for details', pill: 'bg-[#EAF2F7] text-[#1F4E6E] ring-[#D3E4EF]' },
    { tone: 'bg-forest-500', label: 'Accepted', pill: 'bg-forest-50 text-forest-700 ring-forest-100' },
  ];
  return (
    <div className={cn('relative', className)} aria-hidden>
      {/* soft landscape behind the composition */}
      <svg viewBox="0 0 520 440" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id="sun" cx="78%" cy="18%" r="40%"><stop offset="0" stopColor="#F6D3AA" stopOpacity="0.9" /><stop offset="1" stopColor="#F6D3AA" stopOpacity="0" /></radialGradient>
        </defs>
        <rect width="520" height="440" rx="36" fill="#EEF6F2" />
        <rect width="520" height="440" rx="36" fill="url(#sun)" />
        <path d="M0 330 C 120 270 220 300 300 285 S 450 250 520 270 V440 H0Z" fill="#D7EAE0" />
        <path d="M0 370 C 140 330 260 360 360 340 S 480 320 520 330 V440 H0Z" fill="#AFD4C2" opacity="0.7" />
        <path d="M0 405 C 160 380 300 400 520 385 V440 H0Z" fill="#7FB89E" opacity="0.45" />
      </svg>

      <div className="relative grid h-full grid-cols-[auto_1fr] items-center gap-5 p-6 sm:p-9">
        {/* the community and its CBO */}
        <div className="flex flex-col items-center gap-3">
          <Node icon={Home} className="bg-white text-ember-500" />
          <span className="h-8 w-px border-l-2 border-dashed border-forest-300" />
          <Node icon={Users} className="bg-forest-600 text-white" big />
          <span className="rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-forest-700 shadow-card ring-1 ring-cream-300">CBO verifies</span>
        </div>

        {/* one request fanning out to many NGOs */}
        <div className="relative">
          <svg viewBox="0 0 60 260" className="absolute top-0 -left-4 h-full w-8" preserveAspectRatio="none">
            {[20, 95, 165, 240].map((y) => <path key={y} d={`M0 130 C 30 130 30 ${y} 60 ${y}`} fill="none" stroke="#4C9878" strokeWidth="2" strokeDasharray="4 4" />)}
          </svg>
          <div className="space-y-3 pl-6">
            {ngos.map((n, i) => (
              <div key={i} className="flex items-center gap-3 rounded-2xl bg-white/95 p-3 shadow-raised ring-1 ring-cream-300 backdrop-blur" style={{ animationDelay: `${i * 90}ms` }}>
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-forest-50 text-forest-600"><HandHeart className="size-[18px]" /></span>
                <span className="flex-1 space-y-1.5">
                  <span className="block h-2 w-24 rounded-full bg-cream-300" />
                  <span className="block h-2 w-14 rounded-full bg-cream-200" />
                </span>
                <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap ring-1 ring-inset', n.pill)}>
                  <span className={cn('size-1.5 rounded-full', n.tone)} />{n.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Node({ icon: Icon, className, big }: { icon: typeof Home; className?: string; big?: boolean }) {
  return (
    <span className={cn('grid place-items-center rounded-2xl shadow-raised ring-1 ring-black/5', big ? 'size-16' : 'size-12', className)}>
      <Icon className={big ? 'size-7' : 'size-5'} />
    </span>
  );
}

/** Small decorative cluster used on the login and registration panels. */
export function NetworkMotif({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 320 220" className={className} aria-hidden>
      <g stroke="#E99A45" strokeOpacity="0.55" strokeWidth="1.5" strokeDasharray="3 5" fill="none">
        <path d="M70 110 L160 50" /><path d="M70 110 L160 110" /><path d="M70 110 L160 170" />
        <path d="M160 50 L250 80" /><path d="M160 110 L250 80" /><path d="M160 170 L250 150" /><path d="M160 110 L250 150" />
      </g>
      {[[70, 110, 16], [160, 50, 11], [160, 110, 13], [160, 170, 11], [250, 80, 9], [250, 150, 9]].map(([x, y, r]) => (
        <g key={`${x}-${y}`}><circle cx={x} cy={y} r={r! + 8} fill="#ffffff" fillOpacity="0.06" /><circle cx={x} cy={y} r={r} fill="#F8F7F2" fillOpacity="0.9" /></g>
      ))}
      <circle cx="70" cy="110" r="5" fill="#E99A45" />
    </svg>
  );
}

/** Icon row for the "who takes part" sections. */
export const ROLE_ICONS = { public: Home, admin: ShieldCheck, cbo: Users, ngo: HandHeart, org: Building2 };
