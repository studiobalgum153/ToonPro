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

const PW_HASH = 'd5c15c7b2384dafa9aa25f291a507f9bf123ce6c7ed512796df18041b10815fa';
const KEY_HASH = 'ceea9d31b0dd7daf9a4a084cda17f6b68b647d8967f549c19107337febf442af';

// 비밀번호 또는 키파일 내용 중 하나가 맞으면 통과합니다.
export async function verifyAdminPassword(password: string) {
  return (await matchesAdminPassword(password, PW_HASH)) || matchesAdminPassword(password, KEY_HASH);
}
