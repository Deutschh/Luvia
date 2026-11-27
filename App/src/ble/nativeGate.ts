import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

// Temporary development probe: no scan, pairing, file write or network call.
export async function checkBleNativeGate() {
  if (Platform.OS === 'web' || Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return { supported: false, reason: 'Development Build necessário' };
  }
  const [{ BleManager }, files, sharing] = await Promise.all([
    import('react-native-ble-plx'), import('expo-file-system/legacy'), import('expo-sharing'),
  ]);
  const manager = new BleManager();
  try {
    return { supported: true, bluetoothState: await manager.state(),
      fileSystemAvailable: files.cacheDirectory !== null, sharingAvailable: await sharing.isAvailableAsync() };
  } finally {
    await manager.destroy();
  }
}
