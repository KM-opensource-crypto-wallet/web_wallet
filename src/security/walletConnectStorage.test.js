/**
 * WalletConnect's sealed storage on web, with fake-indexeddb.
 *   npx jest src/security/walletConnectStorage.test.js
 */
import 'fake-indexeddb/auto';
import {IDBFactory} from 'fake-indexeddb';
import {
  __resetWalletConnectStorageForTests,
  openWalletConnectStorage,
} from 'security/walletConnectStorage';
import {
  __resetSealedForTests,
  enableSealedWrites,
  sealStorage,
  unsealStorage,
} from 'redux/storage/sealedStorage';
import {openKvDatabase} from 'redux/storage/idb';
import {sealedKv, stateDatabase} from 'redux/storage/stateDb';
import {resetBootstrap} from 'redux/storage/bootstrap';
import {WALLET_CONNECT_DB_NAME} from 'redux/storage/wipe';

jest.mock('services/logger', () => ({
  addBreadcrumb: jest.fn(),
  captureError: jest.fn(),
  logger: {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));
jest.mock('utils/localStorageData', () => ({
  clearWalletConnectStorageCache: jest.fn(async () => {}),
}));

global.window = global.window || {};

const SESSION_KEY = 'wc@2:client:0.3//session';
const KEY = new Uint8Array(32).fill(7);

const oldDatabase = () =>
  openKvDatabase(WALLET_CONNECT_DB_NAME, ['keyvaluestorage']);
const unlock = () => {
  unsealStorage(KEY);
  enableSealedWrites();
};
// A page load: everything in memory is gone, the databases stay.
const reload = async () => {
  await stateDatabase.close();
  resetBootstrap();
  __resetSealedForTests();
  __resetWalletConnectStorageForTests();
  unlock();
  return openWalletConnectStorage();
};
const settle = () => new Promise(resolve => setTimeout(resolve, 50));

beforeEach(async () => {
  await stateDatabase.close();
  global.indexedDB = new IDBFactory();
  resetBootstrap();
  __resetSealedForTests();
  __resetWalletConnectStorageForTests();
  unlock();
});

describe('web WalletConnect storage', () => {
  it('moves the entries of the old database, sealed, and empties it', async () => {
    const old = oldDatabase();
    const entries = old.store('keyvaluestorage');
    // As @walletconnect/keyvaluestorage writes it: '//' becomes ':'.
    await entries.set('wc@2:client:0.3:session', '[{"topic":"t1"}]');
    await old.close();

    const storage = await openWalletConnectStorage();
    expect(await storage.getItem(SESSION_KEY)).toEqual([{topic: 't1'}]);
    expect(await entries.keys()).toEqual([]);
    const sealedKey = (await sealedKv.keys()).find(key => key.includes('wc@2'));
    expect(JSON.stringify(await sealedKv.get(sealedKey))).not.toContain('t1');
    await old.close();

    const next = await reload();
    expect(await next.getItem(SESSION_KEY)).toEqual([{topic: 't1'}]);
  });

  it('keeps writes made while locked and saves the newest at the next unlock', async () => {
    const storage = await openWalletConnectStorage();
    await storage.setItem(SESSION_KEY, ['a']);
    sealStorage();
    await storage.setItem(SESSION_KEY, ['b']);
    await storage.setItem(SESSION_KEY, ['c']);
    expect(await storage.getItem(SESSION_KEY)).toEqual(['c']);

    unlock();
    await settle();
    const next = await reload();
    expect(await next.getItem(SESSION_KEY)).toEqual(['c']);
  });

  it('saves quick writes of one entry in order', async () => {
    const storage = await openWalletConnectStorage();
    await Promise.all(
      [1, 2, 3, 4, 5].map(n => storage.setItem(SESSION_KEY, [n])),
    );
    const next = await reload();
    expect(await next.getItem(SESSION_KEY)).toEqual([5]);
  });

  it('removes an entry, also while locked', async () => {
    const storage = await openWalletConnectStorage();
    await storage.setItem(SESSION_KEY, ['a']);
    sealStorage();
    await storage.removeItem(SESSION_KEY);
    expect(await storage.getItem(SESSION_KEY)).toBeUndefined();
    expect(await storage.getKeys()).toEqual([]);

    unlock();
    await settle();
    const next = await reload();
    expect(await next.getItem(SESSION_KEY)).toBeUndefined();
  });

  it('leaves the old database in use when the wallet is locked', async () => {
    const old = oldDatabase();
    await old
      .store('keyvaluestorage')
      .set('wc@2:client:0.3:session', '[{"topic":"t1"}]');
    unsealStorage(KEY);
    sealStorage();
    expect(await openWalletConnectStorage()).toBeUndefined();
    expect(await old.store('keyvaluestorage').keys()).toHaveLength(1);
    await old.close();
  });

  it('keeps the moved entries when opened while locked', async () => {
    const storage = await openWalletConnectStorage();
    await storage.setItem(SESSION_KEY, ['a']);
    sealStorage();
    expect(await openWalletConnectStorage()).toBeUndefined();

    unlock();
    await settle();
    const next = await reload();
    expect(await next.getItem(SESSION_KEY)).toEqual(['a']);
  });
});
