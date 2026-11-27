export type GloveSide = 'left' | 'right';
export type HandCode = 0 | 1 | 2;
export type Vector3 = Readonly<{ x: number; y: number; z: number }>;
export type FlexValues = readonly [number, number, number, number, number];
export type Calibration = Readonly<{ system: number; gyroscope: number; accelerometer: number; magnetometer: number }>;
export type TelemetryV1 = Readonly<{
  version: 1; hand: HandCode; sequence: number; uptimeMs: number;
  flex: FlexValues; quaternion: Readonly<{ w: number; x: number; y: number; z: number }>;
  linearAcceleration: Vector3; gyroscope: Vector3; calibration: Calibration;
  flags: Readonly<{ raw: number; bnoAvailable: boolean; allFlexCalibrated: boolean }>;
  batteryRaw: number; batteryPercent: number | null;
}>;
export type ContinuityKind = 'first' | 'next' | 'gap' | 'duplicate' | 'out-of-order' | 'restart-suspected' | 'restart';
export type SampleRecord = Readonly<{
  packet: TelemetryV1; rawBase64: string; receivedAtUnixMs: number; receivedAtMonotonicMs: number;
  connectionEpoch: number; assignedHand: GloveSide; assignmentSource: 'manual' | 'firmware'; continuity: ContinuityKind;
}>;
export type AdapterState = 'Unknown' | 'Resetting' | 'Unsupported' | 'Unauthorized' | 'PoweredOff' | 'PoweredOn';
export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'incompatible' | 'error';
export type TelemetryState = 'none' | 'waiting' | 'active' | 'stale' | 'timeout' | 'incompatible';
export type BleDevice = Readonly<{ id: string; name: string | null; rssi: number | null; serviceUUIDs: readonly string[] }>;
export type SessionSummary = Readonly<{
  id: string; name: string | null; requestedHand: GloveSide; assignedHand: GloveSide; assignmentSource: 'manual' | 'firmware';
  reportedHand: HandCode | null; connection: ConnectionState; telemetry: TelemetryState; mtu: number | null;
  error: string | null; errorCode: string | null; epoch: number; reconnectAttempts: number;
  batteryPercent: number | null; imuAvailable: boolean | null; flexCalibrated: boolean | null; calibration: Calibration | null;
}>;
export type TelemetryStats = Readonly<{
  notifications: number; valid: number; invalid: number; estimatedMissing: number; duplicates: number;
  outOfOrder: number; restarts: number; packetsPerSecond: number; invalidReasons: Readonly<Record<string, number>>;
}>;
export type DeviceSnapshot = Readonly<{ summary: SessionSummary; latest: SampleRecord | null;
  stats: TelemetryStats; lastFreshAt: number | null; lastNotificationAt: number | null; historySize: number }>;
export type BleSummary = Readonly<{ adapter: AdapterState; scanning: boolean; diagnosticScan: boolean;
  devices: readonly BleDevice[]; sessions: readonly SessionSummary[]; error: string | null }>;
