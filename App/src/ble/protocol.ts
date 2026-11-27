export const LUVIA_SERVICE_UUID = '12345678-1234-1234-1234-1234567890ab';
export const LUVIA_TELEMETRY_UUID = 'abcdefab-1234-5678-1234-abcdefabcdef';
export const TELEMETRY_VERSION = 1;
export const TELEMETRY_BYTES = 66;
export const MIN_ATT_MTU = TELEMETRY_BYTES + 3;
export const REQUESTED_MTU = 128;
export const SENSOR_UNITS = Object.freeze({ flex: '0–1000', quaternion: 'dimensionless',
  linearAcceleration: 'm/s²', gyroscope: 'deg/s', uptime: 'ms' });
export const FINGER_NAMES = ['Polegar', 'Indicador', 'Médio', 'Anelar', 'Mindinho'] as const;
export const BLE_DEFAULTS = Object.freeze({ scanMs: 15000, connectMs: 10000, discoveryMs: 10000,
  firstValidPacketMs: 5000, staleMs: 1000, uiMs: 100, historyCapacity: 7500,
  maxConnections: 1, reconnectDelaysMs: [1000, 2000, 4000] as readonly number[] });
export const sameUuid = (a: string, b: string) => a.replaceAll('-', '').toLowerCase() === b.replaceAll('-', '').toLowerCase();
