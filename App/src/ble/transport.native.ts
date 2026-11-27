import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import { ensureBlePermissions } from './permissions';
import { sameUuid } from './protocol';
import type { AdapterState } from '../types/glove';
import type { BleLink, BleTransport } from './transportTypes';

export async function createTransport(): Promise<BleTransport> {
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) throw new Error('BLE requer o Luvia Dev atualizado; não funciona no Expo Go.');
  const { BleManager } = await import('react-native-ble-plx');
  const manager = new BleManager();
  const link = (device: { id: string; name: string | null; mtu: number }): BleLink =>
    ({ id: device.id, name: device.name, mtu: device.mtu > 0 ? device.mtu : null });
  return {
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    permissions: ensureBlePermissions,
    state: async () => await manager.state() as AdapterState,
    onState: listener => { const subscription = manager.onStateChange(state => listener(state as AdapterState), true); return () => subscription.remove(); },
    scan: async (uuids, listener) => {
      await manager.startDeviceScan(uuids ? [...uuids] : null, { allowDuplicates: false }, (error, device) =>
        listener(error, device ? { id: device.id, name: device.name ?? device.localName, rssi: device.rssi, serviceUUIDs: device.serviceUUIDs ?? [] } : null));
    },
    stopScan: () => manager.stopDeviceScan(),
    connect: async (id, timeout) => link(await manager.connectToDevice(id, { autoConnect: false, timeout })),
    requestMtu: async (id, mtu) => link(await manager.requestMTUForDevice(id, mtu)),
    discover: async (id, service, characteristic) => {
      await manager.discoverAllServicesAndCharacteristicsForDevice(id);
      const services = await manager.servicesForDevice(id);
      const target = services.find(s => sameUuid(s.uuid, service));
      if (!target) return false;
      const characteristics = await manager.characteristicsForDevice(id, target.uuid);
      return characteristics.some(c => sameUuid(c.uuid, characteristic) && c.isNotifiable);
    },
    monitor: (id, service, characteristic, transaction, listener) => {
      const subscription = manager.monitorCharacteristicForDevice(id, service, characteristic,
        (error, value) => listener(error, value?.value ?? null), transaction);
      return () => subscription.remove();
    },
    onDisconnect: (id, listener) => { const subscription = manager.onDeviceDisconnected(id, error => listener(error)); return () => subscription.remove(); },
    disconnect: async id => { await manager.cancelDeviceConnection(id); },
    isConnected: id => manager.isDeviceConnected(id),
    destroy: () => manager.destroy(),
  };
}
