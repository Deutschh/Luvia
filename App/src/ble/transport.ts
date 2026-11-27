// TypeScript/server fallback. Metro selects transport.native.ts on Android/iOS.
export { createTransport } from './transport.web';
