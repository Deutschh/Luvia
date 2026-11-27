import { useCallback, useSyncExternalStore } from 'react';
import type { GloveSide } from '../types/glove';
import { useGlovesService } from '../contexts/GlovesContext';
export function useGloves() {
  const service = useGlovesService();
  return useSyncExternalStore(service.subscribe, service.getSummary, service.getSummary);
}
export function useGlove(side: GloveSide) {
  const summary = useGloves();
  return summary.sessions.find(s => s.assignedHand === side && s.connection !== 'disconnected')
    ?? summary.sessions.find(s => s.assignedHand === side);
}
export function useGloveTelemetry(id: string | undefined, diagnostic = false) {
  const service = useGlovesService();
  const subscribe = useCallback((fn: () => void) => !id ? () => {} :
    diagnostic ? service.subscribeDiagnostic(id, fn) : service.subscribeLive(id, fn), [service, id, diagnostic]);
  const snapshot = useCallback(() => !id ? null : diagnostic ? service.getDiagnostic(id) : service.getSnapshot(id), [service, id, diagnostic]);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
