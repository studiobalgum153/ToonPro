import { scryptAsync } from '@noble/hashes/scrypt.js';
import { hexToBytes } from '@noble/hashes/utils.js';

// Same scrypt parameters as electron/admin.cjs. This only unlocks the UI;
// control-room data still requires an authenticated administrator under RLS.
export async function matchesAdminPassword(password: string, expected: string) {
  const actual = await scryptAsync(password, 'toonpro-admin', { N: 16384, r: 8, p: 1, dkLen: 32 });
  const hash = hexToBytes(expected);
  let difference = actual.length ^ hash.length;
  for (let i = 0; i < actual.length; i++) difference |= (actual[i] ?? 0) ^ (hash[i] ?? 0);
  return difference === 0;
}

export function verifyAdminPassword(password: string) {
  return matchesAdminPassword(password, '553ca21a7913a11c848ac04c6e1b26cb4f49f23edf37dfa5b949351f6c003577');
}
