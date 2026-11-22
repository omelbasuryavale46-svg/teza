// ============================================================
// useParkingData — Custom Hook
// Polling berkala ke Flask API untuk status slot & statistik.
// Interval polling diambil dari settings (default: 3 detik).
// ============================================================

import { useState, useEffect, useCallback, useRef } from 'react';
import type { ParkingSlot, ParkingStats } from '../types/parking';
import { getAllSlots, getParkingStats, getSettings } from '../services/parkingService';

interface UseParkingDataReturn {
  slots:   ParkingSlot[];
  stats:   ParkingStats | null;
  loading: boolean;
  error:   string | null;
  refresh: () => void;
  backendOnline: boolean;
}

const EMPTY_STATS: ParkingStats = {
  total_slot:     0,
  slot_kosong:    0,
  slot_terisi:    0,
  slot_unknown:   0,
  occupancy_rate: 0,
};

export function useParkingData(): UseParkingDataReturn {
  const [slots,         setSlots]         = useState<ParkingSlot[]>([]);
  const [stats,         setStats]         = useState<ParkingStats | null>(null);
  const [loading,       setLoading]       = useState(true);
  const [error,         setError]         = useState<string | null>(null);
  const [backendOnline, setBackendOnline] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hasLoadedSlotsRef = useRef(false);
  const hasAttemptedFetchRef = useRef(false);
  const requestPendingRef = useRef(false);

  const fetchData = useCallback(async () => {
    if (requestPendingRef.current) return;
    requestPendingRef.current = true;
    if (!hasAttemptedFetchRef.current) setLoading(true);
    hasAttemptedFetchRef.current = true;
    setError(null);
    try {
      const [slotsData, statsData] = await Promise.all([
        getAllSlots(),
        getParkingStats(),
      ]);
      setSlots(slotsData);
      setStats(statsData);
      hasLoadedSlotsRef.current = true;
      setBackendOnline(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal terhubung ke server.';
      // Hanya tampilkan error jika sebelumnya tidak ada data
      if (!hasLoadedSlotsRef.current) {
        setError(`Backend tidak dapat dijangkau: ${msg}`);
        setStats(EMPTY_STATS);
      } else {
        setError(`Backend terputus. Menampilkan data terakhir: ${msg}`);
      }
      setBackendOnline(false);
    } finally {
      setLoading(false);
      requestPendingRef.current = false;
    }
  }, []);

  // Setup polling dengan interval dari settings
  useEffect(() => {
    let mounted = true;

    const setup = async () => {
      if (mounted) void fetchData();
      let interval = 3000;
      try {
        const settings = await getSettings();
        interval = (settings.cvSettings.pollingInterval ?? 3) * 1000;
      } catch {
        interval = 3000;
      }
      if (mounted) {
        intervalRef.current = setInterval(() => void fetchData(), interval);
      }
    };

    void setup();

    return () => {
      mounted = false;
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [fetchData]);

  return {
    slots,
    stats,
    loading,
    error,
    refresh: fetchData,
    backendOnline,
  };
}
