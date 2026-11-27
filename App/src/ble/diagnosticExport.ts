import type { DeviceSnapshot, SampleRecord } from '../types/glove';
import { LUVIA_SERVICE_UUID, LUVIA_TELEMETRY_UUID, SENSOR_UNITS } from './protocol';
export function serializeDiagnostics(snapshot: DeviceSnapshot, samples: readonly SampleRecord[], exportedAtUnixMs: number) {
  return JSON.stringify({
    format: 'luvia.telemetry-diagnostic.v1', source: 'hardware', exportedAt: new Date(exportedAtUnixMs).toISOString(),
    protocol: { version: 1, bytes: 66, endian: 'little', serviceUUID: LUVIA_SERVICE_UUID, characteristicUUID: LUVIA_TELEMETRY_UUID },
    units: SENSOR_UNITS, device: snapshot.summary, statistics: snapshot.stats,
    history: { retainedSamples: samples.length, bounded: true, note: 'Somente a janela retida no histórico circular; não é gravação ilimitada.' },
    samples,
  }, null, 2);
}
export function diagnosticFileName(id: string, time: number) {
  return 'luvia-' + id.replace(/[^a-zA-Z0-9_-]/g, '_') + '-' + time + '.json';
}
