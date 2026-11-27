import type { AdapterState, BleDevice, BleSummary, DeviceSnapshot, GloveSide, SampleRecord, SessionSummary, TelemetryStats } from '../types/glove';
import { assessContinuity, initialContinuity, rebootAcrossConnection, type ContinuityState } from './continuity';
import { decodeTelemetryBase64 } from './decoder';
import { BLE_DEFAULTS, LUVIA_SERVICE_UUID, LUVIA_TELEMETRY_UUID, MIN_ATT_MTU, REQUESTED_MTU } from './protocol';
import { CircularHistory } from './telemetryStore';
import type { BleTransport, Remove, TransportFactory } from './transportTypes';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type Stats = Mutable<Omit<TelemetryStats, 'invalidReasons'>> & { invalidReasons: Record<string, number> };
type Session = {
  info: Mutable<SessionSummary>; history: CircularHistory<SampleRecord>; continuity: ContinuityState;
  latest: SampleRecord | null; priorPacket: SampleRecord['packet'] | null; lastFreshAt: number | null;
  lastNotificationAt: number | null; freshInEpoch: boolean; generation: number; want: boolean; rate: number[]; stats: Stats;
  removers: Remove[]; firstTimer?: ReturnType<typeof setTimeout>; retryTimer?: ReturnType<typeof setTimeout>;
  live: DeviceSnapshot; diagnostic: DeviceSnapshot;
};
export type BleConfig = { [K in Exclude<keyof typeof BLE_DEFAULTS, 'reconnectDelaysMs'>]: number } & { reconnectDelaysMs: readonly number[] };
export type BleOptions = Partial<BleConfig> & { now?: () => number; unixNow?: () => number };
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
const emptyStats = (): Stats => ({ notifications: 0, valid: 0, invalid: 0, estimatedMissing: 0,
  duplicates: 0, outOfOrder: 0, restarts: 0, packetsPerSecond: 0, invalidReasons: {} });
export function sessionLabel(session: SessionSummary | undefined) {
  if (!session) return 'Desconectada';
  if (session.connection === 'incompatible' || session.telemetry === 'incompatible') return 'Incompatível';
  if (session.connection === 'error') return 'Erro de conexão';
  if (session.connection === 'disconnected') return 'Desconectada';
  if (session.connection === 'connecting') return 'Conectando';
  if (session.connection === 'reconnecting') return 'Reconectando';
  return ({ none: 'Conectada', waiting: 'Conectada · aguardando dados', active: 'Transmitindo',
    stale: 'Dados interrompidos', timeout: 'Conectada · sem telemetria', incompatible: 'Incompatível' })[session.telemetry];
}
export class GloveBleService {
  readonly config: BleConfig;
  private readonly now: () => number;
  private readonly unixNow: () => number;
  private transport?: BleTransport;
  private transportPromise?: Promise<BleTransport>;
  private stateRemove?: Remove;
  private sessions = new Map<string, Session>();
  private discovered = new Map<string, BleDevice>();
  private summaryListeners = new Set<() => void>();
  private liveListeners = new Map<string, Set<() => void>>();
  private diagnosticListeners = new Map<string, Set<() => void>>();
  private sampleListeners = new Set<(id: string, sample: SampleRecord) => void>();
  private summary: BleSummary = Object.freeze({ adapter: 'Unknown', scanning: false, diagnosticScan: false, devices: [], sessions: [], error: null });
  private scanGeneration = 0;
  private scanTimer?: ReturnType<typeof setTimeout>;
  private heartbeat?: ReturnType<typeof setInterval>;
  private lastDiagnosticAt = -Infinity;
  private disposed = false;
  private foreground = true;
  constructor(private factory: TransportFactory, options: BleOptions = {}) {
    const { now, unixNow, ...config } = options;
    this.config = { ...BLE_DEFAULTS, ...config };
    if (Object.entries(this.config).some(([key, value]) => key !== 'reconnectDelaysMs' && (!Number.isFinite(value) || Number(value) <= 0))) {
      throw new Error('Configuração BLE inválida.');
    }
    this.now = options.now ?? (() => performance.now());
    this.unixNow = options.unixNow ?? Date.now;
  }
  getSummary = () => this.summary;
  getSnapshot = (id: string) => this.sessions.get(id)?.live ?? null;
  getDiagnostic = (id: string) => this.sessions.get(id)?.diagnostic ?? null;
  currentTime = () => this.now();
  subscribe = (listener: () => void) => { this.summaryListeners.add(listener); return () => { this.summaryListeners.delete(listener); }; };
  private subscribeLane(map: Map<string, Set<() => void>>, id: string, listener: () => void) {
    const set = map.get(id) ?? new Set(); map.set(id, set); set.add(listener);
    return () => { set.delete(listener); if (!set.size) map.delete(id); };
  }
  subscribeLive = (id: string, listener: () => void) => this.subscribeLane(this.liveListeners, id, listener);
  subscribeDiagnostic = (id: string, listener: () => void) => this.subscribeLane(this.diagnosticListeners, id, listener);
  subscribeSamples(listener: (id: string, sample: SampleRecord) => void) {
    this.sampleListeners.add(listener); return () => { this.sampleListeners.delete(listener); };
  }
  history(id: string) { return this.sessions.get(id)?.history.snapshot() ?? []; }
  private emit(listeners?: Set<() => void>) { listeners?.forEach(fn => { try { fn(); } catch { /* isolate consumers */ } }); }
  private publish(patch: Partial<BleSummary> = {}) {
    this.summary = Object.freeze({ ...this.summary, ...patch,
      devices: Object.freeze([...this.discovered.values()]),
      sessions: Object.freeze([...this.sessions.values()].map(s => Object.freeze({ ...s.info }))) });
    this.emit(this.summaryListeners);
  }
  private snapshot(s: Session): DeviceSnapshot {
    return Object.freeze({ summary: Object.freeze({ ...s.info }), latest: s.latest,
      stats: Object.freeze({ ...s.stats, invalidReasons: Object.freeze({ ...s.stats.invalidReasons }) }),
      lastFreshAt: s.lastFreshAt, lastNotificationAt: s.lastNotificationAt, historySize: s.history.size });
  }
  private tick = () => {
    const now = this.now(), diagnostic = now - this.lastDiagnosticAt >= 200;
    for (const s of this.sessions.values()) {
      s.rate = s.rate.filter(t => now - t < 1000); s.stats.packetsPerSecond = s.rate.length;
      if (s.info.connection === 'connected' && s.info.telemetry === 'active' && s.lastFreshAt !== null && now - s.lastFreshAt > this.config.staleMs) {
        s.info.telemetry = 'stale'; this.publish();
      }
      s.live = this.snapshot(s); this.emit(this.liveListeners.get(s.info.id));
      const statusChanged = s.diagnostic.summary.connection !== s.info.connection || s.diagnostic.summary.telemetry !== s.info.telemetry;
      if (diagnostic || statusChanged) { s.diagnostic = s.live; this.emit(this.diagnosticListeners.get(s.info.id)); }
    }
    if (diagnostic) this.lastDiagnosticAt = now;
  };
  private async ready(interactive: boolean) {
    if (this.disposed) throw new Error('Serviço BLE encerrado.');
    if (!this.transportPromise) this.transportPromise = this.factory().then(transport => {
      if (this.disposed) { void transport.destroy(); throw new Error('Serviço BLE encerrado.'); }
      this.transport = transport;
      this.stateRemove = transport.onState(this.onState);
      this.heartbeat = setInterval(this.tick, this.config.uiMs);
      return transport;
    });
    const transport = await this.transportPromise;
    await transport.permissions(interactive);
    const state = await transport.state(); this.publish({ adapter: state });
    if (state !== 'PoweredOn') throw new Error(state === 'PoweredOff' ? 'Ative o Bluetooth no celular.' :
      state === 'Unauthorized' ? 'Permita Dispositivos próximos nas configurações do aplicativo.' : 'Bluetooth indisponível: ' + state);
    return transport;
  }
  private onState = (state: AdapterState) => {
    this.publish({ adapter: state });
    if (state === 'Unknown' || state === 'Resetting') return;
    if (state !== 'PoweredOn') {
      void this.stopScan();
      for (const s of this.sessions.values()) if (s.want) this.lost(s);
    } else if (this.foreground) {
      for (const s of this.sessions.values()) if (s.want && s.info.connection !== 'connected' && s.info.connection !== 'connecting') this.scheduleRetry(s);
    }
  };
  async scan(diagnostic = false) {
    await this.stopScan(); const generation = ++this.scanGeneration;
    this.discovered.clear(); this.publish({ scanning: true, diagnosticScan: diagnostic, error: null });
    try {
      const transport = await this.ready(true);
      if (generation !== this.scanGeneration || !this.foreground) return;
      await transport.scan(diagnostic ? null : [LUVIA_SERVICE_UUID], (error, device) => {
        if (generation !== this.scanGeneration || this.disposed) return;
        if (error) { this.publish({ error: errorText(error) }); void this.stopScan(); return; }
        if (device) { this.discovered.set(device.id, device); this.publish(); }
      });
      if (generation === this.scanGeneration) this.scanTimer = setTimeout(() => { void this.stopScan(); }, this.config.scanMs);
    } catch (error) {
      if (generation === this.scanGeneration) { this.publish({ scanning: false, error: errorText(error) }); }
    }
  }
  async stopScan() {
    this.scanGeneration++; clearTimeout(this.scanTimer);
    try { await this.transport?.stopScan(); } catch { /* scan already stopped */ }
    if (this.summary.scanning) this.publish({ scanning: false });
  }
  private newSession(device: BleDevice, hand: GloveSide): Session {
    const info: Mutable<SessionSummary> = { id: device.id, name: device.name, requestedHand: hand, assignedHand: hand,
      assignmentSource: 'manual', reportedHand: null, connection: 'disconnected', telemetry: 'none', mtu: null,
      error: null, errorCode: null, epoch: 0, reconnectAttempts: 0, batteryPercent: null, imuAvailable: null, flexCalibrated: null, calibration: null };
    const stats = emptyStats();
    const initial: DeviceSnapshot = { summary: { ...info }, latest: null, stats: { ...stats }, lastFreshAt: null, lastNotificationAt: null, historySize: 0 };
    const s: Session = { info, history: new CircularHistory<SampleRecord>(this.config.historyCapacity), continuity: initialContinuity(),
      latest: null, priorPacket: null, lastFreshAt: null, lastNotificationAt: null, freshInEpoch: false,
      generation: 0, want: false, rate: [], stats, removers: [], live: initial, diagnostic: initial };
    s.live = this.snapshot(s); s.diagnostic = s.live; return s;
  }
  async connect(device: BleDevice, hand: GloveSide) {
    const existing = this.sessions.get(device.id);
    if (existing?.want && ['connecting', 'connected', 'reconnecting'].includes(existing.info.connection)) return;
    const occupied = [...this.sessions.values()].filter(s => s.want && s.info.id !== device.id);
    if (occupied.length >= this.config.maxConnections || occupied.some(s => s.info.assignedHand === hand)) {
      this.publish({ error: 'Desconecte a luva atual antes de conectar outra a esta mão.' }); return;
    }
    const s = existing ?? this.newSession(device, hand); this.sessions.set(device.id, s);
    s.info.requestedHand = hand; s.info.assignedHand = hand; s.info.reconnectAttempts = 0; s.want = true;
    s.info.connection = 'connecting';
    await this.stopScan();
    if (!s.want || this.sessions.get(device.id) !== s) return;
    await this.open(s, false);
  }
  private current(s: Session, generation: number) { return !this.disposed && s.want && s.generation === generation && this.sessions.get(s.info.id) === s; }
  private clean(s: Session) {
    clearTimeout(s.firstTimer); clearTimeout(s.retryTimer);
    s.firstTimer = undefined; s.retryTimer = undefined;
    s.removers.splice(0).forEach(remove => { try { remove(); } catch { /* continue teardown */ } });
  }
  private async deadline<T>(operation: Promise<T>, ms: number, message: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { return await Promise.race([operation, new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); })]); }
    finally { clearTimeout(timer); }
  }
  private async open(s: Session, retry: boolean) {
    this.clean(s); const generation = ++s.generation;
    s.priorPacket = s.latest?.packet ?? null; s.continuity = initialContinuity(); s.freshInEpoch = false;
    s.info.epoch++; s.info.connection = retry ? 'reconnecting' : 'connecting';
    s.info.telemetry = 'none'; s.info.error = null; s.info.errorCode = null; s.info.mtu = null;
    this.publish();
    try {
      const transport = await this.ready(!retry);
      if (!this.current(s, generation)) return;
      let link = await this.deadline(transport.connect(s.info.id, this.config.connectMs), this.config.connectMs, 'Tempo de conexão BLE excedido.');
      if (!this.current(s, generation)) {
        if (!s.want || this.sessions.get(s.info.id) !== s) {
          try { await transport.disconnect(s.info.id); } catch { /* cancelled late connection */ }
        }
        return;
      }
      s.info.connection = 'connected'; s.info.name = link.name ?? s.info.name;
      s.removers.push(transport.onDisconnect(s.info.id, () => { if (this.current(s, generation)) this.lost(s); }));
      this.publish();
      if (transport.platform === 'android') {
        link = await this.deadline(transport.requestMtu(s.info.id, REQUESTED_MTU), this.config.discoveryMs, 'Negociação de MTU excedeu o tempo limite.');
      }
      if (!this.current(s, generation)) return;
      s.info.mtu = link.mtu;
      if ((transport.platform === 'android' && !Number.isFinite(link.mtu)) || (link.mtu !== null && link.mtu < MIN_ATT_MTU)) {
        await this.incompatible(s, 'mtu', 'MTU efetivo insuficiente: são necessários pelo menos 69 bytes.'); return;
      }
      const compatible = await this.deadline(transport.discover(s.info.id, LUVIA_SERVICE_UUID, LUVIA_TELEMETRY_UUID),
        this.config.discoveryMs, 'Descoberta GATT excedeu o tempo limite.');
      if (!this.current(s, generation)) return;
      if (!compatible) { await this.incompatible(s, 'gatt', 'Serviço/característica Luvia NOTIFY não encontrados.'); return; }
      s.info.telemetry = 'waiting'; this.publish();
      s.firstTimer = setTimeout(() => {
        if (this.current(s, generation) && !s.freshInEpoch && s.info.telemetry !== 'incompatible') {
          s.info.telemetry = 'timeout'; s.info.errorCode = 'first-packet-timeout';
          s.info.error = 'GATT conectado, mas nenhum pacote válido chegou no prazo. Tente reconectar.';
          this.publish(); this.tick();
        }
      }, this.config.firstValidPacketMs);
      s.removers.push(transport.monitor(s.info.id, LUVIA_SERVICE_UUID, LUVIA_TELEMETRY_UUID,
        'luvia:' + s.info.id + ':' + generation, (error, value) => {
          if (!this.current(s, generation)) return;
          if (error) { s.info.telemetry = 'stale'; s.info.error = 'Falha nas notificações: ' + errorText(error); this.publish(); return; }
          this.receive(s, value);
        }));
      this.tick();
    } catch (error) {
      if (!this.current(s, generation)) return;
      const failedGeneration = ++s.generation; this.clean(s);
      try { await this.transport?.disconnect(s.info.id); } catch { /* failed connection */ }
      if (s.generation !== failedGeneration || !s.want || this.sessions.get(s.info.id) !== s) return;
      s.info.connection = 'error'; s.info.telemetry = 'none'; s.info.errorCode = 'connection';
      s.info.error = errorText(error); this.publish(); this.tick();
      if (retry) this.scheduleRetry(s); else s.want = false;
    }
  }
  private receive(s: Session, raw: string | null) {
    const now = this.now(); s.lastNotificationAt = now; s.stats.notifications++;
    const decoded = decodeTelemetryBase64(raw);
    if (!decoded.ok) {
      s.stats.invalid++; s.stats.invalidReasons[decoded.code] = (s.stats.invalidReasons[decoded.code] ?? 0) + 1;
      if (decoded.code === 'version') {
        s.info.telemetry = 'incompatible'; s.info.errorCode = 'protocol-version'; s.info.error = decoded.message; this.publish();
      }
      return;
    }
    const packet = decoded.packet; s.stats.valid++; s.rate.push(now);
    const effectiveHand: GloveSide = packet.hand === 1 ? 'left' : packet.hand === 2 ? 'right' : s.info.requestedHand;
    if ([...this.sessions.values()].some(other => other !== s && other.want && other.info.assignedHand === effectiveHand)) {
      void this.incompatible(s, 'hand-conflict', 'Esta mão já pertence a outro dispositivo conectado.'); return;
    }
    const continuity = assessContinuity(s.continuity, packet); s.continuity = continuity.state;
    s.stats.estimatedMissing += continuity.missing;
    if (continuity.kind === 'duplicate') s.stats.duplicates++;
    if (continuity.kind === 'out-of-order') s.stats.outOfOrder++;
    if (continuity.kind === 'restart' || continuity.kind === 'first' && rebootAcrossConnection(s.priorPacket, packet)) s.stats.restarts++;
    const source = packet.hand === 0 ? 'manual' : 'firmware';
    const sample: SampleRecord = Object.freeze({ packet, rawBase64: raw!, receivedAtUnixMs: this.unixNow(),
      receivedAtMonotonicMs: now, connectionEpoch: s.info.epoch, assignedHand: effectiveHand, assignmentSource: source, continuity: continuity.kind });
    s.history.push(sample);
    // Consumers receive every decoded notification, with continuity tags (including duplicates).
    this.sampleListeners.forEach(fn => { try { fn(s.info.id, sample); } catch { /* isolate acquisition */ } });
    if (!continuity.fresh) return;
    const previousMetadata = JSON.stringify([s.info.assignedHand, s.info.reportedHand, s.info.assignmentSource, s.info.batteryPercent, s.info.imuAvailable, s.info.flexCalibrated, s.info.calibration]);
    s.latest = sample; s.lastFreshAt = now; s.freshInEpoch = true; clearTimeout(s.firstTimer);
    s.info.reportedHand = packet.hand; s.info.assignedHand = effectiveHand; s.info.assignmentSource = source;
    s.info.batteryPercent = packet.batteryPercent; s.info.imuAvailable = packet.flags.bnoAvailable;
    s.info.flexCalibrated = packet.flags.allFlexCalibrated; s.info.calibration = packet.calibration;
    const stateChanged = s.info.telemetry !== 'active';
    s.info.telemetry = 'active'; s.info.error = null; s.info.errorCode = null;
    if (stateChanged || previousMetadata !== JSON.stringify([s.info.assignedHand, s.info.reportedHand, s.info.assignmentSource, s.info.batteryPercent, s.info.imuAvailable, s.info.flexCalibrated, s.info.calibration])) this.publish();
  }
  private async incompatible(s: Session, code: string, message: string) {
    s.want = false; s.generation++; this.clean(s);
    s.info.connection = 'incompatible'; s.info.telemetry = 'incompatible'; s.info.errorCode = code; s.info.error = message;
    this.publish(); this.tick();
    try { await this.transport?.disconnect(s.info.id); } catch { /* incompatibility already visible */ }
  }
  private lost(s: Session) {
    s.generation++; this.clean(s); s.info.connection = 'disconnected'; s.info.telemetry = 'stale';
    s.info.error = 'Conexão BLE interrompida.'; this.publish(); this.tick(); this.scheduleRetry(s);
  }
  private scheduleRetry(s: Session) {
    if (!s.want || !this.foreground || this.summary.adapter !== 'PoweredOn' || s.retryTimer || this.disposed) return;
    const delay = this.config.reconnectDelaysMs[s.info.reconnectAttempts];
    if (delay === undefined) { s.info.connection = 'error'; s.info.error = 'Reconexão automática encerrada. Tente novamente.'; this.publish(); return; }
    s.info.connection = 'reconnecting'; this.publish();
    s.retryTimer = setTimeout(() => { s.retryTimer = undefined; s.info.reconnectAttempts++; void this.open(s, true); }, delay);
  }
  async disconnect(id: string) {
    const s = this.sessions.get(id); if (!s) return;
    s.want = false; s.generation++; this.clean(s); s.info.connection = 'disconnected'; s.info.telemetry = 'none'; s.info.error = null; s.info.errorCode = null;
    this.publish(); this.tick();
    try { await this.transport?.disconnect(id); } catch (error) { s.info.error = 'Falha ao liberar BLE: ' + errorText(error); this.publish(); }
  }
  async retry(id: string) {
    const s = this.sessions.get(id); if (!s) return;
    await this.disconnect(id);
    await this.connect({ id, name: s.info.name, rssi: null, serviceUUIDs: [] }, s.info.requestedHand);
  }
  setForeground(active: boolean) {
    this.foreground = active;
    if (!active) {
      void this.stopScan(); for (const s of this.sessions.values()) { clearTimeout(s.retryTimer); s.retryTimer = undefined; }
      for (const s of this.sessions.values()) if (s.info.connection === 'reconnecting') {
        s.generation++; this.clean(s); s.info.connection = 'disconnected';
        void this.transport?.disconnect(s.info.id).catch(() => {});
      }
      this.publish();
    } else {
      for (const s of this.sessions.values()) if (s.want && s.info.connection !== 'connected' && s.info.connection !== 'connecting') this.scheduleRetry(s);
      if (this.transport) void this.transport.state().then(this.onState).catch(() => {});
    }
  }
  async reset() {
    const ids = [...this.sessions.keys()];
    for (const s of this.sessions.values()) { s.want = false; s.generation++; this.clean(s); }
    this.sessions.clear(); this.discovered.clear(); this.publish({ error: null }); this.tick();
    this.liveListeners.forEach(listeners => this.emit(listeners)); this.diagnosticListeners.forEach(listeners => this.emit(listeners));
    await this.stopScan();
    await Promise.all(ids.map(id => this.transport?.disconnect(id).catch(() => {})));
  }
  async destroy() {
    if (this.disposed) return;
    this.disposed = true;
    await this.reset(); clearInterval(this.heartbeat); this.stateRemove?.();
    await this.transport?.destroy();
    this.summaryListeners.clear(); this.liveListeners.clear(); this.diagnosticListeners.clear(); this.sampleListeners.clear();
  }
}
