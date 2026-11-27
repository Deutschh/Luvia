import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { AppGlassCard } from './AppGlassCard';
import { useGloveTelemetry } from '../hooks/useGloves';
import { useGlovesService } from '../contexts/GlovesContext';
import { sessionLabel } from '../ble/bleService';
import { shareDiagnostics } from '../ble/shareDiagnostics';
import { FINGER_NAMES } from '../ble/protocol';

export function GloveDiagnostics({ id }: { id: string | undefined }) {
  const [expanded, setExpanded] = useState(false);
  return <AppGlassCard style={styles.card}>
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded }} style={styles.heading} onPress={() => setExpanded(!expanded)}>
      <Feather name="tool" color="#0A6DFF" size={19} />
      <Text style={styles.title}>Diagnóstico BLE</Text>
      <Feather name={expanded ? 'chevron-up' : 'chevron-down'} color="#0A6DFF" size={20} />
    </TouchableOpacity>
    {expanded && <DiagnosticValues id={id} />}
  </AppGlassCard>;
}
function DiagnosticValues({ id }: { id: string | undefined }) {
  const service = useGlovesService(), snapshot = useGloveTelemetry(id, true);
  const [exporting, setExporting] = useState(false), [message, setMessage] = useState<string | null>(null);
  if (!snapshot) return <Text style={styles.text}>Conecte uma luva para visualizar dados reais.</Text>;
  const { summary: s, latest, stats } = snapshot, p = latest?.packet;
  const vector = (values: readonly number[] | undefined) => values ? values.map(v => v.toFixed(4)).join(' / ') : '—';
  const age = snapshot.lastFreshAt === null ? '—' : ((service.currentTime() - snapshot.lastFreshAt) / 1000).toFixed(1) + ' s';
  const rows: [string, string][] = [
    ['Dispositivo', s.name || 'Sem nome'], ['Identificador BLE', s.id],
    ['Conexão', sessionLabel(s)], ['GATT / telemetria', s.connection + ' / ' + s.telemetry],
    ['MTU efetivo', s.mtu === null ? 'Não informado' : String(s.mtu)],
    ['Protocolo / tamanho validado', 'V1 / 66 bytes Little Endian'],
    ['Pacotes válidos/s', String(stats.packetsPerSecond)],
    ['Notificações / válidos', stats.notifications + ' / ' + stats.valid],
    ['Inválidos / perdas estimadas', stats.invalid + ' / ' + stats.estimatedMissing],
    ['Duplicados / fora de ordem', stats.duplicates + ' / ' + stats.outOfOrder],
    ['Reinícios detectados / época', stats.restarts + ' / ' + s.epoch],
    ['Sequência', p ? String(p.sequence) : '—'], ['Uptime (ms)', p ? String(p.uptimeMs) : '—'],
    ['Último pacote novo', age],
    ['Mão original / atribuída', (p ? String(p.hand) : '—') + ' / ' + s.assignedHand + ' (' + s.assignmentSource + ')'],
    ...FINGER_NAMES.map((name, i): [string, string] => [name, p ? p.flex[i] + ' / 1000 (' + (p.flex[i] / 10).toFixed(1) + '%)' : '—']),
    ['Quaternion W / X / Y / Z', vector(p && [p.quaternion.w, p.quaternion.x, p.quaternion.y, p.quaternion.z])],
    ['Aceleração linear (m/s²) X/Y/Z', vector(p && [p.linearAcceleration.x, p.linearAcceleration.y, p.linearAcceleration.z])],
    ['Giroscópio (°/s) X/Y/Z', vector(p && [p.gyroscope.x, p.gyroscope.y, p.gyroscope.z])],
    ['Calibração SYS / G / A / M', p ? [p.calibration.system, p.calibration.gyroscope, p.calibration.accelerometer, p.calibration.magnetometer].join(' / ') : '—'],
    ['Flags (byte original)', p ? '0x' + p.flags.raw.toString(16).padStart(2, '0') : '—'],
    ['BNO055 / Flex calibrados', p ? (p.flags.bnoAvailable ? 'Disponível' : 'Indisponível') + ' / ' + (p.flags.allFlexCalibrated ? 'Sim' : 'Não') : '—'],
    ['Bateria', p?.batteryPercent == null ? 'Indisponível' : p.batteryPercent + '%'],
    ['Histórico circular', snapshot.historySize + ' / ' + service.config.historyCapacity],
  ];
  async function exportHistory() {
    if (!id) return;
    setExporting(true); setMessage(null);
    try { await shareDiagnostics(service, id); setMessage('Compartilhamento encerrado. O destino é escolhido por você.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setExporting(false); }
  }
  return <View style={styles.values}>
    {s.telemetry !== 'active' && <Text style={styles.warning}>Sem telemetria atual. Valores abaixo, quando presentes, são os últimos recebidos.</Text>}
    {rows.map(([label, value]) => <View key={label} style={styles.valueRow}>
      <Text style={styles.text}>{label}</Text><Text selectable style={styles.value}>{value}</Text>
    </View>)}
    {Object.keys(stats.invalidReasons).length > 0 && <Text style={styles.warning}>Inválidos: {JSON.stringify(stats.invalidReasons)}</Text>}
    {s.error && <Text style={styles.warning}>{s.error}</Text>}
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: exporting || !snapshot.historySize }}
      disabled={exporting || !snapshot.historySize} style={styles.button} onPress={() => { void exportHistory(); }}>
      <Text style={styles.link}>{exporting ? 'Preparando…' : 'Exportar histórico local (JSON)'}</Text>
    </TouchableOpacity>
    <Text style={styles.text}>Amostras originais da janela circular. Nenhum envio automático a servidores.</Text>
    {message && <Text accessibilityLiveRegion="polite" style={styles.text}>{message}</Text>}
  </View>;
}
const styles = StyleSheet.create({
  card: { padding: 18, gap: 14 }, heading: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 },
  title: { flex: 1, fontFamily: 'PoppinsM', fontSize: 15, color: '#111827' },
  values: { gap: 9 }, valueRow: { gap: 2, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#DDE6F3' },
  text: { fontFamily: 'Poppins', fontSize: 11, lineHeight: 17, color: '#64748B' },
  value: { fontFamily: 'PoppinsM', fontSize: 12, color: '#111827' },
  warning: { fontFamily: 'Poppins', fontSize: 11, lineHeight: 17, color: '#B45309' },
  button: { minHeight: 46, borderRadius: 23, borderWidth: 1, borderColor: '#BBD3F8', padding: 12, justifyContent: 'center' },
  link: { fontFamily: 'PoppinsM', fontSize: 12, color: '#0A6DFF', textAlign: 'center' },
});
