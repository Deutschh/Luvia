import { shareDiagnostics } from '../shareDiagnostics.native';
import { GloveBleService } from '../bleService';
import { FakeTransport, device } from './fakeTransport';
import { packet } from './fixtures';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { makeDirectoryAsync, writeAsStringAsync } from 'expo-file-system/legacy';
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn(async () => {}) }));
jest.mock('expo-file-system/legacy', () => ({ cacheDirectory: 'file:///cache/', EncodingType: { UTF8: 'utf8' },
  makeDirectoryAsync: jest.fn(async () => {}), writeAsStringAsync: jest.fn(async () => {}) }));
let service: GloveBleService, transport: FakeTransport;
beforeEach(async () => {
  transport = new FakeTransport(); service = new GloveBleService(async () => transport);
  jest.mocked(isAvailableAsync).mockResolvedValue(true);
  jest.mocked(writeAsStringAsync).mockResolvedValue(undefined);
  await service.connect(device('a'), 'right');
});
afterEach(async () => { await service.destroy(); });
test('empty history cannot export fabricated data', async () => {
  await expect(shareDiagnostics(service, 'a')).rejects.toThrow('Nenhuma amostra real');
  expect(writeAsStringAsync).not.toHaveBeenCalled();
});
test('export snapshots raw data while new notifications continue, then opens native share', async () => {
  transport.send('a', packet(10, 400));
  let available!: (value: boolean) => void;
  jest.mocked(isAvailableAsync).mockImplementationOnce(() => new Promise(resolve => { available = resolve; }));
  const exporting = shareDiagnostics(service, 'a');
  transport.send('a', packet(11, 440)); available(true);
  await exporting;
  expect(service.history('a')).toHaveLength(2);
  const [uri, content] = jest.mocked(writeAsStringAsync).mock.calls[0];
  expect(uri).toMatch(/^file:\/\/\/cache\/luvia-diagnostics\/luvia-a-\d+\.json$/);
  const data = JSON.parse(content);
  expect(data.samples).toHaveLength(1); expect(data.samples[0].rawBase64).toBe(packet(10, 400));
  expect(data.samples[0]).toMatchObject({ assignedHand: 'right', packet: { hand: 0, sequence: 10, uptimeMs: 400,
    calibration: { system: 0, gyroscope: 3, accelerometer: 2, magnetometer: 0 } } });
  expect(shareAsync).toHaveBeenCalledWith(uri, expect.objectContaining({ mimeType: 'application/json' }));
});
test('sharing unavailable and file failures leave acquisition and history intact', async () => {
  transport.send('a', packet());
  jest.mocked(isAvailableAsync).mockResolvedValueOnce(false);
  await expect(shareDiagnostics(service, 'a')).rejects.toThrow('indisponível');
  jest.mocked(writeAsStringAsync).mockRejectedValueOnce(new Error('disk full'));
  await expect(shareDiagnostics(service, 'a')).rejects.toThrow('disk full');
  expect(shareAsync).not.toHaveBeenCalled();
  expect(service.history('a')).toHaveLength(1); expect(makeDirectoryAsync).toHaveBeenCalled();
});
