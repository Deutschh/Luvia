import { useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppBottomNavigation, useBottomNavigationContentInset } from '../components/AppBottomNavigation';
import { AppGlassCard } from '../components/AppGlassCard';
import { GloveDevicePicker } from '../components/GloveDevicePicker';
import { GloveDiagnostics } from '../components/GloveDiagnostics';
import { useGloveTelemetry, useGloves } from '../hooks/useGloves';
import { useGlovesService } from '../contexts/GlovesContext';
import { sessionLabel } from '../ble/bleService';
import { FINGER_NAMES } from '../ble/protocol';

const BLUE = '#0A6DFF';
const TEXT = '#111827';
const MUTED = '#64748B';
const BACKGROUND = '#F7F9FD';
const WHITE = '#FFFFFF';
const BORDER = '#DDE6F3';
const DISCONNECTED = '#EF4444';
const LUVAS = require('../../assets/images/Luvia/home/luvas.png');

type GloveSide = 'left' | 'right';

const GLOVES: readonly { side: GloveSide; label: string }[] = [
  { side: 'left', label: 'Luva Esquerda' },
  { side: 'right', label: 'Luva Direita' },
];

export default function GlovesScreen() {
  const bottomNavigationContentInset = useBottomNavigationContentInset();
  const { width } = useWindowDimensions();
  const [selectedSide, setSelectedSide] = useState<GloveSide>('left');
  const [showPicker, setShowPicker] = useState(false);
  const summary = useGloves(), service = useGlovesService();
  const gloves = GLOVES.map(glove => {
    const session = summary.sessions.find(s => s.assignedHand === glove.side && s.connection !== 'disconnected')
      ?? summary.sessions.find(s => s.assignedHand === glove.side);
    return { ...glove, session };
  });
  const selected = gloves.find(g => g.side === selectedSide)?.session;
  const connected = summary.sessions.filter(s => s.connection === 'connected').length;
  const stackGloveCards = width < 390;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar style="dark" />
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Luvas</Text>
          <Text style={styles.headerSubtitle}>Conexão, sensores e calibração</Text>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomNavigationContentInset }]}
          showsVerticalScrollIndicator={false}
        >
          <AppGlassCard style={styles.statusCard}>
            <View style={styles.statusIcon}>
              <Feather name="bluetooth" size={25} color={BLUE} />
            </View>
            <View style={styles.statusCopy}>
              <Text style={styles.sectionTitle}>{connected ? 'Luva conectada' : 'Aguardando conexão'}</Text>
              <Text style={styles.description}>
                {connected ? 'Dados reais do hardware. Consulte o estado da telemetria abaixo.' : 'Conecte sua luva para visualizar os sensores.'}
              </Text>
            </View>
            <View style={styles.offlinePill}>
              <View style={[styles.offlineDot, connected > 0 && { backgroundColor: BLUE }]} />
              <Text style={[styles.offlineText, connected > 0 && { color: BLUE }]}>{connected ? 'BLE' : 'Offline'}</Text>
            </View>
          </AppGlassCard>

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Minhas luvas</Text>
            <Text style={styles.sectionHint}>Estados independentes</Text>
          </View>

          <View style={styles.gloveGrid}>
            {gloves.map((glove) => (
              <AppGlassCard
                key={glove.side}
                style={[styles.gloveCard, stackGloveCards && styles.gloveCardStacked]}
              >
                <View style={styles.gloveHeading}>
                  <View style={styles.gloveIconCircle}>
                    <Image source={LUVAS} style={styles.gloveIcon} resizeMode="contain" />
                  </View>
                  <View style={styles.gloveHeadingCopy}>
                    <Text style={styles.gloveTitle}>{glove.label}</Text>
                    <View style={styles.disconnectedRow}>
                      <View style={[styles.offlineDot, glove.session?.connection === 'connected' && { backgroundColor: BLUE }]} />
                      <Text style={[styles.disconnectedText, glove.session?.connection === 'connected' && { color: BLUE }]}>
                        {sessionLabel(glove.session)}
                      </Text>
                    </View>
                  </View>
                </View>

                <View style={styles.metricsList}>
                  <MetricRow label="Estado" value={sessionLabel(glove.session)} />
                  <MetricRow label="Bateria" value={formatBattery(glove.session?.batteryPercent ?? null)} />
                  <MetricRow label="BNO055" value={formatAvailability(glove.session?.imuAvailable ?? null)} />
                  <MetricRow label="Flex calibrados" value={glove.session?.flexCalibrated == null ? '—' : glove.session.flexCalibrated ? 'Sim' : 'Não'} />
                </View>
                {glove.session?.error && <Text style={styles.connectionError}>{glove.session.error}</Text>}
                {glove.session && <View style={{ gap: 10 }}>
                  {['connected', 'connecting', 'reconnecting'].includes(glove.session.connection) &&
                    <TouchableOpacity accessibilityRole="button" onPress={() => { void service.disconnect(glove.session!.id); }}>
                      <Text style={styles.previewButtonText}>{glove.session.connection === 'connected' ? 'Desconectar' : 'Cancelar conexão'}</Text>
                    </TouchableOpacity>}
                  {!['connecting', 'reconnecting'].includes(glove.session.connection) &&
                    <TouchableOpacity accessibilityRole="button" onPress={() => { void service.retry(glove.session!.id); }}>
                      <Text style={styles.previewButtonText}>{glove.session.connection === 'connected' ? 'Reconectar' : 'Tentar novamente'}</Text>
                    </TouchableOpacity>}
                </View>}
              </AppGlassCard>
            ))}
          </View>

          <View style={styles.connectionSection}>
            <TouchableOpacity
              style={[styles.disabledButton, { backgroundColor: BLUE, borderColor: BLUE }]}
              onPress={() => setShowPicker(true)}
              accessibilityRole="button"
              accessibilityHint="Procura dispositivos próximos e permite conectar uma luva."
            >
              <Feather name="bluetooth" size={20} color={WHITE} />
              <Text style={[styles.disabledButtonText, { color: WHITE }]}>Procurar luvas próximas</Text>
            </TouchableOpacity>
            <Text style={styles.connectionHint}>
              Uma luva física nesta etapa · Bluetooth: {summary.adapter}
            </Text>
            {summary.error && <Text style={styles.connectionError}>{summary.error}</Text>}
          </View>

          <AppGlassCard style={styles.sectionCard}>
            <View style={styles.cardHeading}>
              <View style={styles.iconCircle}>
                <Feather name="activity" size={22} color={BLUE} />
              </View>
              <View style={styles.headingText}>
                <Text style={styles.sectionTitle}>Sensores de flexão</Text>
                <Text style={styles.description}>Selecione uma luva para visualizar seus dedos.</Text>
              </View>
            </View>

            <View style={styles.sideSelector}>
              <SideSelectorButton
                label="Esquerda"
                selected={selectedSide === 'left'}
                onPress={() => setSelectedSide('left')}
              />
              <SideSelectorButton
                label="Direita"
                selected={selectedSide === 'right'}
                onPress={() => setSelectedSide('right')}
              />
            </View>

            <FlexValues id={selected?.id} />
          </AppGlassCard>

          <GloveDiagnostics id={selected?.id} />

          <AppGlassCard style={styles.sectionCard}>
            <View style={styles.cardHeading}>
              <View style={styles.iconCircle}>
                <Feather name="target" size={22} color={BLUE} />
              </View>
              <View style={styles.headingText}>
                <Text style={styles.sectionTitle}>Calibração</Text>
                <Text style={styles.description}>{selected?.calibration
                  ? `BNO SYS/G/A/M: ${selected.calibration.system}/${selected.calibration.gyroscope}/${selected.calibration.accelerometer}/${selected.calibration.magnetometer} · Flex: ${selected.flexCalibrated ? 'calibrados' : 'não calibrados'}. Último pacote recebido.`
                  : 'Nenhum dado de calibração disponível.'}</Text>
              </View>
            </View>

            <View style={styles.noticeBox}>
              <Feather name="info" size={18} color={BLUE} />
              <Text style={styles.noticeText}>
                A próxima tela é apenas uma demonstração visual. Nenhum sensor será lido ou calibrado.
              </Text>
            </View>

            <TouchableOpacity
              style={styles.previewButton}
              activeOpacity={0.8}
              accessibilityRole="button"
              onPress={() => router.push('/calibration')}
            >
              <Text style={styles.previewButtonText}>Ver demonstração de calibração</Text>
              <Feather name="chevron-right" size={20} color={BLUE} />
            </TouchableOpacity>
          </AppGlassCard>
        </ScrollView>
      </View>

      <AppBottomNavigation activeRoute="gloves" />
      {showPicker && <GloveDevicePicker initialHand={selectedSide} onClose={() => setShowPicker(false)} />}
    </SafeAreaView>
  );
}

function FlexValues({ id }: { id: string | undefined }) {
  const snapshot = useGloveTelemetry(id), p = snapshot?.latest?.packet;
  return <View style={styles.sensorList}>
    {snapshot && snapshot.summary.telemetry !== 'active' && p && <Text style={styles.connectionHint}>Últimos valores recebidos · telemetria interrompida</Text>}
    {FINGER_NAMES.map((finger, i) => <View key={finger} style={styles.sensorRow}>
      <View style={styles.sensorNameRow}>
        <View style={[styles.neutralDot, p && snapshot?.summary.telemetry === 'active' && { backgroundColor: BLUE }]} />
        <Text style={styles.sensorName}>{finger}</Text>
      </View>
      <Text style={styles.sensorStatus}>{p ? `${p.flex[i]} / 1000 · ${(p.flex[i] / 10).toFixed(1)}%` : 'Aguardando dados'}</Text>
    </View>)}
  </View>;
}

function MetricRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metricRow}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

function SideSelectorButton({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.sideButton, selected && styles.sideButtonSelected]}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
    >
      <Text style={[styles.sideButtonText, selected && styles.sideButtonTextSelected]}>{label}</Text>
    </TouchableOpacity>
  );
}

function formatBattery(value: number | null) {
  return value === null ? '—' : `${value}%`;
}

function formatAvailability(value: boolean | null) {
  if (value === null) return '—';
  return value ? 'Disponível' : 'Indisponível';
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: BACKGROUND },
  container: { flex: 1 },
  header: { paddingTop: 18, paddingBottom: 14, paddingHorizontal: 24, backgroundColor: BACKGROUND },
  headerTitle: { fontSize: 28, fontFamily: 'PoppinsM', color: TEXT },
  headerSubtitle: { marginTop: 2, fontSize: 13, fontFamily: 'Poppins', color: MUTED },
  scroll: { flex: 1, overflow: 'hidden' },
  scrollContent: { paddingTop: 8, paddingHorizontal: 24, gap: 18 },
  statusCard: { padding: 18, flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusIcon: { width: 50, height: 50, borderRadius: 25, backgroundColor: '#E8F1FF', alignItems: 'center', justifyContent: 'center' },
  statusCopy: { flex: 1, gap: 2 },
  offlinePill: { minHeight: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: '#FFF1F2', flexDirection: 'row', alignItems: 'center', gap: 6 },
  offlineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: DISCONNECTED },
  offlineText: { fontSize: 11, fontFamily: 'PoppinsM', color: DISCONNECTED },
  sectionHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  sectionTitle: { flexShrink: 1, fontSize: 16, fontFamily: 'PoppinsM', color: TEXT },
  sectionHint: { flexShrink: 1, fontSize: 11, fontFamily: 'Poppins', color: MUTED },
  gloveGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  gloveCard: { width: '48%', flexGrow: 1, padding: 16, gap: 16 },
  gloveCardStacked: { width: '100%' },
  gloveHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  gloveIconCircle: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#E8F1FF', alignItems: 'center', justifyContent: 'center' },
  gloveIcon: { width: 23, height: 23, tintColor: BLUE },
  gloveHeadingCopy: { flex: 1, minWidth: 0, gap: 3 },
  gloveTitle: { fontSize: 14, fontFamily: 'PoppinsM', color: TEXT },
  disconnectedRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  disconnectedText: { flexShrink: 1, fontSize: 11, fontFamily: 'Poppins', color: DISCONNECTED },
  metricsList: { gap: 9 },
  metricRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  metricLabel: { flexShrink: 1, fontSize: 11, fontFamily: 'Poppins', color: MUTED },
  metricValue: { flexShrink: 1, fontSize: 11, fontFamily: 'PoppinsM', color: TEXT, textAlign: 'right' },
  connectionSection: { gap: 7 },
  disabledButton: { minHeight: 54, paddingHorizontal: 20, paddingVertical: 13, borderRadius: 27, borderWidth: 1, borderColor: BORDER, backgroundColor: '#EEF2F7', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  disabledButtonText: { flexShrink: 1, fontSize: 14, fontFamily: 'PoppinsM', color: '#94A3B8' },
  connectionHint: { fontSize: 11, lineHeight: 17, fontFamily: 'Poppins', color: MUTED, textAlign: 'center' },
  connectionError: { fontSize: 11, lineHeight: 17, fontFamily: 'Poppins', color: '#B91C1C' },
  sectionCard: { padding: 18, gap: 16 },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconCircle: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#E8F1FF', alignItems: 'center', justifyContent: 'center' },
  headingText: { flex: 1, gap: 2 },
  description: { flexShrink: 1, fontSize: 12, lineHeight: 18, fontFamily: 'Poppins', color: MUTED },
  sideSelector: { flexDirection: 'row', padding: 4, borderRadius: 22, backgroundColor: '#E9EEF6', gap: 4 },
  sideButton: { flex: 1, minHeight: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  sideButtonSelected: { backgroundColor: WHITE, borderWidth: 1, borderColor: '#D8E4F5' },
  sideButtonText: { fontSize: 12, fontFamily: 'PoppinsM', color: MUTED },
  sideButtonTextSelected: { color: BLUE },
  sensorList: { gap: 2 },
  sensorRow: { minHeight: 44, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: BORDER, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  sensorNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  neutralDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#CBD5E1' },
  sensorName: { fontSize: 13, fontFamily: 'PoppinsM', color: TEXT },
  sensorStatus: { flexShrink: 1, fontSize: 11, fontFamily: 'Poppins', color: MUTED, textAlign: 'right' },
  noticeBox: { padding: 14, borderRadius: 18, backgroundColor: '#EAF2FF', flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  noticeText: { flex: 1, fontSize: 12, lineHeight: 18, fontFamily: 'Poppins', color: '#38516F' },
  previewButton: { minHeight: 48, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 24, borderWidth: 1, borderColor: '#BBD3F8', backgroundColor: '#F7FAFF', flexDirection: 'row', alignItems: 'center', gap: 8 },
  previewButtonText: { flex: 1, fontSize: 13, fontFamily: 'PoppinsM', color: BLUE },
});
