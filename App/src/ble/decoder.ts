import { toByteArray } from 'base64-js';
import type { Calibration, FlexValues, TelemetryV1, Vector3 } from '../types/glove';
import { TELEMETRY_BYTES } from './protocol';

export type DecodeErrorCode = 'base64' | 'length' | 'version' | 'hand' | 'flex' | 'non-finite' | 'calibration' | 'battery';
export type DecodeResult = { ok: true; packet: TelemetryV1 } | { ok: false; code: DecodeErrorCode; message: string };
const fail = (code: DecodeErrorCode, message: string): DecodeResult => ({ ok: false, code, message });
export function decodeTelemetryV1(bytes: Uint8Array): DecodeResult {
  if (bytes.byteLength !== TELEMETRY_BYTES) return fail('length', 'Pacote deve conter exatamente 66 bytes.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint8(0) !== 1) return fail('version', 'Versão de protocolo não suportada.');
  const hand = view.getUint8(1);
  if (hand !== 0 && hand !== 1 && hand !== 2) return fail('hand', 'Identificação de mão inválida.');
  const flex: FlexValues = [view.getUint16(10, true), view.getUint16(12, true), view.getUint16(14, true),
    view.getUint16(16, true), view.getUint16(18, true)];
  if (flex.some(value => value > 1000)) return fail('flex', 'Flex fora da faixa 0–1000.');
  const vector = (offset: number): Vector3 => Object.freeze({
    x: view.getFloat32(offset, true), y: view.getFloat32(offset + 4, true), z: view.getFloat32(offset + 8, true),
  });
  const quaternion = Object.freeze({ w: view.getFloat32(20, true), ...vector(24) });
  const linearAcceleration = vector(36), gyroscope = vector(48);
  if (![...Object.values(quaternion), ...Object.values(linearAcceleration), ...Object.values(gyroscope)].every(Number.isFinite)) {
    return fail('non-finite', 'Float não finito no pacote.');
  }
  const calibration: Calibration = Object.freeze({ system: bytes[60], gyroscope: bytes[61], accelerometer: bytes[62], magnetometer: bytes[63] });
  if (Object.values(calibration).some(value => value > 3)) return fail('calibration', 'Calibração fora da faixa 0–3.');
  const batteryRaw = bytes[65];
  if (batteryRaw > 100 && batteryRaw !== 255) return fail('battery', 'Bateria inválida.');
  return { ok: true, packet: Object.freeze({
    version: 1, hand, sequence: view.getUint32(2, true), uptimeMs: view.getUint32(6, true),
    flex: Object.freeze(flex), quaternion, linearAcceleration, gyroscope, calibration,
    flags: Object.freeze({ raw: bytes[64], bnoAvailable: Boolean(bytes[64] & 1), allFlexCalibrated: Boolean(bytes[64] & 2) }),
    batteryRaw, batteryPercent: batteryRaw === 255 ? null : batteryRaw,
  }) };
}
export function decodeTelemetryBase64(value: string | null): DecodeResult {
  if (!value || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    return fail('base64', 'Valor Base64 inválido.');
  }
  try { return decodeTelemetryV1(toByteArray(value)); }
  catch { return fail('base64', 'Não foi possível decodificar Base64.'); }
}
