import { useEffect, useState } from 'react';
import { ArrowRight, Clock, History } from 'lucide-react';
import { getHistory } from '../services/parkingService';
import type { HistoryEntry } from '../types/parking';
import StatusBadge from '../components/ui/StatusBadge';
import LoadingSpinner from '../components/ui/LoadingSpinner';
import { formatDate, formatTimestamp } from '../utils/helpers';

export default function RiwayatPage() {
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getHistory()
      .then(setHistory)
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Gagal memuat riwayat.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;

  // Group by date
  const grouped: Record<string, HistoryEntry[]> = {};
  history.forEach((entry) => {
    const date = formatDate(entry.dicatat_pada);
    if (!grouped[date]) grouped[date] = [];
    grouped[date].push(entry);
  });

  return (
    <div className="space-y-5 max-w-2xl">
      <div className="flex items-center gap-2 mb-2">
        <History size={16} className="text-zinc-500" />
        <p className="text-sm text-zinc-600">{history.length} entri riwayat</p>
      </div>

      {Object.entries(grouped).map(([date, entries]) => (
        <div key={date}>
          <div className="flex items-center gap-3 mb-3">
            <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">{date}</span>
            <div className="flex-1 h-px bg-zinc-200" />
          </div>

          <div className="space-y-2">
            {entries.map((entry) => (
              <div
                key={entry.id_riwayat}
                className="bg-white border border-zinc-200 rounded-xl px-4 py-3 flex items-center gap-4 hover:border-zinc-300 transition-colors shadow-sm"
              >
                {/* Time */}
                <div className="flex items-center gap-1.5 shrink-0 w-20">
                  <Clock size={12} className="text-zinc-400" />
                  <span className="text-[11px] font-mono text-zinc-500">
                    {formatTimestamp(entry.dicatat_pada)}
                  </span>
                </div>

                {/* Slot ID */}
                <span className="font-mono font-bold text-sm text-zinc-900 w-10 shrink-0">{entry.nomor_slot}</span>

                {/* Status transition */}
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <StatusBadge status={entry.status_lama ?? 'unknown'} size="sm" />
                  <ArrowRight size={12} className="text-zinc-400 shrink-0" />
                  <StatusBadge status={entry.status_baru} size="sm" />
                </div>

                {/* Zone */}
                <span className="hidden sm:block text-[11px] text-zinc-500 shrink-0">{entry.nama_area}</span>
              </div>
            ))}
          </div>
        </div>
      ))}

      {history.length === 0 && (
        <div className="text-center py-16 text-zinc-500">
          <History size={32} className="mx-auto mb-3 opacity-30" />
          <p role={error ? 'alert' : undefined} className={`text-sm ${error ? 'text-red-600' : ''}`}>
            {error ?? 'Belum ada riwayat perubahan status.'}
          </p>
        </div>
      )}
    </div>
  );
}
