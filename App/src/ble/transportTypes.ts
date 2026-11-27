import type { AdapterState, BleDevice } from '../types/glove';
export type Remove = () => void;
export type BleLink = { id: string; name: string | null; mtu: number | null };
export interface BleTransport {
  platform: 'android' | 'ios' | 'web';
  permissions(interactive: boolean): Promise<void>;
  state(): Promise<AdapterState>;
  onState(listener: (state: AdapterState) => void): Remove;
  scan(uuids: readonly string[] | null, listener: (error: unknown | null, device: BleDevice | null) => void): Promise<void>;
  stopScan(): Promise<void>;
  connect(id: string, timeoutMs: number): Promise<BleLink>;
  requestMtu(id: string, mtu: number): Promise<BleLink>;
  discover(id: string, service: string, characteristic: string): Promise<boolean>;
  monitor(id: string, service: string, characteristic: string, transaction: string,
    listener: (error: unknown | null, value: string | null) => void): Remove;
  onDisconnect(id: string, listener: (error: unknown | null) => void): Remove;
  disconnect(id: string): Promise<void>;
  isConnected(id: string): Promise<boolean>;
  destroy(): Promise<void>;
}
export type TransportFactory = () => Promise<BleTransport>;
