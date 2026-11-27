import type { AdapterState, BleDevice } from '../../types/glove';
import type { BleLink, BleTransport, Remove } from '../transportTypes';
export const device = (id: string): BleDevice => ({ id, name: null, rssi: -60, serviceUUIDs: [] });
export class FakeTransport implements BleTransport {
  platform = 'android' as const;
  adapter: AdapterState = 'PoweredOn';
  mtu: number | null = 128;
  compatible = true;
  scanUuids: readonly string[] | null | undefined;
  scanListener?: (error: unknown | null, device: BleDevice | null) => void;
  stateListener?: (state: AdapterState) => void;
  monitors = new Map<string, (error: unknown | null, value: string | null) => void>();
  disconnects = new Map<string, (error: unknown | null) => void>();
  permissions = jest.fn(async (_interactive: boolean) => {});
  state = jest.fn(async () => this.adapter);
  onState(listener: (state: AdapterState) => void): Remove { this.stateListener = listener; listener(this.adapter); return () => { this.stateListener = undefined; }; }
  scan = jest.fn(async (uuids: readonly string[] | null, listener: (error: unknown | null, device: BleDevice | null) => void) => {
    this.scanUuids = uuids; this.scanListener = listener;
  });
  stopScan = jest.fn(async () => {});
  connect = jest.fn(async (id: string, _timeout: number): Promise<BleLink> => ({ id, name: null, mtu: 23 }));
  requestMtu = jest.fn(async (id: string, _mtu: number): Promise<BleLink> => ({ id, name: null, mtu: this.mtu }));
  discover = jest.fn(async (_id: string, _service: string, _characteristic: string) => this.compatible);
  monitor = jest.fn((id: string, _service: string, _characteristic: string, _transaction: string, listener: (error: unknown | null, value: string | null) => void) => {
    this.monitors.set(id, listener); return () => { this.monitors.delete(id); };
  });
  onDisconnect(id: string, listener: (error: unknown | null) => void): Remove {
    this.disconnects.set(id, listener); return () => { this.disconnects.delete(id); };
  }
  disconnect = jest.fn(async (id: string) => { this.disconnects.get(id)?.(null); });
  isConnected = jest.fn(async (id: string) => this.monitors.has(id));
  destroy = jest.fn(async () => {});
  send(id: string, raw: string | null) { this.monitors.get(id)?.(null, raw); }
  drop(id: string) { this.disconnects.get(id)?.(new Error('link lost')); }
}
