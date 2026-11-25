// ============================================================
// useVideoSession — Custom Hook
// Mengelola state sesi pemrosesan video dan polling status CV.
// ============================================================

import { useState, useEffect, useRef, useCallback, startTransition } from 'react';
import type { ProcessingStatus, VideoSession } from '../types/parking';
import {
  getProcessingStatus,
  getSessions,
  startVideoSession,
  stopVideoSession,
} from '../services/parkingService';

interface UseVideoSessionReturn {
  status:        ProcessingStatus | null;
  sessions:      VideoSession[];
  isStarting:    boolean;
  isStopping:    boolean;
  error:         string | null;
  start:         (file: File, idArea?: number) => Promise<boolean>;
  stop:          () => Promise<void>;
  refreshStatus: () => void;
}

const IDLE_POLL_INTERVAL_MS = 2000;
const ACTIVE_POLL_INTERVAL_MS = 600;

export function useVideoSession(): UseVideoSessionReturn {
  const [status,     setStatus]     = useState<ProcessingStatus | null>(null);
  const [sessions,   setSessions]   = useState<VideoSession[]>([]);
  const [isStarting, setIsStarting] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [error,      setError]      = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const statusRequestPendingRef = useRef(false);

  const fetchStatus = useCallback(async () => {
    if (statusRequestPendingRef.current) return;
    statusRequestPendingRef.current = true;
    try {
      const s = await getProcessingStatus();
      startTransition(() => setStatus(s));
    } catch {
      // Backend mungkin belum jalan, abaikan
    } finally {
      statusRequestPendingRef.current = false;
    }
  }, []);

  const fetchSessions = useCallback(async () => {
    try {
      const list = await getSessions(10);
      startTransition(() => setSessions(list));
    } catch {
      // abaikan
    }
  }, []);

  // Polling status pemrosesan: responsif 600ms saat video aktif berjalan, 2000ms saat idle
  useEffect(() => {
    void fetchStatus();
    void fetchSessions();

    const intervalMs = status?.is_running ? ACTIVE_POLL_INTERVAL_MS : IDLE_POLL_INTERVAL_MS;
    pollRef.current = setInterval(() => {
      void fetchStatus();
    }, intervalMs);

    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [fetchStatus, fetchSessions, status?.is_running]);

  const start = useCallback(async (file: File, idArea?: number) => {
    setIsStarting(true);
    setError(null);
    try {
      await startVideoSession(file, idArea);
      await fetchStatus();
      await fetchSessions();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memulai pemrosesan video.');
      return false;
    } finally {
      setIsStarting(false);
    }
  }, [fetchStatus, fetchSessions]);

  const stop = useCallback(async () => {
    setIsStopping(true);
    setError(null);
    try {
      await stopVideoSession();
      await fetchStatus();
      await fetchSessions();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menghentikan pemrosesan.');
    } finally {
      setIsStopping(false);
    }
  }, [fetchStatus, fetchSessions]);

  return {
    status,
    sessions,
    isStarting,
    isStopping,
    error,
    start,
    stop,
    refreshStatus: fetchStatus,
  };
}
