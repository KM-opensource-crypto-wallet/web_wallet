// "Delete all data" / forgot password. Today reset only dispatches
// resetWallet(), which overwrites `persist:root` on the next write and leaves
// the old ciphertext on disk (defect W4). This removes every local trace.
//
// Order: referral id (first, so that it is gone whenever the account is, also
// when this tab is closed half way) → purge (stop the persistoid writing) →
// vault items → close connections → delete both databases → legacy
// localStorage blob → WalletConnect cache and database → Lightning connections
// and databases → error-report choice.
// Each step is independent; errors are collected and the first rethrown.
import * as secureStore from 'security/secureStore';
import * as vault from 'dok-wallet-blockchain-networks/security/vault';
import {addBreadcrumb, captureError} from 'services/logger';
import {clearErrorReportingChoice} from 'services/logger/errorReporting';
import {
  clearAIDFromLocalStorage,
  clearWalletConnectStorageCache,
} from 'utils/localStorageData';
import {
  disconnectAllLightning,
  removeLightningStorage,
} from 'myWallet/lightningSessions';
import {deleteDatabase, stopDatabases} from './idb';
import {resetBootstrap} from './bootstrap';
import {sealStorage} from './sealedStorage';
import {STATE_DB_NAME, stateDatabase} from './stateDb';
import {SECURE_DB_NAME} from 'security/secureStore';

// Where @walletconnect/keyvaluestorage keeps its data in a browser.
export const WALLET_CONNECT_DB_NAME = 'WALLET_CONNECT_V2_INDEXED_DB';

// The pre-vault single blob written by redux-persist (key 'root').
export const LEGACY_ROOT_KEY = 'persist:root';

// The purge waits for saves under way. The databases it empties are deleted
// anyway, so a save that takes long does not hold up the rest.
const PURGE_TIMEOUT_MS = 3000;

export const removeLegacyRootBlob = () => {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(LEGACY_ROOT_KEY);
  }
};

export const wipeAllLocalData = async ({persistor} = {}) => {
  const errors = [];
  const attempt = async (step, fn) => {
    try {
      await fn();
    } catch (error) {
      errors.push(error);
      captureError(error, {tags: {area: 'storage', op: 'wipe', step}});
    }
  };

  // The referral id a link stored; the next account starts without one.
  await attempt('referral', clearAIDFromLocalStorage);
  await attempt('purge', async () => {
    if (persistor) {
      await Promise.race([
        persistor.purge(),
        new Promise(resolve => setTimeout(resolve, PURGE_TIMEOUT_MS)),
      ]);
    }
  });
  await attempt('vault', () => vault.destroy());
  sealStorage();
  // A save that is still waiting would create the database again after its
  // deletion. From here on nothing can, until the page load that follows; the
  // wipe does not wait for such a save, which could take long.
  stopDatabases();
  resetBootstrap();
  await attempt('close', async () => {
    await secureStore.close();
    await stateDatabase.close();
  });
  await attempt('secureDb', () => deleteDatabase(SECURE_DB_NAME));
  await attempt('stateDb', () => deleteDatabase(STATE_DB_NAME));
  await attempt('legacy', removeLegacyRootBlob);
  await attempt('walletconnect', () => clearWalletConnectStorageCache());
  // WalletConnect's own database (sessions and pairings), so they do not
  // come back for the next account.
  await attempt('walletconnectDb', () =>
    deleteDatabase(WALLET_CONNECT_DB_NAME),
  );
  // The Lightning SDK keeps its own databases; it is closed first.
  await attempt('lightning', async () => {
    await disconnectAllLightning();
    await removeLightningStorage();
  });
  // The localStorage copy instrumentation-client.js reads to start Sentry.
  await attempt('errorReporting', clearErrorReportingChoice);

  addBreadcrumb('storage', 'storage.wiped', {errors: errors.length}, 'info');
  if (errors.length) {
    throw errors[0];
  }
};
