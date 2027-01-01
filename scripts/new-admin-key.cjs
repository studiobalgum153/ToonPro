// 관제실 비밀번호와 키파일을 새로 만듭니다.  사용법: node scripts/new-admin-key.cjs
// 비밀번호를 비우고 Enter를 누르면 자동으로 만들어 줍니다.
const crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path');
const root = path.join(__dirname, '..');
const hash = (s) => crypto.scryptSync(s, 'toonpro-admin', 32).toString('hex');
const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout });
rl.question('새 비밀번호(8자 이상, 비우면 자동): ', (input) => {
  rl.close();
  const password = input || crypto.randomBytes(12).toString('base64url');
  if (password.length < 8) return console.error('8자 이상이어야 합니다. 바뀐 것은 없습니다.');
  const key = 'TPADMIN1.' + crypto.randomBytes(32).toString('base64url');
  const files = ['electron/admin.cjs', 'src/lib/admin-password.server.ts'].map((f) => {
    const p = path.join(root, f), old = fs.readFileSync(p, 'utf8');
    if (!/PW_HASH = '[0-9a-f]{64}'/.test(old) || !/KEY_HASH = '[0-9a-f]{64}'/.test(old)) throw new Error('해시 위치를 찾지 못했습니다: ' + f);
    return [p, old.replace(/PW_HASH = '[0-9a-f]{64}'/, `PW_HASH = '${hash(password)}'`).replace(/KEY_HASH = '[0-9a-f]{64}'/, `KEY_HASH = '${hash(key)}'`)];
  });
  const keyPath = path.join(os.homedir(), 'toonpro-admin.key');
  fs.writeFileSync(keyPath, key);
  for (const [p, text] of files) fs.writeFileSync(p, text);
  console.log((input ? '' : '새 비밀번호: ' + password + '\n') + '키파일: ' + keyPath + '\n웹은 다시 배포, PC 프로그램은 다시 빌드해야 적용됩니다.');
});
