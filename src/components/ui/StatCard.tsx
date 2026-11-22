interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  accent?: 'blue' | 'red' | 'emerald' | 'amber';
}

const accentClasses = {
  blue:    'bg-zinc-100 border-zinc-200 text-zinc-700',
  red:     'bg-red-50 border-red-200 text-red-600',
  emerald: 'bg-emerald-50 border-emerald-200 text-emerald-600',
  amber:   'bg-amber-50 border-amber-200 text-amber-600',
};

export default function StatCard({ title, value, subtitle, icon, accent = 'blue' }: StatCardProps) {
  return (
    <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-sm hover:border-zinc-300 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">{title}</p>
          <p className="mt-1.5 text-2xl font-bold text-zinc-900 leading-none">{value}</p>
          {subtitle && <p className="mt-1 text-[11px] text-zinc-500">{subtitle}</p>}
        </div>
        <div className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${accentClasses[accent]}`}>
          {icon}
        </div>
      </div>
    </div>
  );
}
