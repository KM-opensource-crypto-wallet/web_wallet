// Opens the web Tier 1 state database exactly once per page load. The
// redux-persist adapters await this, so `store`/`persistor` stay synchronous
// exports and StateProvider does not change.
//
// Order: availability check → open → install sentinel → persist:root
// (localStorage) migration when schemaVersion is 0 → report a vault with no
// account (the state store came back empty). A migration failure is
// fatal: the promise stays rejected (no retry loop through the slice reads)
// and StateProvider shows the storage error screen. Only an `unavailable`
// IndexedDB clears the memo so a later call can retry.
//
// Data-loss rule: nothing here ever deletes the vault. Every unusual outcome
// is noted as a problem (`storage.*`).
import {
  SECURE_STORE_ERROR_CODES,
  SecureStoreError,
} from 'dok-wallet-blockchain-networks/security/errors';
import * as vault from 'dok-wallet-blockchain-networks/security/vault';
import {addBreadcrumb, captureError, logger} from 'services/logger';
import {isIndexedDbAvailable} from './idb';
import {removeOldReports} from './oldReports';
import {plainKv, stateDatabase} from './stateDb';

export const STORAGE_KEYS = Object.freeze({
  installId: 'storage.installId',
  schemaVersion: 'storage.schemaVersion',
  migratedAt: 'storage.migratedAt',
  legacyRetainedAt: 'storage.legacyRetainedAt',
});

export const SCHEMA_VERSION = Object.freeze({
  legacy: 0, // only localStorage persist:root exists
  migrated: 2, // IndexedDB slices + vault written, legacy retained
  finalized: 3, // legacy deleted after the first successful unlock
});

let bootstrapPromise = null;
let ready = false;

const randomId = () => {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
};

/**
 * Notes every storage incident (services/logger: developer builds only).
 */
const report = (event, data = {}, level = 'warn') => {
  addBreadcrumb('storage', event, data, level === 'warn' ? 'warning' : level);
  logger[level](event, data);
};

const readSchemaVersion = async () =>
  (await plainKv.get(STORAGE_KEYS.schemaVersion)) ?? SCHEMA_VERSION.legacy;

const persistedHasAccount = async () => {
  try {
    const raw = await plainKv.get('persist:auth');
    const value = raw ? JSON.parse(raw).hasAccount : undefined;
    return value === true || value === 'true';
  } catch {
    return false;
  }
};

/**
 * A vault with no account means the state store came back empty (or its auth
 * slice unreadable) while the keys survived: the case that used to end in
 * onboarding and a new vault over the old one. Noted as an error;
 * onboarding offers RestoreFromDevice.
 */
const reportVaultWithoutAccount = async hasAccount => {
  if (hasAccount || !(await vault.hasVault())) {
    return;
  }
  const data = {
    slices: (await plainKv.keys()).filter(key => key.startsWith('persist:'))
      .length,
  };
  report('storage.vault_without_account', data, 'error');
  captureError(new Error('Vault found without an account'), {
    tags: {area: 'storage', op: 'vault_without_account'},
    extra: data,
  });
};

const run = async () => {
  const startedAt = Date.now();
  if (typeof window === 'undefined') {
    throw new SecureStoreError(
      SECURE_STORE_ERROR_CODES.UNAVAILABLE,
      'Storage bootstrap must run in the browser',
    );
  }
  // The start does not wait for it; what is left is tried again next time.
  removeOldReports().catch(error =>
    captureError(error, {tags: {area: 'storage', op: 'remove_old_reports'}}),
  );
  if (!isIndexedDbAvailable()) {
    throw new SecureStoreError(
      SECURE_STORE_ERROR_CODES.UNAVAILABLE,
      'IndexedDB is not available (private window or blocked site data)',
    );
  }
  await stateDatabase.open();
  if (!(await plainKv.has(STORAGE_KEYS.installId))) {
    // A store without an install id is a fresh (or emptied) one.
    report('storage.new_store', {}, 'info');
    await plainKv.set(STORAGE_KEYS.installId, randomId());
  }
  if ((await readSchemaVersion()) === SCHEMA_VERSION.legacy) {
    // Required lazily: the migrator imports the vault and the sealed adapter.
    await require('./migrateLegacyRoot').migrateInOneTab();
  }
  const schemaVersion = await readSchemaVersion();
  const hasAccount = await persistedHasAccount();
  try {
    await reportVaultWithoutAccount(hasAccount);
  } catch {
    // Diagnostics only: never fail the bootstrap over a report.
  }
  ready = true;
  const summary = {ms: Date.now() - startedAt, schemaVersion, hasAccount};
  addBreadcrumb('storage', 'storage.bootstrapped', summary, 'debug');
  logger.info('storage.bootstrapped', summary);
  return {schemaVersion};
};

/** Memoised. `unavailable` clears the memo; other failures stay rejected until resetBootstrap(). */
export const bootstrapStorage = () => {
  if (!bootstrapPromise) {
    bootstrapPromise = run().catch(error => {
      ready = false;
      if (error?.code === SECURE_STORE_ERROR_CODES.UNAVAILABLE) {
        bootstrapPromise = null;
      }
      throw error;
    });
  }
  return bootstrapPromise;
};

export const isStorageReady = () => ready;

export const getSchemaVersion = async () => {
  await bootstrapStorage();
  return readSchemaVersion();
};

export const setSchemaVersion = async version => {
  await bootstrapStorage();
  await plainKv.set(STORAGE_KEYS.schemaVersion, version);
};

/** Used by wipeAllLocalData so the next bootstrap starts from nothing. */
export const resetBootstrap = () => {
  bootstrapPromise = null;
  ready = false;
};
