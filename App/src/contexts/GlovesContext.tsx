import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { GloveBleService } from '../ble/bleService';
import { createTransport } from '../ble/transport';
import { useAuth } from './AuthContext';
const GlovesContext = createContext<GloveBleService | null>(null);
export function GlovesProvider({ children }: { children: ReactNode }) {
  const service = useMemo(() => new GloveBleService(createTransport), []);
  const { user } = useAuth();
  const previousUser = useRef(user?.id);
  const teardown = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (!user?.id || previousUser.current !== user.id) void service.reset();
    previousUser.current = user?.id;
  }, [service, user?.id]);
  useEffect(() => {
    clearTimeout(teardown.current);
    service.setForeground(AppState.currentState === 'active');
    const listener = AppState.addEventListener('change', state => service.setForeground(state === 'active'));
    return () => { listener.remove(); teardown.current = setTimeout(() => { void service.destroy(); }, 0); };
  }, [service]);
  return <GlovesContext.Provider value={service}>{children}</GlovesContext.Provider>;
}
export function useGlovesService() {
  const service = useContext(GlovesContext);
  if (!service) throw new Error('GlovesProvider ausente.');
  return service;
}
