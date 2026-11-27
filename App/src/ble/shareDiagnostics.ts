import type { GloveBleService } from './bleService';
export async function shareDiagnostics(_service: GloveBleService, _id: string): Promise<void> {
  throw new Error('Exportação local disponível no aplicativo Android/iOS.');
}
