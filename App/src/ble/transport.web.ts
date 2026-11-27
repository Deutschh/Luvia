import type { BleTransport } from './transportTypes';
export async function createTransport(): Promise<BleTransport> {
  throw new Error('BLE real disponível no Android/iOS com Development Build. O navegador não acessa as luvas por este aplicativo.');
}
