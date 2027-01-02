/**
 * The web unlock ordering: sealed slices rehydrate from IndexedDB after the
 * vault opens, and the persistoid may only write again once that has landed.
 * `redux/store` is replaced by a small real redux-persist store over a stub
 * wallets slice so the test exercises persistReducer/REHYDRATE for real.
 */
import 'fake-indexeddb/auto';
import {IDBFactory} from 'fake-indexeddb';
import Aes from 'crypto-js/aes';
import {configureStore, createSlice} from '@reduxjs/toolkit';
import {persistReducer, persistStore} from 'redux-persist';
import * as vault from 'dok-wallet-blockchain-networks/security/vault';
import {createVaultSync} from 'dok-wallet-blockchain-networks/security/vaultSync';
import {authSlice} from 'dok-wallet-blockchain-networks/redux/auth/authSlice';
import {buildPersistEnvelope} from 'dok-wallet-blockchain-networks/redux/storage/legacyRootMigration';
import * as secureStore from 'security/secureStore';
import {
  SCHEMA_VERSION,
  STORAGE_KEYS,
  bootstrapStorage,
  resetBootstrap,
} from 'redux/storage/bootstrap';
import {
  consumeOrphanLegacyState,
  peekOrphanLegacyState,
} from 'redux/storage/migrateLegacyRoot';
import {__resumeDatabasesForTests} from 'redux/storage/idb';
import {plainKv, sealedKv, stateDatabase} from 'redux/storage/stateDb';
import {LEGACY_ROOT_KEY} from 'redux/storage/wipe';
import {
  __resetSealedForTests,
  getDroppedSealedWrites,
  isSealedReadable,
  isSealedWritable,
  listSealedKeys,
  readSealed,
  sealedStorage,
} from 'redux/storage/sealedStorage';

jest.mock('utils/toast', () => ({showToast: jest.fn()}));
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
jest.mock('security/wipeLock', () => ({
  isWipeRunning: jest.fn(async () => false),
}));
jest.mock('myWallet/lightningSessions', () => ({
  disconnectAllLightning: jest.fn(async () => {}),
  removeLightningStorage: jest.fn(async () => {}),
}));
// SWC-compiled ES exports are not configurable, so jest.spyOn cannot patch the
// vault namespace; a partial mock with a one-shot failure flag does the job.
jest.mock('dok-wallet-blockchain-networks/security/vault', () => {
  const actual = jest.requireActual(
    'dok-wallet-blockchain-networks/security/vault',
  );
  const control = {failNextRead: false};
  return {
    ...actual,
    __control: control,
    readSecrets: (...args) => {
      if (control.failNextRead) {
        control.failNextRead = false;
        return Promise.reject(new Error('vault read failed'));
      }
      return actual.readSecrets(...args);
    },
  };
});
jest.mock('dok-wallet-blockchain-networks/security/vaultCore', () => {
  const actual = jest.requireActual(
    'dok-wallet-blockchain-networks/security/vaultCore',
  );
  return {
    ...actual,
    wrapDek: (dek, password, options = {}) =>
      actual.wrapDek(dek, password, {iterations: 1000, ...options}),
  };
});
// The wallets slice pulls every chain in; the unlock flow only dispatches its
// action creators, so a stub with the same action types is enough.
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => {
  const {createSlice: cs} = jest.requireActual('@reduxjs/toolkit');
  const {hydrateWalletSecrets: hydrate, stripAllWalletsSecrets: stripAll} =
    jest.requireActual(
      'dok-wallet-blockchain-networks/redux/wallets/walletSecrets',
    );
  const slice = cs({
    name: 'wallets',
    initialState: {
      allWallets: [],
      currentWalletClientId: null,
      masterClientId: null,
    },
    reducers: {
      hydrateWalletSecrets: (state, {payload}) => {
        state.allWallets = hydrate(
          JSON.parse(JSON.stringify(state.allWallets)),
          payload,
        );
      },
      clearWalletSecrets: state => {
        state.allWallets = stripAll(
          JSON.parse(JSON.stringify(state.allWallets)),
        );
      },
      createIfNotExistsMasterClientId: state => {
        state.masterClientId = state.masterClientId || 'new-master';
      },
      resetCoinsToDefaultAddressForPrivacyMode: () => {},
      reassignCurrentWalletIfHidden: () => {},
      setWalletHideSettings: (state, {payload}) => {
        const {clientId, ...settings} = payload;
        const found = state.allWallets.find(w => w.clientId === clientId);
        found.hideSettings = {...settings, isHidden: true};
      },
      clearLastCoinScanData: (state, {payload}) => {
        state.allWallets.find(
          w => w.clientId === payload.clientId,
        ).lastCoinsScanTimestamp = null;
      },
      setWallets: (state, {payload}) => {
        state.allWallets = payload;
      },
      setCurrentWalletClientId: (state, {payload}) => {
        state.currentWalletClientId = payload;
      },
    },
  });
  return {
    walletsSlice: slice,
    ...slice.actions,
    repairWalletContracts: () => ({type: 'wallets/repairWalletContracts'}),
    RELOCK_OPTIONS: {MANUAL: 'MANUAL'},
  };
});
jest.mock('redux/store', () => {
  const {configureStore: cfg} = jest.requireActual('@reduxjs/toolkit');
  const {
    persistReducer: pr,
    persistStore: ps,
    combineReducers,
  } = jest.requireActual('redux-persist');
  const {combineReducers: cr} = jest.requireActual('redux');
  const {walletsSlice} = jest.requireMock(
    'dok-wallet-blockchain-networks/redux/wallets/walletsSlice',
  );
  const {authSlice: auth} = jest.requireActual(
    'dok-wallet-blockchain-networks/redux/auth/authSlice',
  );
  const {sealedStorage: sealed} = jest.requireActual(
    'redux/storage/sealedStorage',
  );
  const {createVaultSync: mkSync} = jest.requireActual(
    'dok-wallet-blockchain-networks/security/vaultSync',
  );
  const walletsConfig = {
    key: 'wallets',
    storage: sealed,
    version: 1,
    timeout: 0,
    throttle: 0,
  };
  const SEALED_PERSIST_CONFIGS = {wallets: walletsConfig};
  const vaultSync = mkSync();
  const store = cfg({
    reducer: cr({
      wallets: pr(walletsConfig, walletsSlice.reducer),
      auth: auth.reducer,
      coinSync: (state = {coinsWithBalance: []}, {type, payload}) =>
        type === 'test/coinSync' ? payload : state,
    }),
    middleware: gdm =>
      gdm({serializableCheck: false}).prepend(vaultSync.middleware),
  });
  const persistor = ps(store);
  return {store, persistor, vaultSync, SEALED_PERSIST_CONFIGS};
});

const HEX = i => `0x${String(i).padStart(2, '0').repeat(32)}`;
const MNEMONIC = 'abandon '.repeat(11) + 'about';
const wallet = {
  clientId: 'w1',
  walletName: 'Main',
  phrase: MNEMONIC,
  coins: [
    {
      chain_name: 'ethereum',
      symbol: 'ETH',
      address: '0xa0',
      privateKey: HEX(1),
    },
  ],
};
const strippedWallet = {
  ...wallet,
  phrase: undefined,
  coins: [{chain_name: 'ethereum', symbol: 'ETH', address: '0xa0'}],
};

global.window = global.window || {};

// Legacy localStorage blob (crypto-js AES per field, see migrateLegacyRoot).
const SECRET_KEY = 'test';
process.env.REDUX_WEB_KEY = SECRET_KEY;
const memoryStorage = () => {
  const map = new Map();
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key),
    clear: () => map.clear(),
  };
};
global.localStorage = memoryStorage();
const encryptField = value =>
  JSON.stringify(Aes.encrypt(JSON.stringify(value), SECRET_KEY).toString());
const legacyRoot = slices =>
  JSON.stringify({
    ...Object.fromEntries(
      Object.entries(slices).map(([k, v]) => [k, encryptField(v)]),
    ),
    _persist: encryptField({version: -1, rehydrated: true}),
  });

const waitFor = async (predicate, timeout = 3000) => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeout) {
      throw new Error('waitFor timed out');
    }
    await new Promise(r => setTimeout(r, 10));
  }
};

describe('web unlock flow', () => {
  beforeAll(async () => {
    await stateDatabase.close();
    await secureStore.close();
    global.indexedDB = new IDBFactory();
    resetBootstrap();
    __resetSealedForTests();
    vault.__resetForTests();
  });

  it('boot locked → sealed slice empty and writes dropped; unlock → rehydrated, then writes enabled', async () => {
    // Previous session: vault with the wallet's secrets, sealed wallets slice.
    await vault.createVault('pw');
    await vault.saveSecrets({
      v: 1,
      wallets: {
        w1: {
          phrase: MNEMONIC,
          coins: {ethereum_ETH: {privateKey: HEX(1)}},
          chainExisting: {},
          deriveKeys: {},
        },
      },
    });
    const stateKey = await vault.getStateKey();
    const {writeSealed} = require('redux/storage/sealedStorage');
    await writeSealed(
      'persist:wallets',
      buildPersistEnvelope({
        allWallets: [strippedWallet],
        currentWalletClientId: 'w1',
        masterClientId: 'master',
      }),
      stateKey,
    );
    vault.lock();
    __resetSealedForTests();

    // Fresh page load: the store module builds its persistor while locked.
    const {store, persistor} = require('redux/store');
    const {
      unlockWithPassword,
      __resetUnlockFlowForTests,
    } = require('security/unlockFlow');
    __resetUnlockFlowForTests();
    await waitFor(() => persistor.getState().bootstrapped);
    expect(store.getState().wallets.allWallets).toEqual([]);
    expect(isSealedReadable()).toBe(false);

    // redux-persist tries to persist the initial state; the adapter drops it.
    const {
      setWallets,
    } = require('dok-wallet-blockchain-networks/redux/wallets/walletsSlice');
    store.dispatch(setWallets([]));
    await persistor.flush();
    expect(getDroppedSealedWrites()).toBeGreaterThan(0);
    expect(await readSealed('persist:wallets', stateKey)).toContain('Main');

    await store.dispatch(unlockWithPassword('pw'));

    // Rehydrated from the sealed store and the vault.
    const live = store.getState().wallets;
    expect(live.currentWalletClientId).toBe('w1');
    expect(live.masterClientId).toBe('master');
    expect(live.allWallets[0].phrase).toBe(MNEMONIC);
    expect(live.allWallets[0].coins[0].privateKey).toBe(HEX(1));
    expect(store.getState().auth.isVaultUnlocked).toBe(true);
    expect(isSealedWritable()).toBe(true);

    // Writes now reach the sealed store, still without secrets... the stub
    // slice has no strip transform, so just check the write lands.
    store.dispatch(setWallets([{...wallet, walletName: 'Renamed'}]));
    await persistor.flush();
    expect(await readSealed('persist:wallets', stateKey)).toContain('Renamed');
  });

  it('wrong password leaves everything sealed', async () => {
    vault.lock();
    __resetSealedForTests();
    const {store} = require('redux/store');
    const {
      unlockWithPassword,
      __resetUnlockFlowForTests,
    } = require('security/unlockFlow');
    __resetUnlockFlowForTests();
    await expect(
      store.dispatch(unlockWithPassword('nope')),
    ).rejects.toMatchObject({
      code: 'invalid_password',
    });
    expect(isSealedReadable()).toBe(false);
    expect(isSealedWritable()).toBe(false);
  });

  it('refuses to finish unlocking when the vault has the keys of no wallet', async () => {
    vault.lock();
    __resetSealedForTests();
    const {store} = require('redux/store');
    const {
      unlockWithPassword,
      __resetUnlockFlowForTests,
    } = require('security/unlockFlow');
    const {
      setWallets,
    } = require('dok-wallet-blockchain-networks/redux/wallets/walletsSlice');
    // Vault holds nothing at all.
    const before = await vault.unlockWithPassword('pw');
    await vault.saveSecrets({v: 1, wallets: {}});
    const stateKey = await vault.getStateKey();
    const {writeSealed} = require('redux/storage/sealedStorage');
    await writeSealed(
      'persist:wallets',
      buildPersistEnvelope({
        allWallets: [
          strippedWallet,
          {clientId: 'w2', walletName: 'Ghost', coins: []},
        ],
      }),
      stateKey,
    );
    vault.lock();
    __resetSealedForTests();
    __resetUnlockFlowForTests();
    store.dispatch(setWallets([]));
    await expect(
      store.dispatch(unlockWithPassword('pw')),
    ).rejects.toMatchObject({
      code: 'missing_secrets',
      clientIds: ['w1', 'w2'],
    });
    // Nothing half-open is left behind: no keys in the store, the sealed
    // adapter closed again, the vault locked. The rehydrated (secret-free)
    // wallets themselves stay so the lock screen can still render them.
    expect(isSealedWritable()).toBe(false);
    expect(isSealedReadable()).toBe(false);
    expect(vault.isUnlocked()).toBe(false);
    expect(store.getState().auth.isVaultUnlocked).toBe(false);
    const after = store.getState().wallets.allWallets;
    expect(after.map(w => w.clientId)).toEqual(['w1', 'w2']);
    expect(after.some(w => w.phrase || w.coins?.some(c => c.privateKey))).toBe(
      false,
    );
    await vault.unlockWithPassword('pw');
    await vault.saveSecrets(before);
    vault.lock();
  });

  it('signs in and hides again a wallet whose hiding the saved list lost', async () => {
    vault.lock();
    __resetSealedForTests();
    const {store, vaultSync} = require('redux/store');
    const {
      unlockWithPassword,
      __resetUnlockFlowForTests,
    } = require('security/unlockFlow');
    const {
      setWallets,
    } = require('dok-wallet-blockchain-networks/redux/wallets/walletsSlice');
    const checkValues = {
      secretCodeHash: 'h',
      secretCodeSalt: 's',
      secretCodeIterations: 1000,
    };
    // Another tab hid w3: the vault has its sealed copy and its code's check
    // values. The list saved last is from a tab that still showed it.
    const before = await vault.unlockWithPassword('pw');
    await vault.saveSecrets({
      ...before,
      wallets: {...before.wallets, w3: {hideSettings: checkValues}},
      sealed: {w3: {wrap: {}, blob: {}}},
    });
    const {writeSealed} = require('redux/storage/sealedStorage');
    await writeSealed(
      'persist:wallets',
      buildPersistEnvelope({
        allWallets: [
          strippedWallet,
          {clientId: 'w3', walletName: 'Savings', coins: []},
        ],
      }),
      await vault.getStateKey(),
    );
    vault.lock();
    __resetSealedForTests();
    __resetUnlockFlowForTests();
    store.dispatch(setWallets([]));
    await store.dispatch(unlockWithPassword('pw'));

    expect(store.getState().auth.isVaultUnlocked).toBe(true);
    const [w1, w3] = store.getState().wallets.allWallets;
    expect(w1.phrase).toBe(MNEMONIC);
    expect(w3.hideSettings).toEqual({...checkValues, isHidden: true});
    await vaultSync.flush();
    const after = await vault.readSecrets();
    expect(after.wallets.w3.hideSettings).toEqual(checkValues);
    expect(Object.keys(after.sealed)).toEqual(['w3']);
    await vault.saveSecrets(before);
  });

  it('reports where keyless wallets went missing, as counts only', async () => {
    // DOKWALLET-WALLET-WEB-1F could not tell a wallet the vault never got
    // (lost write, two tabs) from one it has but hydrate failed to restore.
    vault.lock();
    __resetSealedForTests();
    const {store} = require('redux/store');
    const {
      unlockWithPassword,
      __resetUnlockFlowForTests,
    } = require('security/unlockFlow');
    const {
      setWallets,
    } = require('dok-wallet-blockchain-networks/redux/wallets/walletsSlice');
    const {captureError} = require('services/logger');
    // The vault holds w1 only; the sealed slice also lists a keyless wallet
    // and a keyless private-key import.
    await vault.unlockWithPassword('pw');
    const stateKey = await vault.getStateKey();
    const {writeSealed} = require('redux/storage/sealedStorage');
    await writeSealed(
      'persist:wallets',
      buildPersistEnvelope({
        allWallets: [
          strippedWallet,
          {clientId: 'w2', walletName: 'Ghost', coins: []},
          {
            clientId: 'w3',
            walletName: 'Imported',
            isImportWalletWithPrivateKey: true,
            coins: [],
          },
        ],
      }),
      stateKey,
    );
    vault.lock();
    __resetSealedForTests();
    __resetUnlockFlowForTests();
    store.dispatch(setWallets([]));
    captureError.mockClear();

    await plainKv.set('storage.schemaVersion', 2);

    // The wallet that has its keys opens; the others are named.
    await store.dispatch(unlockWithPassword('pw'));
    expect(store.getState().auth.isVaultUnlocked).toBe(true);
    // The old storage stays: it can hold their keys.
    expect(await plainKv.get('storage.schemaVersion')).toBe(2);
    expect(store.getState().wallets.allWallets[0].phrase).toBe(MNEMONIC);
    const {showToast} = require('utils/toast');
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Wallet keys are missing',
        message: expect.stringContaining('"Ghost", "Imported"'),
      }),
    );

    expect(captureError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Wallets without secrets after unlock',
      }),
      {
        tags: {area: 'vault', op: 'missing_secrets'},
        extra: {
          count: 2,
          via: 'password',
          in_vault: 0,
          vault_wallets: 1,
          state_wallets: 3,
          pk_imports: 1,
        },
      },
    );
  });

  it('lockSession zeroises secrets in memory, seals persistence, and re-login restores', async () => {
    vault.lock();
    __resetSealedForTests();
    const {store} = require('redux/store');
    const {
      unlockWithPassword,
      lockSession,
      __resetUnlockFlowForTests,
    } = require('security/unlockFlow');
    const {
      setWallets,
    } = require('dok-wallet-blockchain-networks/redux/wallets/walletsSlice');
    __resetUnlockFlowForTests();
    // Reset the sealed slice back to a single keyed wallet.
    await vault.unlockWithPassword('pw');
    await vault.saveSecrets({
      v: 1,
      wallets: {
        w1: {
          phrase: MNEMONIC,
          coins: {ethereum_ETH: {privateKey: HEX(1)}},
          chainExisting: {},
          deriveKeys: {},
        },
      },
    });
    const stateKey = await vault.getStateKey();
    const {writeSealed} = require('redux/storage/sealedStorage');
    await writeSealed(
      'persist:wallets',
      buildPersistEnvelope({allWallets: [strippedWallet]}),
      stateKey,
    );
    vault.lock();
    __resetSealedForTests();
    __resetUnlockFlowForTests();
    store.dispatch(setWallets([]));
    await store.dispatch(unlockWithPassword('pw'));
    expect(store.getState().wallets.allWallets[0].phrase).toBe(MNEMONIC);

    const {disconnectAllLightning} = require('myWallet/lightningSessions');
    disconnectAllLightning.mockClear();
    // One that never answers must not hold up the lock (nor the message to
    // the other tabs after it).
    disconnectAllLightning.mockReturnValueOnce(new Promise(() => {}));
    await store.dispatch(lockSession());
    // Lightning connections hold the phrases too.
    expect(disconnectAllLightning).toHaveBeenCalledTimes(1);
    expect(vault.isUnlocked()).toBe(false);
    expect(isSealedReadable()).toBe(false);
    expect(isSealedWritable()).toBe(false);
    expect(store.getState().auth.isVaultUnlocked).toBe(false);
    const locked = store.getState().wallets.allWallets[0];
    expect(locked.walletName).toBe('Main');
    expect(locked.phrase).toBeUndefined();
    expect(locked.coins[0].privateKey).toBeUndefined();

    await store.dispatch(unlockWithPassword('pw'));
    const restored = store.getState().wallets.allWallets[0];
    expect(restored.phrase).toBe(MNEMONIC);
    expect(restored.coins[0].privateKey).toBe(HEX(1));
    expect(isSealedWritable()).toBe(true);

    // The same when another tab logged out; a locked tab is left alone.
    const {lockWithOtherTab} = require('security/unlockFlow');
    await store.dispatch(lockWithOtherTab());
    expect(vault.isUnlocked()).toBe(false);
    expect(store.getState().wallets.allWallets[0].phrase).toBeUndefined();
    const before = store.getState();
    await store.dispatch(lockWithOtherTab());
    expect(store.getState()).toBe(before);
    await store.dispatch(unlockWithPassword('pw'));
  });

  it('the lock leaves no copy of the keys, and the next sign-in guards them as before', async () => {
    const {store, vaultSync} = require('redux/store');
    const {captureError} = require('services/logger');
    const {unlockWithPassword, lockSession} = require('security/unlockFlow');
    const {
      setWallets,
    } = require('dok-wallet-blockchain-networks/redux/wallets/walletsSlice');
    const phrases = async () => {
      const {wallets} = await vault.readSecrets();
      return Object.values(wallets).map(entry => entry.phrase);
    };
    const other = {...wallet, clientId: 'w2', phrase: 'zoo zoo wrong'};
    // Not written yet when the lock comes.
    store.dispatch(setWallets([wallet, other]));
    let keysAtReset = null;
    const reset = jest.spyOn(vaultSync, 'reset').mockImplementation(() => {
      keysAtReset = JSON.stringify(store.getState().wallets).includes(MNEMONIC);
      reset.mockRestore();
      vaultSync.reset();
    });
    await store.dispatch(lockSession());
    // After the keys are gone: that change stages a write as well.
    expect(keysAtReset).toBe(false);

    await store.dispatch(unlockWithPassword('pw'));
    expect(await phrases()).toEqual([MNEMONIC, 'zoo zoo wrong']);
    captureError.mockClear();
    store.dispatch(setWallets([wallet]));
    await vaultSync.flush();
    expect(captureError.mock.calls[0][1].tags.op).toBe(
      'write_refused_key_drop',
    );
    expect(await phrases()).toEqual([MNEMONIC, 'zoo zoo wrong']);
    // A change that drops nothing is saved.
    store.dispatch(
      setWallets([wallet, other, {...wallet, clientId: 'w3', phrase: 'new'}]),
    );
    await vaultSync.flush();
    expect(await phrases()).toEqual([MNEMONIC, 'zoo zoo wrong', 'new']);
    // Back to the one wallet the next tests start with.
    const {wallets} = await vault.readSecrets();
    await vault.saveSecrets({v: 1, wallets: {w1: wallets.w1}});
    vaultSync.reset();
    store.dispatch(setWallets([wallet]));
  });

  it('a scan whose coins were not added yet can be made again after a lock', async () => {
    const {store} = require('redux/store');
    const {
      unlockWithPassword,
      lockSession,
      __resetUnlockFlowForTests,
    } = require('security/unlockFlow');
    const {
      setWallets,
    } = require('dok-wallet-blockchain-networks/redux/wallets/walletsSlice');
    const scanned = clientId => ({
      ...wallet,
      clientId,
      lastCoinsScanTimestamp: 123,
    });
    store.dispatch(setWallets([scanned('w1'), scanned('w2')]));
    store.dispatch({
      type: 'test/coinSync',
      payload: {coinsWithBalance: [{}], syncingWalletClientId: 'w1'},
    });
    await store.dispatch(lockSession());
    store.dispatch({type: 'test/coinSync', payload: {coinsWithBalance: []}});
    // What was saved: the page can be loaded again before the sign-in.
    __resetUnlockFlowForTests();
    store.dispatch(setWallets([]));
    await store.dispatch(unlockWithPassword('pw'));
    expect(
      store.getState().wallets.allWallets.map(w => w.lastCoinsScanTimestamp),
    ).toEqual([null, 123]);
    store.dispatch(setWallets([wallet]));
  });

  it('stopForWipe drops the keys and writes nothing any more', async () => {
    const {store, persistor} = require('redux/store');
    const {stopForWipe} = require('security/unlockFlow');
    const {
      setWallets,
    } = require('dok-wallet-blockchain-networks/redux/wallets/walletsSlice');
    expect(vault.isUnlocked()).toBe(true);
    // A change that is not written yet must not be written later either.
    store.dispatch(setWallets([{...wallet, walletName: 'Changed'}]));
    const {disconnectAllLightning} = require('myWallet/lightningSessions');
    disconnectAllLightning.mockClear();
    await store.dispatch(stopForWipe());
    expect(disconnectAllLightning).toHaveBeenCalledTimes(1);
    expect(vault.isUnlocked()).toBe(false);
    expect(isSealedReadable()).toBe(false);
    expect(store.getState().auth.isVaultUnlocked).toBe(false);
    expect(store.getState().wallets.allWallets[0].phrase).toBeUndefined();

    // The databases can be deleted now, and nothing brings them back.
    global.indexedDB = new IDBFactory();
    await persistor.flush().catch(() => {});
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(await global.indexedDB.databases()).toEqual([]);
    await expect(plainKv.set('a', 1)).rejects.toThrow(/being deleted/);
    __resumeDatabasesForTests();
    persistor.persist();
  });

  it('createAccount seals orphaned legacy wallets and only then marks the migration done', async () => {
    // Fresh profile holding a legacy blob with wallets but no password: the
    // bootstrap can only park the sealed slices in memory.
    vault.lock();
    __resetSealedForTests();
    resetBootstrap();
    consumeOrphanLegacyState();
    await stateDatabase.close();
    await secureStore.close();
    global.indexedDB = new IDBFactory();
    localStorage.setItem(
      LEGACY_ROOT_KEY,
      legacyRoot({
        auth: {isLogin: false, password: ''},
        wallets: {
          allWallets: [wallet],
          currentWalletIndex: 0,
          masterClientId: 'master',
        },
        settings: {theme: 'dark'},
      }),
    );
    await bootstrapStorage();
    expect(await plainKv.get(STORAGE_KEYS.schemaVersion)).toBeNull();

    const {store} = require('redux/store');
    const {
      createAccount,
      __resetUnlockFlowForTests,
    } = require('security/unlockFlow');
    __resetUnlockFlowForTests();
    await store.dispatch(createAccount('newpw'));

    const live = store.getState().wallets;
    expect(live.allWallets[0].walletName).toBe('Main');
    expect(live.allWallets[0].phrase).toBe(MNEMONIC);
    const stateKey = await vault.getStateKey();
    expect(await readSealed('persist:wallets', stateKey)).toContain('Main');
    expect((await vault.readSecrets()).wallets.w1.phrase).toBe(MNEMONIC);
    expect(await plainKv.get(STORAGE_KEYS.schemaVersion)).toBe(
      SCHEMA_VERSION.migrated,
    );
    expect(consumeOrphanLegacyState()).toBeNull();
  });

  it('a failed orphan commit leaves nothing half-open and the retry reseals every slice under the new key', async () => {
    const {store} = require('redux/store');
    const {
      createAccount,
      __resetUnlockFlowForTests,
    } = require('security/unlockFlow');
    const {
      setWallets,
    } = require('dok-wallet-blockchain-networks/redux/wallets/walletsSlice');
    const {
      vaultLocked,
    } = require('dok-wallet-blockchain-networks/redux/auth/authSlice');
    // Back to a locked page load holding a password-less legacy blob.
    vault.lock();
    __resetSealedForTests();
    store.dispatch(vaultLocked());
    store.dispatch(setWallets([]));
    resetBootstrap();
    consumeOrphanLegacyState();
    await stateDatabase.close();
    await secureStore.close();
    global.indexedDB = new IDBFactory();
    localStorage.setItem(
      LEGACY_ROOT_KEY,
      legacyRoot({
        auth: {isLogin: false, password: ''},
        wallets: {
          allWallets: [wallet],
          currentWalletIndex: 0,
          masterClientId: 'master',
        },
        customRpc: {rpcs: {ethereum: 'https://rpc.example'}},
        settings: {theme: 'dark'},
      }),
    );
    await bootstrapStorage();
    __resetUnlockFlowForTests();

    // The read-back after the sealed writes fails: those slices are on disk
    // under a key that the retry's destroy() throws away.
    vault.__control.failNextRead = true;
    await expect(store.dispatch(createAccount('first'))).rejects.toThrow(
      'vault read failed',
    );
    expect(await listSealedKeys()).toContain('persist:customRpc');
    expect(vault.isUnlocked()).toBe(false);
    expect(isSealedReadable()).toBe(false);
    expect(isSealedWritable()).toBe(false);
    expect(store.getState().auth.isVaultUnlocked).toBe(false);
    expect(store.getState().wallets.allWallets).toEqual([]);
    expect(await plainKv.get(STORAGE_KEYS.schemaVersion)).toBeNull();
    expect(peekOrphanLegacyState()).not.toBeNull();

    await store.dispatch(createAccount('second'));
    const stateKey = await vault.getStateKey();
    // Every sealed slice decrypts under the new key (none left behind under
    // the first attempt's key, which would lock the next login out).
    const sealedKeys = await listSealedKeys();
    expect(sealedKeys).toEqual(
      expect.arrayContaining(['persist:wallets', 'persist:customRpc']),
    );
    for (const key of sealedKeys) {
      await expect(readSealed(key, stateKey)).resolves.toEqual(
        expect.any(String),
      );
    }
    expect(await readSealed('persist:customRpc', stateKey)).toContain(
      'rpc.example',
    );
    expect(store.getState().wallets.allWallets[0].phrase).toBe(MNEMONIC);
    expect(store.getState().auth.isVaultUnlocked).toBe(true);
    expect((await vault.readSecrets()).wallets.w1.phrase).toBe(MNEMONIC);
    expect(await plainKv.get(STORAGE_KEYS.schemaVersion)).toBe(
      SCHEMA_VERSION.migrated,
    );
    expect(peekOrphanLegacyState()).toBeNull();
  });

  // The databases of the new account would be deleted with the old ones.
  it('createAccount refuses while another tab deletes all data', async () => {
    const {store} = require('redux/store');
    const {createAccount} = require('security/unlockFlow');
    const {isWipeRunning} = require('security/wipeLock');
    isWipeRunning.mockResolvedValueOnce(true);
    // The vault of the previous test: still that one, with its keys.
    const secrets = await vault.readSecrets();
    expect(secrets.wallets.w1.phrase).toBe(MNEMONIC);
    await expect(store.dispatch(createAccount('new'))).rejects.toMatchObject({
      code: 'wipe_running',
    });
    expect(await vault.hasVault()).toBe(true);
    expect(await vault.readSecrets()).toEqual(secrets);
  });

  it('createAccount refuses to replace the vault while an account exists', async () => {
    // Continues from the previous test: a vault with w1's keys, and the
    // account is now registered.
    const {store} = require('redux/store');
    const {createAccount} = require('security/unlockFlow');
    const {
      signUpSuccess,
    } = require('dok-wallet-blockchain-networks/redux/auth/authSlice');
    store.dispatch(signUpSuccess());
    await expect(
      store.dispatch(createAccount('someone-else')),
    ).rejects.toMatchObject({code: 'account_exists'});
    // Untouched: same vault, same keys.
    expect(await vault.hasVault()).toBe(true);
    expect((await vault.readSecrets()).wallets.w1.phrase).toBe(MNEMONIC);
  });

  // A vault without an account still holds wallet keys (a state database that
  // came back empty, an unreadable auth slice). Never replaced silently.
  it('createAccount refuses a vault from earlier with VAULT_EXISTS and leaves it alone', async () => {
    const {store, vaultSync} = require('redux/store');
    const {createAccount} = require('security/unlockFlow');
    const {
      logOutSuccess,
    } = require('dok-wallet-blockchain-networks/redux/auth/authSlice');
    const {sealStorage, writeSealed} = require('redux/storage/sealedStorage');
    store.dispatch(logOutSuccess());
    await vaultSync.flush();
    await waitFor(() => !vault.isUnlocked());
    // The earlier vault and a sealed slice under its key.
    await vault.createVault('old');
    await vault.saveSecrets({v: 1, wallets: {w9: {phrase: MNEMONIC}}});
    await writeSealed(
      'persist:customRpc',
      buildPersistEnvelope({rpc: 'old'}),
      await vault.getStateKey(),
    );
    vault.lock();
    sealStorage();

    await expect(store.dispatch(createAccount('new'))).rejects.toMatchObject({
      code: 'vault_exists',
    });
    expect(store.getState().auth.isVaultUnlocked).toBe(false);
    expect((await vault.unlockWithPassword('old')).wallets.w9.phrase).toBe(
      MNEMONIC,
    );
    vault.lock();
  });

  it('createAccount replaces it only when the user chose to start over, and drops its sealed slices', async () => {
    const {store} = require('redux/store');
    const {createAccount} = require('security/unlockFlow');
    await store.dispatch(createAccount('new', {discardExistingVault: true}));
    const stateKey = await vault.getStateKey();
    // Nothing left that the new key cannot read (a later unlock would fail).
    for (const key of await listSealedKeys()) {
      await expect(readSealed(key, stateKey)).resolves.toEqual(
        expect.any(String),
      );
    }
    expect(await listSealedKeys()).not.toContain('persist:customRpc');
    vault.lock();
    await expect(vault.unlockWithPassword('old')).rejects.toMatchObject({
      code: 'invalid_password',
    });
    await expect(vault.unlockWithPassword('new')).resolves.toBeDefined();
  });

  // "Wallet Reset on Failure" of earlier versions removed the vault but not the
  // slices sealed with it.
  it('createAccount drops sealed entries left behind by a vault that is gone', async () => {
    const {store, vaultSync} = require('redux/store');
    const {createAccount} = require('security/unlockFlow');
    const {
      logOutSuccess,
    } = require('dok-wallet-blockchain-networks/redux/auth/authSlice');
    const {sealStorage, writeSealed} = require('redux/storage/sealedStorage');
    store.dispatch(logOutSuccess());
    await vaultSync.flush();
    await waitFor(() => !vault.isUnlocked());
    await vault.createVault('old');
    const oldKey = await vault.getStateKey();
    for (const key of ['persist:customRpc', 'walletConnect:wc@2:core']) {
      await writeSealed(key, buildPersistEnvelope({rpc: 'old'}), oldKey);
    }
    await vault.destroy();
    sealStorage();

    await store.dispatch(createAccount('new'));
    const stateKey = await vault.getStateKey();
    const keys = await listSealedKeys();
    expect(keys).not.toContain('walletConnect:wc@2:core');
    for (const key of keys) {
      await expect(readSealed(key, stateKey)).resolves.toEqual(
        expect.any(String),
      );
    }
  });

  // Legacy wallets waiting for a password say nothing about a vault that is
  // already on the device: it may hold other wallets, so it is refused like
  // any vault from earlier.
  it('createAccount refuses a vault from earlier while legacy state is parked, too', async () => {
    vault.lock();
    __resetSealedForTests();
    resetBootstrap();
    consumeOrphanLegacyState();
    await stateDatabase.close();
    await secureStore.close();
    global.indexedDB = new IDBFactory();
    localStorage.setItem(
      LEGACY_ROOT_KEY,
      legacyRoot({
        auth: {isLogin: false, password: ''},
        wallets: {
          allWallets: [wallet],
          currentWalletIndex: 0,
          masterClientId: 'master',
        },
        settings: {theme: 'dark'},
      }),
    );
    await bootstrapStorage();
    expect(peekOrphanLegacyState()).not.toBeNull();
    // A vault of its own, holding another wallet's keys.
    await vault.createVault('old');
    await vault.saveSecrets({v: 1, wallets: {w9: {phrase: MNEMONIC}}});
    vault.lock();

    const {store} = require('redux/store');
    const {
      createAccount,
      __resetUnlockFlowForTests,
    } = require('security/unlockFlow');
    __resetUnlockFlowForTests();
    await expect(store.dispatch(createAccount('new'))).rejects.toMatchObject({
      code: 'vault_exists',
    });
    // The vault and the parked wallets are both still there.
    expect((await vault.unlockWithPassword('old')).wallets.w9.phrase).toBe(
      MNEMONIC,
    );
    expect(peekOrphanLegacyState()).not.toBeNull();
    vault.lock();
  });

  // Two tabs did the first start after the update at the same time, or one was
  // closed in the middle of it. The old storage still has everything.
  describe('sign-in with what the old storage still has', () => {
    const PASSWORD = 'Secret123!';
    const DEK = vault.VAULT_KEYS.dekPassword;
    const BLOB = vault.VAULT_KEYS.blob;
    const migrate = async () => {
      await plainKv.remove(STORAGE_KEYS.schemaVersion);
      resetBootstrap();
      await bootstrapStorage();
    };
    const fillOldStorage = oldWallet =>
      localStorage.setItem(
        LEGACY_ROOT_KEY,
        legacyRoot({
          auth: {isLogin: true, password: PASSWORD},
          wallets: {
            allWallets: [oldWallet],
            currentWalletIndex: 0,
            masterClientId: 'master',
          },
          settings: {theme: 'dark'},
        }),
      );
    const changeVault = async change => {
      await vault.unlockWithPassword(PASSWORD);
      await change();
      vault.lock();
    };
    // Item `key` is left from the tab that did not finish last.
    const mix = async (kv, key) => {
      const first = await kv.get(key);
      await migrate();
      await kv.set(key, first);
    };
    const signIn = async password => {
      const {store} = require('redux/store');
      const flow = require('security/unlockFlow');
      flow.__resetUnlockFlowForTests();
      await store.dispatch(flow.unlockWithPassword(password));
      return store.getState();
    };

    beforeEach(async () => {
      vault.lock();
      __resetSealedForTests();
      consumeOrphanLegacyState();
      await stateDatabase.close();
      await secureStore.close();
      global.indexedDB = new IDBFactory();
      fillOldStorage(wallet);
      await migrate();
      const {store} = require('redux/store');
      const {
        setWallets,
      } = require('dok-wallet-blockchain-networks/redux/wallets/walletsSlice');
      store.dispatch(setWallets([]));
      require('redux/store').vaultSync.reset();
    });
    afterEach(() => localStorage.clear());

    it.each([
      ['the password part of one tab', () => mix(secureStore, DEK)],
      ['the keys of one tab', () => mix(secureStore, BLOB)],
      ['the wallet list of one tab', () => mix(sealedKv, 'persist:wallets')],
      [
        'a vault without keys',
        () => changeVault(() => vault.saveSecrets({v: 1, wallets: {}})),
      ],
      ['no vault at all', () => vault.destroy()],
    ])('works with %s', async (_name, damage) => {
      await damage();

      const state = await signIn(PASSWORD);

      expect(state.wallets.allWallets[0]).toMatchObject({
        walletName: 'Main',
        phrase: MNEMONIC,
      });
      expect(state.auth.isVaultUnlocked).toBe(true);
      expect((await vault.readSecrets()).wallets.w1.phrase).toBe(MNEMONIC);
      // The next sign-in works without the old storage, so that can go.
      expect(localStorage.getItem(LEGACY_ROOT_KEY)).toBeNull();
      vault.lock();
      expect((await signIn(PASSWORD)).wallets.allWallets).toHaveLength(1);
    });

    it.each([
      ['a wallet', wallet],
      ['one from before wallets had an id', {...wallet, clientId: undefined}],
    ])('gives %s its keys back next to a newer one', async (_, oldWallet) => {
      fillOldStorage(oldWallet);
      // The vault lost the keys of the first wallet; it was used since.
      const newer = {clientId: 'w2', walletName: 'New', phrase: 'zoo wrong'};
      await changeVault(async () => {
        const stateKey = await vault.getStateKey();
        const {writeSealed} = require('redux/storage/sealedStorage');
        await writeSealed(
          'persist:wallets',
          buildPersistEnvelope({
            allWallets: [strippedWallet, {...newer, phrase: undefined}],
          }),
          stateKey,
        );
        await vault.saveSecrets({
          v: 1,
          wallets: {
            w1: {coins: {}, chainExisting: {}, deriveKeys: {}},
            w2: {phrase: 'zoo wrong'},
          },
        });
      });

      const phrases = state => state.wallets.allWallets.map(w => w.phrase);
      expect(phrases(await signIn(PASSWORD))).toEqual([MNEMONIC, 'zoo wrong']);
      const {wallets} = await vault.readSecrets();
      expect(wallets.w1.phrase).toBe(MNEMONIC);
      expect(wallets.w1.coins.ethereum_ETH.privateKey).toBe(HEX(1));
      expect(wallets.w2.phrase).toBe('zoo wrong');
      // Nothing depends on the old storage any more.
      expect(localStorage.getItem(LEGACY_ROOT_KEY)).toBeNull();
      vault.lock();
      expect(phrases(await signIn(PASSWORD))).toEqual([MNEMONIC, 'zoo wrong']);
    });

    it('keeps a wallet that another tab saves meanwhile', async () => {
      await changeVault(() => vault.saveSecrets({v: 1, wallets: {}}));
      const {get} = plainKv;
      const other = {v: 1, wallets: {w9: {phrase: 'of the other tab'}}};
      let isSaved = false;
      const spy = jest.spyOn(plainKv, 'get').mockImplementation(async key => {
        if (
          key === STORAGE_KEYS.schemaVersion &&
          vault.isUnlocked() &&
          !isSaved
        ) {
          isSaved = true;
          await vault.saveSecrets(other);
        }
        return get(key);
      });
      try {
        await signIn(PASSWORD);
      } finally {
        spy.mockRestore();
      }
      expect(isSaved).toBe(true);
      const {wallets} = await vault.readSecrets();
      expect(wallets.w1.phrase).toBe(MNEMONIC);
      expect(wallets.w9).toEqual(other.wallets.w9);
    });

    it('a wrong password stays a wrong password, and changes nothing', async () => {
      await mix(secureStore, DEK);
      const before = [await secureStore.get(DEK), await secureStore.get(BLOB)];
      await expect(signIn('wrong')).rejects.toMatchObject({
        code: 'invalid_password',
      });
      expect([await secureStore.get(DEK), await secureStore.get(BLOB)]).toEqual(
        before,
      );
    });

    it('a vault in use since is never made again', async () => {
      // A newer wallet, and a list that cannot be read.
      const list = await sealedKv.get('persist:wallets');
      await migrate();
      await changeVault(async () => {
        const payload = await vault.readSecrets();
        payload.wallets.w2 = {phrase: 'zoo '.repeat(11) + 'wrong'};
        await vault.saveSecrets(payload);
      });
      await sealedKv.set('persist:wallets', list);
      const before = await secureStore.get(BLOB);

      await expect(signIn(PASSWORD)).rejects.toMatchObject({
        code: 'corrupt_envelope',
      });
      expect(await secureStore.get(BLOB)).toBe(before);
      expect(await plainKv.get(STORAGE_KEYS.schemaVersion)).toBe(
        SCHEMA_VERSION.migrated,
      );
    });

    it('nothing is made again when the password was changed since', async () => {
      await vault.changePassword(PASSWORD, 'New456!');
      const other = await secureStore.get(BLOB);
      await secureStore.set(BLOB, other.replace(/"ct":"..../, '"ct":"AAAA'));
      const before = await secureStore.get(BLOB);
      await expect(signIn('New456!')).rejects.toMatchObject({
        code: 'corrupt_envelope',
      });
      expect(await secureStore.get(BLOB)).toBe(before);
      expect(localStorage.getItem(LEGACY_ROOT_KEY)).not.toBeNull();
    });
  });
});
