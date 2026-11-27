import { beforeEach, afterEach, test, expect, jest } from '@jest/globals';
const React = require('react');
const { create, act } = require('react-test-renderer');
const { Text, TouchableOpacity } = require('react-native');
const { GloveBleService } = require('../bleService');
const { FakeTransport, device } = require('./fakeTransport');
const { packet } = require('./fixtures');
const { useGlovesService } = require('../../contexts/GlovesContext');
const GlovesScreen = require('../../app/gloves').default;
const { GloveDevicePicker } = require('../../components/GloveDevicePicker');
jest.mock('../../contexts/GlovesContext', () => ({ useGlovesService: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Feather: 'Feather' }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('../../components/AppBottomNavigation', () => ({ AppBottomNavigation: () => null, useBottomNavigationContentInset: () => 80 }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
global.IS_REACT_ACT_ENVIRONMENT = true;
let service, transport, screen;
beforeEach(() => {
  jest.useFakeTimers(); transport = new FakeTransport();
  service = new GloveBleService(async () => transport);
  useGlovesService.mockReturnValue(service);
});
afterEach(async () => { await act(async () => { screen?.unmount(); await service.destroy(); }); jest.useRealTimers(); });
const text = () => JSON.stringify(screen.toJSON());
const button = label => screen.root.findAllByType(TouchableOpacity)
  .find(node => node.findAllByType(Text).some(child => child.props.children === label));
test('Luvas renders unavailable values, then real Flex and expanded diagnostics without exceptions', async () => {
  await act(async () => { screen = create(React.createElement(GlovesScreen)); });
  expect(text()).toContain('Aguardando dados'); expect(text()).not.toContain('100%');
  await act(async () => { await service.connect(device('a'), 'left'); transport.send('a', packet());
    await jest.advanceTimersByTimeAsync(250); });
  expect(text()).toContain('Transmitindo'); expect(text()).toContain('250 / 1000');
  await act(async () => { button('Diagnóstico BLE').props.onPress(); });
  expect(text()).toContain('90.0000 / -45.0000 / 12.5000');
  expect(text()).toContain('1.2500 / -2.5000 / 0.0000');
  expect(text()).toContain('Indisponível');
  await act(async () => { await service.disconnect('a'); });
  expect(text()).toContain('Sem telemetria atual');
});
test('picker exposes service scan and unfiltered fallback, and cancels scan on close', async () => {
  await act(async () => { screen = create(React.createElement(GloveDevicePicker, { initialHand: 'left', onClose: jest.fn() })); });
  expect(transport.scanUuids).toHaveLength(1);
  await act(async () => { button('Busca diagnóstica sem filtro').props.onPress(); });
  expect(transport.scanUuids).toBeNull();
  await act(async () => { screen.unmount(); screen = null; });
  expect(service.getSummary().scanning).toBe(false);
});
