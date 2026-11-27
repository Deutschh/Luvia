import { PermissionsAndroid, Platform } from 'react-native';
import { ensureBlePermissions } from '../permissions';
beforeEach(() => { jest.replaceProperty(Platform, 'OS', 'android'); jest.spyOn(Platform, 'Version', 'get').mockReturnValue(37);
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
  jest.spyOn(PermissionsAndroid, 'requestMultiple').mockImplementation(async permissions =>
    Object.fromEntries(permissions.map(p => [p, 'granted'])) as Awaited<ReturnType<typeof PermissionsAndroid.requestMultiple>>); });
afterEach(() => { jest.restoreAllMocks(); });
test('Android 12+ requests nearby devices only; reconnect never prompts', async () => {
  await ensureBlePermissions(true);
  expect(PermissionsAndroid.requestMultiple).toHaveBeenCalledWith(['android.permission.BLUETOOTH_SCAN', 'android.permission.BLUETOOTH_CONNECT']);
  jest.mocked(PermissionsAndroid.requestMultiple).mockClear();
  await expect(ensureBlePermissions(false)).rejects.toThrow('Permissão Bluetooth ausente');
  expect(PermissionsAndroid.requestMultiple).not.toHaveBeenCalled();
});
test('legacy Android requests fine location; granted access and iOS skip prompts', async () => {
  jest.spyOn(Platform, 'Version', 'get').mockReturnValue(30); await ensureBlePermissions(true);
  expect(PermissionsAndroid.requestMultiple).toHaveBeenCalledWith(['android.permission.ACCESS_FINE_LOCATION']);
  jest.mocked(PermissionsAndroid.requestMultiple).mockClear();
  jest.mocked(PermissionsAndroid.check).mockResolvedValue(true); await ensureBlePermissions(true);
  jest.replaceProperty(Platform, 'OS', 'ios'); await ensureBlePermissions(true);
  expect(PermissionsAndroid.requestMultiple).not.toHaveBeenCalled();
});
