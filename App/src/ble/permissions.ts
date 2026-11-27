import { PermissionsAndroid, Platform } from 'react-native';
export async function ensureBlePermissions(interactive: boolean) {
  if (Platform.OS !== 'android') return;
  const permissions = Number(Platform.Version) >= 31
    ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
    : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  if ((await Promise.all(permissions.map(p => PermissionsAndroid.check(p)))).every(Boolean)) return;
  if (!interactive) throw new Error('Permissão Bluetooth ausente. Abra Luvas e permita Dispositivos próximos.');
  const results = await PermissionsAndroid.requestMultiple(permissions);
  if (!permissions.every(p => results[p] === PermissionsAndroid.RESULTS.GRANTED)) {
    throw new Error('Permissão não concedida. Permita Bluetooth/Dispositivos próximos nas configurações do aplicativo; em Android antigo, permita localização para buscar BLE.');
  }
}
