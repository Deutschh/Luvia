import { cacheDirectory, makeDirectoryAsync, writeAsStringAsync, EncodingType } from 'expo-file-system/legacy';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import type { GloveBleService } from './bleService';
import { diagnosticFileName, serializeDiagnostics } from './diagnosticExport';

export async function shareDiagnostics(service: GloveBleService, id: string) {
  const snapshot = service.getDiagnostic(id), samples = service.history(id);
  if (!snapshot || !samples.length) throw new Error('Nenhuma amostra real disponível para exportação.');
  if (!cacheDirectory || !await isAvailableAsync()) throw new Error('Compartilhamento local indisponível neste aparelho.');
  // Copy the circular window before awaiting I/O; acquisition keeps running.
  const time = Date.now(), json = serializeDiagnostics(snapshot, samples, time);
  const directory = cacheDirectory + 'luvia-diagnostics/';
  await makeDirectoryAsync(directory, { intermediates: true });
  const uri = directory + diagnosticFileName(id, time);
  await writeAsStringAsync(uri, json, { encoding: EncodingType.UTF8 });
  await shareAsync(uri, { mimeType: 'application/json', dialogTitle: 'Exportar diagnóstico Luvia' });
  // Keep cache until OS cleanup; receivers may read the URI asynchronously.
}
