import { fromByteArray } from 'base64-js';
export const GOLDEN_HEX = '010004030201403020100000fa00f401ee02e8030000803f000000bf0000803e000000be0000a03f000020c0000000000000b442000034c2000048410003020003ff';
export const golden = () => Uint8Array.from(GOLDEN_HEX.match(/../g)!.map(s => parseInt(s, 16)));
export function packet(sequence = 1, uptime = 40, hand = 0) {
  const bytes = golden(), view = new DataView(bytes.buffer);
  view.setUint32(2, sequence, true); view.setUint32(6, uptime, true); bytes[1] = hand;
  return fromByteArray(bytes);
}
