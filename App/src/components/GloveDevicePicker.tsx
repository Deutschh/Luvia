import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useGloves } from '../hooks/useGloves';
import { useGlovesService } from '../contexts/GlovesContext';
import type { GloveSide } from '../types/glove';

export function GloveDevicePicker({ initialHand, onClose }: { initialHand: GloveSide; onClose: () => void }) {
  const service = useGlovesService(), summary = useGloves();
  const [hand, setHand] = useState(initialHand);
  useEffect(() => { void service.scan(); return () => { void service.stopScan(); }; }, [service]);
  return <Modal animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={styles.page}>
      <View style={styles.heading}>
        <Text style={styles.title}>Procurar luvas</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Fechar busca" onPress={onClose} style={styles.close}>
          <Feather name="x" size={24} color="#0A6DFF" />
        </TouchableOpacity>
      </View>
      <Text style={styles.text}>Mão para o protótipo sem identificação. Uma identificação enviada pelo firmware tem prioridade.</Text>
      <View style={styles.row}>{(['left', 'right'] as const).map(side =>
        <TouchableOpacity key={side} accessibilityRole="button" accessibilityState={{ selected: hand === side }}
          style={[styles.choice, hand === side && styles.selected]} onPress={() => setHand(side)}>
          <Text style={styles.link}>{side === 'left' ? 'Esquerda' : 'Direita'}</Text>
        </TouchableOpacity>)}</View>
      <View style={styles.row}>
        <Text style={styles.text}>Bluetooth: {summary.adapter}</Text>
        {summary.scanning && <ActivityIndicator color="#0A6DFF" />}
      </View>
      <Text style={styles.text}>{summary.diagnosticScan ? 'Busca diagnóstica: todos os dispositivos BLE próximos.' : 'Busca pelo serviço Luvia.'}</Text>
      <Text style={styles.text}>A compatibilidade será verificada pelo serviço e pela característica após conectar. Feche a conexão do nRF Connect antes do teste.</Text>
      {summary.error && <Text accessibilityRole="alert" style={styles.error}>{summary.error}</Text>}
      <ScrollView style={styles.list} contentContainerStyle={{ gap: 10 }}>
        {!summary.devices.length && <Text style={styles.text}>{summary.scanning ? 'Procurando dispositivos…' : 'Nenhum dispositivo encontrado. Tente a busca sem filtro.'}</Text>}
        {summary.devices.map(device => <TouchableOpacity key={device.id} accessibilityRole="button" style={styles.device}
          onPress={() => { onClose(); void service.connect(device, hand); }}>
          <Text style={styles.name}>{device.name || 'Dispositivo sem nome'}</Text>
          <Text selectable style={styles.text}>{device.id}</Text>
          <Text style={styles.text}>RSSI: {device.rssi ?? '—'} · Toque para conectar</Text>
        </TouchableOpacity>)}
      </ScrollView>
      <TouchableOpacity accessibilityRole="button" style={styles.choice} onPress={() => { void service.scan(); }}>
        <Text style={styles.link}>Buscar pelo serviço Luvia</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" style={styles.choice} onPress={() => { void service.scan(true); }}>
        <Text style={styles.link}>Busca diagnóstica sem filtro</Text>
      </TouchableOpacity>
      {summary.scanning && <TouchableOpacity accessibilityRole="button" style={styles.choice} onPress={() => { void service.stopScan(); }}>
        <Text style={styles.link}>Parar busca</Text>
      </TouchableOpacity>}
    </SafeAreaView>
  </Modal>;
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F7F9FD', padding: 24, gap: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: 'PoppinsM', fontSize: 24, color: '#111827' },
  close: { padding: 10 }, row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { fontFamily: 'Poppins', fontSize: 12, lineHeight: 18, color: '#64748B', flexShrink: 1 },
  link: { fontFamily: 'PoppinsM', fontSize: 12, color: '#0A6DFF', textAlign: 'center' },
  choice: { padding: 14, borderRadius: 22, borderWidth: 1, borderColor: '#BBD3F8', backgroundColor: '#FFFFFF' },
  selected: { backgroundColor: '#E8F1FF', borderColor: '#0A6DFF' },
  list: { flex: 1 }, device: { padding: 16, borderRadius: 18, borderWidth: 1, borderColor: '#DDE6F3', backgroundColor: '#FFFFFF', gap: 4 },
  name: { fontFamily: 'PoppinsM', fontSize: 14, color: '#111827' },
  error: { fontFamily: 'Poppins', fontSize: 12, color: '#B91C1C' },
});
