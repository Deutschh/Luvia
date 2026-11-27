import { fromByteArray } from 'base64-js';
import { decodeTelemetryBase64, decodeTelemetryV1 } from '../decoder';
import { assessContinuity, initialContinuity, rebootAcrossConnection } from '../continuity';
import { CircularHistory } from '../telemetryStore';
import { serializeDiagnostics } from '../diagnosticExport';
import { GloveBleService } from '../bleService';
import { golden, packet } from './fixtures';
import { FakeTransport, device } from './fakeTransport';

test('known 66-byte binary fixture decodes exact LE fields and effective gyro degrees/s', () => {
  const result = decodeTelemetryV1(golden()); expect(result.ok).toBe(true); if (!result.ok) return;
  expect(result.packet).toEqual({
    version: 1, hand: 0, sequence: 0x01020304, uptimeMs: 0x10203040, flex: [0, 250, 500, 750, 1000],
    quaternion: { w: 1, x: -0.5, y: 0.25, z: -0.125 },
    linearAcceleration: { x: 1.25, y: -2.5, z: 0 }, gyroscope: { x: 90, y: -45, z: 12.5 },
    calibration: { system: 0, gyroscope: 3, accelerometer: 2, magnetometer: 0 },
    flags: { raw: 3, bnoAvailable: true, allFlexCalibrated: true }, batteryRaw: 255, batteryPercent: null,
  });
  expect(Object.isFrozen(result.packet)).toBe(true);
  const padded = new Uint8Array(80); padded.set(golden(), 7);
  expect(decodeTelemetryV1(padded.subarray(7, 73))).toEqual(result);
  expect(decodeTelemetryBase64(fromByteArray(golden()))).toEqual(result);
});
test.each([null, '', '???', 'AA=Z', 'AAA', '     '])('invalid base64 does not throw (%s)', value => {
  expect(decodeTelemetryBase64(value).ok).toBe(false);
});
test('length/version/hand/flex/calibration/battery/finiteness validated without clamping', () => {
  expect(decodeTelemetryV1(new Uint8Array(42))).toMatchObject({ ok: false, code: 'length' });
  expect(decodeTelemetryV1(new Uint8Array(67))).toMatchObject({ ok: false, code: 'length' });
  for (const [offset, value, code] of [[0, 2, 'version'], [1, 3, 'hand'], [60, 4, 'calibration'], [65, 254, 'battery']] as const) {
    const b = golden(); b[offset] = value; expect(decodeTelemetryV1(b)).toMatchObject({ ok: false, code });
  }
  const flex = golden(); new DataView(flex.buffer).setUint16(10, 1001, true);
  expect(decodeTelemetryV1(flex)).toMatchObject({ ok: false, code: 'flex' });
  for (const value of [NaN, Infinity, -Infinity]) {
    const b = golden(); new DataView(b.buffer).setFloat32(48, value, true);
    expect(decodeTelemetryV1(b)).toMatchObject({ ok: false, code: 'non-finite' });
  }
});
test('known hands, 0/100 battery and all flag bits retained', () => {
  for (const hand of [1, 2]) for (const battery of [0, 100]) {
    const b = golden(); b[1] = hand; b[64] = 0xfc; b[65] = battery;
    const result = decodeTelemetryV1(b);
    expect(result).toMatchObject({ ok: true, packet: { hand, batteryPercent: battery,
      flags: { raw: 252, bnoAvailable: false, allFlexCalibrated: false } } });
  }
});
test('sequence gaps, duplicates, out of order, uint32 wrap and corroborated reboot', () => {
  let state = initialContinuity();
  const observe = (sequence: number, uptimeMs: number) => {
    const result = assessContinuity(state, { sequence, uptimeMs }); state = result.state; return result;
  };
  expect(observe(100, 4000).kind).toBe('first');
  expect(observe(103, 4120)).toMatchObject({ kind: 'gap', missing: 2, fresh: true });
  expect(observe(103, 4120).kind).toBe('duplicate');
  expect(observe(102, 4160).kind).toBe('out-of-order');
  expect(observe(1, 20).kind).toBe('restart-suspected');
  expect(observe(2, 60)).toMatchObject({ kind: 'restart', missing: 0, fresh: true });
  state = { previous: { sequence: 0xffffffff, uptimeMs: 0xfffffff0 }, candidate: null };
  expect(observe(0, 24)).toMatchObject({ kind: 'next', missing: 0 });
  expect(rebootAcrossConnection({ sequence: 100, uptimeMs: 4000 }, { sequence: 1, uptimeMs: 20 })).toBe(true);
});
test('circular history is bounded and ordered; export preserves original packet and bytes', async () => {
  const ring = new CircularHistory<number>(3); for (let i = 0; i < 7; i++) ring.push(i);
  expect(ring.snapshot()).toEqual([4, 5, 6]);
  const transport = new FakeTransport(), service = new GloveBleService(async () => transport, { historyCapacity: 2 });
  try {
    await service.connect(device('a'), 'left');
    transport.send('a', packet(1, 40)); transport.send('a', packet(2, 80)); transport.send('a', packet(3, 120));
    const samples = service.history('a');
    const summary = service.getSummary().sessions[0];
    const data = JSON.parse(serializeDiagnostics({ summary, latest: samples.at(-1)!, stats: service.getSnapshot('a')!.stats,
      lastFreshAt: 1, lastNotificationAt: 1, historySize: 2 }, samples, 123456));
    expect(data.units.gyroscope).toBe('deg/s'); expect(data.source).toBe('hardware');
    expect(data.samples.map((s: { packet: { sequence: number } }) => s.packet.sequence)).toEqual([2, 3]);
    expect(data.samples[1].rawBase64).toBe(packet(3, 120));
    expect(data.samples[1].packet.hand).toBe(0); expect(data.samples[1].assignedHand).toBe('left');
    expect(data.samples[1].packet.batteryPercent).toBeNull();
    expect(samples).toHaveLength(2);
  } finally { await service.destroy(); }
});
