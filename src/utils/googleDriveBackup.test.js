/**
 * Web Drive backup file: reads every version the mobile app writes, and
 * never merges an old backup without a password.
 *
 *   npx jest src/utils/googleDriveBackup.test.js
 */
import nodeCrypto from 'node:crypto';
import {
  BACKUP_ERROR_CODES,
  backupWalletsToDrive,
  decryptBackup,
  encryptData,
  isLegacyBackup,
  isPasswordBackup,
} from 'utils/googleDriveBackup';

const SECRET = 'test-app-secret';

// Builds a backup the way each app version writes it (mobile byte layout:
// salt, nonce, ciphertext, tag).
const makeBackup = (prefix, data, password, rounds) => {
  const salt = nodeCrypto.randomBytes(16);
  const nonce = nodeCrypto.randomBytes(12);
  const material = password ? `${password}\x00${SECRET}` : SECRET;
  const key = nodeCrypto.pbkdf2Sync(material, salt, rounds, 32, 'sha256');
  const cipher = nodeCrypto.createCipheriv('aes-256-gcm', key, nonce);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(data), 'utf8'),
    cipher.final(),
  ]);
  return (
    prefix +
    Buffer.concat([salt, nonce, encrypted, cipher.getAuthTag()]).toString(
      'base64',
    )
  );
};

const DATA = {wallets: [{clientId: 'w1', phrase: 'p1'}], version: 2};

// The server routes the client calls, backed by one in-memory file.
let stored;
let uploads;
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {'Content-Type': 'application/json'},
  });

beforeEach(() => {
  stored = null;
  uploads = [];
  jest.spyOn(console, 'error').mockImplementation(() => {});
  global.fetch = jest.fn(async (url, options = {}) => {
    if (url === '/api/drive/backup/key') {
      return json({secret: SECRET});
    }
    if (url === '/api/drive/restore') {
      return stored ? json({fileContent: stored}) : json({}, 404);
    }
    if (url === '/api/drive/backup' && options.method === 'POST') {
      const {fileContent} = JSON.parse(options.body);
      uploads.push(fileContent);
      stored = fileContent;
      return json({success: true});
    }
    return json({}, 500);
  });
});
afterEach(() => {
  delete global.fetch;
  jest.restoreAllMocks();
});

const fileWith = ciphertext => {
  stored = JSON.stringify({data: ciphertext, version: 2});
};

describe('reading backups', () => {
  it('reads v1 without a password, v2 and v3 with it', async () => {
    await expect(
      decryptBackup(makeBackup('v1-gcm:', DATA, null, 100000)),
    ).resolves.toEqual(DATA);
    await expect(
      decryptBackup(makeBackup('v2-gcm:', DATA, 'pw', 100000), 'pw'),
    ).resolves.toEqual(DATA);
    await expect(
      decryptBackup(makeBackup('v3-gcm:', DATA, 'pw', 600000), 'pw'),
    ).resolves.toEqual(DATA);
  });

  it('asks for the password of a v3 backup and refuses a wrong one', async () => {
    const v3 = makeBackup('v3-gcm:', DATA, 'pw', 600000);
    await expect(decryptBackup(v3)).rejects.toMatchObject({
      code: BACKUP_ERROR_CODES.PASSWORD_REQUIRED,
    });
    await expect(decryptBackup(v3, 'nope')).rejects.toMatchObject({
      code: BACKUP_ERROR_CODES.WRONG_PASSWORD,
    });
  });

  it('still writes v2, which the mobile layout reads', async () => {
    const written = await encryptData(DATA, 'pw');
    expect(written.startsWith('v2-gcm:')).toBe(true);
    await expect(decryptBackup(written, 'pw')).resolves.toEqual(DATA);
  });

  it('tells the kinds apart', () => {
    const v1 = makeBackup('v1-gcm:', DATA, null, 100000);
    const v3 = makeBackup('v3-gcm:', DATA, 'pw', 600000);
    expect([isLegacyBackup(v1), isLegacyBackup(v3)]).toEqual([true, false]);
    expect([isPasswordBackup(v1), isPasswordBackup(v3)]).toEqual([false, true]);
  });
});

describe('writing backups', () => {
  const payload = {wallets: [{clientId: 'w2', phrase: 'p2'}]};

  it('merges a backup with the same password', async () => {
    fileWith(makeBackup('v2-gcm:', DATA, 'pw', 100000));
    await backupWalletsToDrive(payload, 'pw');
    const {data} = JSON.parse(stored);
    const merged = await decryptBackup(data, 'pw');
    expect(merged.wallets.map(w => w.clientId)).toEqual(['w1', 'w2']);
  });

  it('never merges an old backup without a password', async () => {
    fileWith(makeBackup('v1-gcm:', DATA, null, 100000));
    await expect(backupWalletsToDrive(payload, 'pw')).rejects.toMatchObject({
      code: BACKUP_ERROR_CODES.LEGACY_BACKUP_EXISTS,
    });
    expect(uploads).toHaveLength(0);

    await backupWalletsToDrive(payload, 'pw', {replaceLegacy: true});
    const {data} = JSON.parse(stored);
    expect(isLegacyBackup(data)).toBe(false);
    const written = await decryptBackup(data, 'pw');
    expect(written.wallets.map(w => w.clientId)).toEqual(['w2']);
  });
});
