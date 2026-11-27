import { GloveBleService } from '../bleService';
import { LUVIA_SERVICE_UUID } from '../protocol';
import { FakeTransport, device } from './fakeTransport';
import { golden, packet } from './fixtures';
import { fromByteArray } from 'base64-js';
let transport: FakeTransport, service: GloveBleService;
beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(10000); transport = new FakeTransport(); service = new GloveBleService(async () => transport,
  { now: Date.now, unixNow: Date.now }); });
afterEach(async () => { await service.destroy(); jest.useRealTimers(); });
const state = (id = 'a') => service.getSummary().sessions.find(s => s.id === id)!;
const pump = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

test('service UUID search, deduplication, explicit unfiltered diagnostic and late callbacks', async () => {
  await service.scan(); expect(transport.scanUuids).toEqual([LUVIA_SERVICE_UUID]);
  const callback = transport.scanListener!;
  callback(null, device('a')); callback(null, device('a')); expect(service.getSummary().devices).toHaveLength(1);
  await service.stopScan(); callback(null, device('late')); expect(service.getSummary().devices).toHaveLength(1);
  await service.scan(true); expect(transport.scanUuids).toBeNull();
  await jest.advanceTimersByTimeAsync(15001); expect(service.getSummary().scanning).toBe(false);
});
test('connected/waiting -> initial timeout -> late active -> stale, without false battery', async () => {
  await service.connect(device('a'), 'left');
  expect(state()).toMatchObject({ connection: 'connected', telemetry: 'waiting', mtu: 128 });
  await jest.advanceTimersByTimeAsync(5001); expect(state().telemetry).toBe('timeout');
  transport.send('a', packet()); expect(state()).toMatchObject({ telemetry: 'active', batteryPercent: null, reportedHand: 0, assignmentSource: 'manual' });
  await jest.advanceTimersByTimeAsync(1101); expect(state().telemetry).toBe('stale');
});
test('bad packet does not disconnect, unsupported protocol distinguished, later valid recovers', async () => {
  await service.connect(device('a'), 'left');
  transport.send('a', '???'); transport.send('a', 'AQ==');
  await jest.advanceTimersByTimeAsync(101);
  expect(service.getSnapshot('a')!.stats.invalid).toBe(2); expect(transport.disconnect).not.toHaveBeenCalled();
  transport.send('a', packet()); expect(state().telemetry).toBe('active');
});
test('MTU and GATT incompatibility block subscription and clean resources', async () => {
  transport.mtu = 23; await service.connect(device('a'), 'left');
  expect(state()).toMatchObject({ connection: 'incompatible', errorCode: 'mtu' });
  expect(transport.monitor).not.toHaveBeenCalled(); expect(transport.disconnect).toHaveBeenCalledWith('a');
  transport.mtu = 128; transport.compatible = false;
  await service.connect(device('b'), 'right');
  expect(state('b')).toMatchObject({ connection: 'incompatible', errorCode: 'gatt' });
});
test('capture is unthrottled while React summary is not published on every packet', async () => {
  await service.connect(device('a'), 'left');
  const summaryListener = jest.fn(), sampleListener = jest.fn();
  service.subscribe(summaryListener); service.subscribeSamples(sampleListener);
  for (let i = 0; i < 25; i++) transport.send('a', packet(i + 1, (i + 1) * 40));
  expect(service.history('a')).toHaveLength(25); expect(sampleListener).toHaveBeenCalledTimes(25);
  expect(summaryListener).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(100);
  expect(service.getSnapshot('a')!.stats.valid).toBe(25);
});
test('two sessions are independent, manual disconnect cannot interrupt the other', async () => {
  await service.destroy(); service = new GloveBleService(async () => transport, { maxConnections: 2, now: Date.now });
  await service.connect(device('a'), 'left'); await service.connect(device('b'), 'right');
  transport.send('a', packet(10, 400)); transport.send('b', packet(20, 800));
  await service.disconnect('a'); transport.send('b', packet(21, 840));
  expect(state('a').connection).toBe('disconnected'); expect(state('b').telemetry).toBe('active');
  expect(service.history('b')).toHaveLength(2);
});
test('manual disconnect removes listeners and blocks automatic reconnection', async () => {
  await service.connect(device('a'), 'left'); const callback = transport.monitors.get('a')!;
  await service.disconnect('a'); callback(null, packet());
  await jest.advanceTimersByTimeAsync(20000);
  expect(transport.connect).toHaveBeenCalledTimes(1); expect(service.history('a')).toHaveLength(0);
  expect(transport.monitors.size).toBe(0); expect(transport.disconnects.size).toBe(0);
});
test('unexpected disconnect reconnects, with independent epochs and no cross-connection losses', async () => {
  await service.connect(device('a'), 'left'); transport.send('a', packet(100, 4000));
  transport.drop('a'); expect(state().connection).toBe('reconnecting');
  await jest.advanceTimersByTimeAsync(1001);
  expect(transport.connect).toHaveBeenCalledTimes(2); expect(state().epoch).toBe(2);
  transport.send('a', packet(200, 8000)); await jest.advanceTimersByTimeAsync(100);
  expect(service.getSnapshot('a')!.stats.estimatedMissing).toBe(0);
});
test('only three automatic retries and no background retry', async () => {
  await service.connect(device('a'), 'left');
  transport.connect.mockRejectedValue(new Error('unreachable')); transport.drop('a');
  await jest.advanceTimersByTimeAsync(8000);
  expect(transport.connect).toHaveBeenCalledTimes(4); expect(state().connection).toBe('error');
});
test('background cancels waiting reconnect; resume can retry', async () => {
  await service.connect(device('a'), 'left'); transport.drop('a'); service.setForeground(false);
  await jest.advanceTimersByTimeAsync(5000); expect(transport.connect).toHaveBeenCalledTimes(1);
  service.setForeground(true); await jest.advanceTimersByTimeAsync(1001); expect(transport.connect).toHaveBeenCalledTimes(2);
});
test('reset/log-out synchronously invalidates old callbacks and clears data', async () => {
  await service.connect(device('a'), 'left'); transport.send('a', packet());
  const callback = transport.monitors.get('a')!; const pending = service.reset(); callback(null, packet(2, 80));
  await pending; expect(service.history('a')).toHaveLength(0); expect(service.getSummary().sessions).toHaveLength(0);
});
test('cancel during connection does not install subscriptions after a late resolution', async () => {
  let resolve!: (value: { id: string; name: null; mtu: number }) => void;
  transport.connect.mockImplementation(() => new Promise(r => { resolve = r; }));
  const pending = service.connect(device('a'), 'left'); await pump(); await service.disconnect('a');
  resolve({ id: 'a', name: null, mtu: 128 }); await pending;
  expect(transport.monitor).not.toHaveBeenCalled(); expect(state().connection).toBe('disconnected');
});
test('permissions denied and Bluetooth off have explicit errors', async () => {
  transport.permissions.mockRejectedValueOnce(new Error('Permissão negada')); await service.scan();
  expect(service.getSummary().error).toContain('Permissão negada'); expect(transport.scan).not.toHaveBeenCalled();
  transport.adapter = 'PoweredOff'; await service.scan(); expect(service.getSummary().error).toContain('Ative o Bluetooth');
});
test('connection timeout terminates connecting state', async () => {
  transport.connect.mockImplementation(() => new Promise(() => {}));
  const pending = service.connect(device('a'), 'left'); await pump(); await jest.advanceTimersByTimeAsync(10001); await pending;
  expect(state().connection).toBe('error'); expect(transport.disconnect).toHaveBeenCalledWith('a');
});
test('reported hand wins over temporary prototype assignment', async () => {
  await service.connect(device('a'), 'left'); transport.send('a', packet(1, 40, 2));
  expect(state()).toMatchObject({ assignedHand: 'right', reportedHand: 2, assignmentSource: 'firmware' });
});
test('unknown effective Android MTU cannot silently pass negotiation', async () => {
  transport.mtu = null; await service.connect(device('a'), 'left');
  expect(state().errorCode).toBe('mtu'); expect(transport.monitor).not.toHaveBeenCalled();
});
test('unsupported version is distinct from stream timeout and can recover', async () => {
  await service.connect(device('a'), 'left');
  const bytes = golden(); bytes[0] = 2; transport.send('a', fromByteArray(bytes));
  expect(state().telemetry).toBe('incompatible');
  await jest.advanceTimersByTimeAsync(6000); expect(state().telemetry).toBe('incompatible');
  transport.send('a', packet()); expect(state().telemetry).toBe('active');
});
test('duplicates cannot keep a dead stream alive; raw copies remain in history', async () => {
  await service.connect(device('a'), 'left'); transport.send('a', packet());
  for (let i = 0; i < 12; i++) { await jest.advanceTimersByTimeAsync(100); transport.send('a', packet()); }
  expect(state().telemetry).toBe('stale'); expect(service.history('a')).toHaveLength(13);
  expect(service.getSnapshot('a')!.stats.duplicates).toBeGreaterThan(0);
});
test('simultaneous connect actions cannot bypass one-glove limit or duplicate a subscription', async () => {
  await Promise.all([service.connect(device('a'), 'left'), service.connect(device('b'), 'right'), service.connect(device('a'), 'left')]);
  expect(transport.connect).toHaveBeenCalledTimes(1); expect(transport.monitor).toHaveBeenCalledTimes(1);
  expect(service.getSummary().sessions).toHaveLength(1);
});
