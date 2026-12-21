// Web `security/walletConnectStorage`: WalletConnect's pairings, sessions and
// their keys, sealed under the state key like the private redux slices.
// Entries of older versions are moved over from the library's own unencrypted
// database once; see dok-wallet-blockchain-networks/service/walletConnectStore.
//
// WalletConnect starts after the first unlock and stays connected while the
// session is locked, when nothing can be sealed. Its writes then wait here
// (newest value per entry) and are saved at the next unlock.
import {openWalletConnectStore} from 'dok-wallet-blockchain-networks/service/walletConnectStore';
import {captureError} from 'services/logger';
import {openKvDatabase} from 'redux/storage/idb';
import {
  isSealedWritable,
  listSealedKeys,
  onSealedWritesEnabled,
  sealedStorage,
} from 'redux/storage/sealedStorage';
import {WALLET_CONNECT_DB_NAME} from 'redux/storage/wipe';

// key -> text, or null for a removed entry
const waiting = new Map();
let saving = null;

// One save at a time, so an older value can never land after a newer one.
// sealedStorage takes the key when it is called, so a lock in between cannot
// drop a write that was counted as saved.
const saveWaiting = async () => {
  const failed = new Set();
  let failure = null;
  try {
    for (;;) {
      const key = [...waiting.keys()].find(item => !failed.has(item));
      if (key === undefined || !isSealedWritable()) {
        break;
      }
      const value = waiting.get(key);
      try {
        await (value === null
          ? sealedStorage.removeItem(key)
          : sealedStorage.setItem(key, value));
        if (waiting.get(key) === value) {
          waiting.delete(key);
        }
      } catch (error) {
        // Kept for the next save; the other entries still go through.
        failed.add(key);
        failure = error;
      }
    }
  } finally {
    saving = null;
  }
  if (failure) {
    throw failure;
  }
};

const save = () => {
  if (!waiting.size || !isSealedWritable()) {
    return Promise.resolve();
  }
  saving = saving || saveWaiting();
  return saving;
};

const store = {
  get: async key =>
    waiting.has(key) ? waiting.get(key) : sealedStorage.getItem(key),
  set: (key, value) => {
    waiting.set(key, value);
    return save();
  },
  setDurable: async (key, value) => {
    if (!isSealedWritable()) {
      throw new Error('The wallet is locked');
    }
    await sealedStorage.setItem(key, value);
  },
  remove: key => {
    waiting.set(key, null);
    return save();
  },
  keys: async () => {
    const keys = new Set(await listSealedKeys());
    waiting.forEach((value, key) =>
      value === null ? keys.delete(key) : keys.add(key),
    );
    return [...keys];
  },
};

// Where @walletconnect/keyvaluestorage 1.1.1 keeps its entries in a browser,
// and how it writes their keys (unstorage normalizeKey).
const LEGACY_STORE = 'keyvaluestorage';
const normalizeKey = key =>
  key
    .split('?')[0]
    .replace(/[/\\]/g, ':')
    .replace(/:+/g, ':')
    .replace(/^:|:$/g, '');

export const openWalletConnectStorage = async () => {
  // Locked: the "moved" mark cannot be read, and moving again would remove
  // the moved entries. The library's own place is used until the next start.
  if (!isSealedWritable()) {
    return undefined;
  }
  const database = openKvDatabase(WALLET_CONNECT_DB_NAME, [LEGACY_STORE]);
  const legacy = database.store(LEGACY_STORE);
  try {
    return await openWalletConnectStore({store, legacy, normalizeKey});
  } finally {
    await database.close();
  }
};

onSealedWritesEnabled(() => {
  save().catch(error =>
    captureError(error, {
      level: 'warning',
      tags: {area: 'walletconnect', op: 'save_storage'},
    }),
  );
});

// Test hook only.
export const __resetWalletConnectStorageForTests = () => {
  waiting.clear();
  saving = null;
};
