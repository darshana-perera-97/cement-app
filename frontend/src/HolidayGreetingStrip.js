import { getHolidayGreeting } from './holidayGreeting';
import { useShopName } from './shopConfig';

function TreeIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 2.4 7.2 9.2h2.1L6 14.4h2.4L4.6 19h14.8l-3.8-4.6H18L14.7 9.2h2.1L12 2.4Z" fill="currentColor" />
      <path d="M10.4 19h3.2v2.4h-3.2V19Z" fill="#0369a1" />
    </svg>
  );
}

function SparkIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 2.5 13.4 8l5.6.2-4.4 3.4 1.6 5.4L12 14.2 7.8 17l1.6-5.4L5 8.2 10.6 8 12 2.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

const STRIP_THEME = {
  christmas: {
    shell: 'bg-gradient-to-r from-sky-200 via-sky-100 to-blue-200 ring-sky-300',
    glowLeft: 'bg-sky-300/70',
    glowRight: 'bg-blue-300/65',
    icon: 'bg-white/90 text-sky-800 ring-sky-200',
    eyebrow: 'text-sky-800',
    title: 'text-slate-900',
    body: 'text-slate-700',
    eyebrowLabel: 'Season’s greetings',
  },
  newyear: {
    shell: 'bg-gradient-to-r from-blue-200 via-blue-100 to-indigo-200 ring-blue-300',
    glowLeft: 'bg-blue-300/70',
    glowRight: 'bg-indigo-300/65',
    icon: 'bg-white/90 text-blue-800 ring-blue-200',
    eyebrow: 'text-blue-800',
    title: 'text-slate-900',
    body: 'text-slate-700',
    eyebrowLabel: 'New year wishes',
  },
};

export default function HolidayGreetingStrip({ className = '' }) {
  const shopName = useShopName();
  const greeting = getHolidayGreeting();
  if (!greeting) return null;

  const christmas = greeting.kind === 'christmas';
  const theme = STRIP_THEME[greeting.kind] || STRIP_THEME.christmas;

  return (
    <section
      aria-label={greeting.title}
      className={`relative overflow-hidden rounded-2xl shadow-sm ring-1 ${theme.shell} ${className}`.trim()}
    >
      <div className={`pointer-events-none absolute -left-8 -top-10 h-28 w-28 rounded-full blur-2xl ${theme.glowLeft}`} />
      <div className={`pointer-events-none absolute -right-6 bottom-0 h-24 w-24 rounded-full blur-2xl ${theme.glowRight}`} />
      <div className="relative flex items-start gap-3 px-4 py-3 sm:items-center sm:px-5 sm:py-3.5">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-sm ring-1 ${theme.icon}`}>
          {christmas ? <TreeIcon className="h-6 w-6" /> : <SparkIcon className="h-5 w-5" />}
        </span>
        <div className="min-w-0">
          <p className={`text-[11px] font-bold uppercase tracking-[0.16em] ${theme.eyebrow}`}>{theme.eyebrowLabel}</p>
          <h2 className={`text-base font-bold tracking-tight sm:text-lg ${theme.title}`}>{greeting.title}</h2>
          <p className={`mt-0.5 text-sm ${theme.body}`}>
            {greeting.message} — {shopName}
          </p>
        </div>
      </div>
    </section>
  );
}
