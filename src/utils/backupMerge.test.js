import {mergeBackupWallets} from './backupMerge';

const wallet = (clientId, walletName, extra = {}) => ({
  clientId,
  walletName,
  chain_name: 'ethereum',
  phrase: `phrase of ${clientId || walletName}`,
  privateKey: '',
  coins: [],
  ...extra,
});

describe('mergeBackupWallets', () => {
  it('keeps two different wallets that share the default name', () => {
    const fromDeviceA = mergeBackupWallets([], [wallet('id-a', 'Main Wallet')]);
    const merged = mergeBackupWallets(fromDeviceA, [
      wallet('id-b', 'Main Wallet'),
    ]);

    expect(merged.map(w => w.clientId)).toEqual(['id-a', 'id-b']);
    expect(merged[0].phrase).toBe('phrase of id-a');
  });

  it('updates the same wallet backed up again after a rename', () => {
    const merged = mergeBackupWallets(
      [wallet('id-a', 'Main Wallet')],
      [wallet('id-a', 'Savings', {coins: [{chain_name: 'bitcoin'}]})],
    );

    expect(merged).toHaveLength(1);
    expect(merged[0].walletName).toBe('Savings');
    expect(merged[0].coins).toEqual([{chain_name: 'bitcoin'}]);
  });

  it('matches an older entry without a client ID by name, chain and key', () => {
    const phrase = 'phrase of id-a';
    const merged = mergeBackupWallets(
      [wallet('', 'Main Wallet', {phrase})],
      [wallet('id-a', 'Main Wallet')],
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].clientId).toBe('id-a');

    const byKey = {phrase: '', privateKey: '0x1'};
    expect(
      mergeBackupWallets(
        [wallet('', 'Main Wallet', byKey)],
        [wallet('id-k', 'Main Wallet', byKey)],
      ).map(w => w.clientId),
    ).toEqual(['id-k']);
  });

  it('keeps an older entry without a client ID that holds another key', () => {
    const merged = mergeBackupWallets(
      [
        wallet('', 'Main Wallet'),
        wallet('', 'Main Wallet', {phrase: '', privateKey: '0x1'}),
      ],
      [
        wallet('id-a', 'Main Wallet'),
        wallet('id-k', 'Main Wallet', {phrase: '', privateKey: '0x2'}),
      ],
    );
    expect(merged.map(w => w.phrase || w.privateKey)).toEqual([
      'phrase of Main Wallet',
      '0x1',
      'phrase of id-a',
      '0x2',
    ]);
  });

  it('prefers the exact client ID over an older entry with the same name', () => {
    const merged = mergeBackupWallets(
      [wallet('', 'Main Wallet'), wallet('id-a', 'Main Wallet')],
      [wallet('id-a', 'Main Wallet', {phrase: 'new phrase of id-a'})],
    );

    expect(merged).toHaveLength(2);
    expect(merged[0].phrase).toBe('phrase of Main Wallet');
    expect(merged[1].phrase).toBe('new phrase of id-a');
  });

  it('never lets an entry without a client ID replace one that has it', () => {
    const merged = mergeBackupWallets(
      [wallet('id-a', 'Main Wallet')],
      [wallet('', 'Main Wallet')],
    );

    expect(merged.map(w => w.clientId)).toEqual(['id-a', '']);
    expect(merged[0].phrase).toBe('phrase of id-a');
  });

  it('keeps two wallets with the same name in one backup', () => {
    const merged = mergeBackupWallets(
      [],
      [wallet('id-a', 'Main Wallet'), wallet('id-b', 'Main Wallet')],
    );

    expect(merged.map(w => w.clientId)).toEqual(['id-a', 'id-b']);
  });

  it('does not change the existing list', () => {
    const existing = [wallet('id-a', 'Main Wallet')];
    const snapshot = JSON.parse(JSON.stringify(existing));

    mergeBackupWallets(existing, [wallet('id-a', 'Savings')]);

    expect(existing).toEqual(snapshot);
  });

  it('refuses a wallet without phrase and private key', () => {
    const good = [wallet('id-a', 'Main Wallet')];
    expect(() =>
      mergeBackupWallets(good, [wallet('id-a', 'Main Wallet', {phrase: ''})]),
    ).toThrow(/keys of "Main Wallet" are not available/);
    expect(good[0].phrase).toBe('phrase of id-a');
  });

  it('accepts a wallet imported by its private key', () => {
    const merged = mergeBackupWallets(
      [],
      [wallet('id-a', 'Imported', {phrase: '', privateKey: 'key'})],
    );
    expect(merged).toHaveLength(1);
  });
});
