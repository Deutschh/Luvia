import type { ContinuityKind, TelemetryV1 } from '../types/glove';
type Counter = Pick<TelemetryV1, 'sequence' | 'uptimeMs'>;
export type ContinuityState = Readonly<{ previous: Counter | null; candidate: Counter | null }>;
export type ContinuityResult = { state: ContinuityState; kind: ContinuityKind; missing: number; fresh: boolean };
export const initialContinuity = (): ContinuityState => ({ previous: null, candidate: null });
export function assessContinuity(state: ContinuityState, sample: Counter): ContinuityResult {
  const previous = state.previous;
  const result = (kind: ContinuityKind, fresh: boolean, missing = 0, candidate: Counter | null = null): ContinuityResult =>
    ({ state: { previous: fresh ? sample : previous, candidate }, kind, fresh, missing });
  if (!previous) return result('first', true);
  const sequenceDelta = (sample.sequence - previous.sequence) >>> 0;
  const uptimeDelta = (sample.uptimeMs - previous.uptimeMs) >>> 0;
  if (sequenceDelta === 0 && sample.uptimeMs === previous.uptimeMs) return result('duplicate', false);
  if (state.candidate) {
    const ds = (sample.sequence - state.candidate.sequence) >>> 0, dt = (sample.uptimeMs - state.candidate.uptimeMs) >>> 0;
    if (ds > 0 && ds < 0x80000000 && dt < 0x80000000 && sequenceDelta >= 0x80000000 && uptimeDelta >= 0x80000000) {
      return result('restart', true);
    }
  }
  if (sequenceDelta > 0 && sequenceDelta < 0x80000000 && uptimeDelta < 0x80000000) {
    return result(sequenceDelta === 1 ? 'next' : 'gap', true, sequenceDelta - 1);
  }
  if (sample.sequence < previous.sequence && sample.uptimeMs < previous.uptimeMs && uptimeDelta >= 0x80000000) {
    return result('restart-suspected', false, 0, sample);
  }
  return result('out-of-order', false);
}
export function rebootAcrossConnection(previous: Counter | null, sample: Counter) {
  return Boolean(previous && sample.sequence < previous.sequence && sample.uptimeMs < previous.uptimeMs &&
    ((sample.uptimeMs - previous.uptimeMs) >>> 0) >= 0x80000000);
}
