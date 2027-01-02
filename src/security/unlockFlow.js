// Login / registration orchestration on top of the vault, web edition. Thunks,
// so pages `await dispatch(unlockWithPassword(pw))` and branch on the thrown
// error code.
//
// Unlock order matters (spec §3.1 and §12.3.4):
//   1. vault.unlockWithPassword → DEK; derive the state key
//   2. unsealStorage(stateKey): the sealed adapter may now READ
//   3. for each sealed slice: getStoredState(config) + persist/REHYDRATE
//      (redux-persist has no "already rehydrated" guard, so a second
//      rehydrate simply runs the normal reconciler)
//   4. hydrateWalletSecrets(payload); refuse when no wallet has a key, else
//      the ones without one are named after step 6
//   5. enableSealedWrites(): only now may the persistoid write, otherwise the
//      initial state that PersistGate opened with would overwrite real data
//   6. mark the session unlocked; post-load wallet thunks; finalise migration
import {REHYDRATE, getStoredState} from 'redux-persist';
import * as vault from 'dok-wallet-blockchain-networks/security/vault';
import {VAULT_ERROR_CODES} from 'dok-wallet-blockchain-networks/security/errors';
import {
  addHiddenWalletPlaceholders,
  clearWalletSecrets,
  createIfNotExistsMasterClientId,
  hydrateWalletSecrets,
  reassignCurrentWalletIfHidden,
  repairWalletContracts,
  resetCoinsToDefaultAddressForPrivacyMode,
  recoverVaultOnlyWallets,
  setWalletHideSettings,
  setWalletRevealed,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {
  vaultLocked,
  vaultUnlocked,
} from 'dok-wallet-blockchain-networks/redux/auth/authSlice';
import {getHasAccount} from 'dok-wallet-blockchain-networks/redux/auth/authSelectors';
import {addBreadcrumb, captureError, logger} from 'services/logger';
import {clearPhraseAccess} from 'security/phraseAccess';
import {showToast} from 'utils/toast';
import {isWipeRunning} from 'security/wipeLock';
import {disconnectAllLightning} from 'myWallet/lightningSessions';
import {forgetUnaddedScan} from 'dok-wallet-blockchain-networks/redux/coinSync/coinSyncSlice';
import {SEALED_PERSIST_CONFIGS, persistor, vaultSync} from 'redux/store';
import * as secureStore from 'security/secureStore';
import {stopDatabases} from 'redux/storage/idb';
import {stateDatabase} from 'redux/storage/stateDb';
import {
  dropStartedSaves,
  enableSealedWrites,
  isSealedWritable,
  listSealedKeys,
  sealStorage,
  sealedStorage,
  unsealStorage,
} from 'redux/storage/sealedStorage';
import {
  commitOrphanLegacyMigration,
  consumeOrphanLegacyState,
  finalizeLegacyMigration,
  isLegacyPassword,
  migrateAgain,
  peekOrphanLegacyState,
  readLegacyKeys,
} from 'redux/storage/migrateLegacyRoot';
import {
  findVaultOnlyWallets,
  withoutVaultWallets,
} from 'dok-wallet-blockchain-networks/security/vaultOnlyWallets';
import {
  canOpenOtherWallets,
  findKeysInOldStorage,
  leaveWalletsWithoutKeys,
} from 'dok-wallet-blockchain-networks/security/walletsWithoutKeys';
import {
  forgetWallet,
  isWalletSealed,
  loadSealedWallets,
  prepareHiddenWalletsForUnlock,
  resetHiddenWalletVault,
} from 'dok-wallet-blockchain-networks/security/hiddenWalletVault';

export const UNLOCK_ERROR_CODES = Object.freeze({
  ...VAULT_ERROR_CODES,
  MISSING_SECRETS: 'missing_secrets',
  ACCOUNT_EXISTS: 'account_exists',
  VAULT_EXISTS: 'vault_exists',
  WIPE_RUNNING: 'wipe_running',
});

export class AccountExistsError extends Error {
  constructor() {
    super('An account already exists on this device. Log in instead.');
    this.name = 'AccountExistsError';
    this.code = UNLOCK_ERROR_CODES.ACCOUNT_EXISTS;
  }
}

export class WipeRunningError extends Error {
  constructor() {
    super(
      'The old data is still being deleted in another tab. This page reloads when that is done. Then create your account.',
    );
    this.name = 'WipeRunningError';
    this.code = UNLOCK_ERROR_CODES.WIPE_RUNNING;
  }
}

// Registration found a vault from earlier on this device: its wallets can still
// be restored with the old password, so it is only replaced once the user has
// chosen to start over (`discardExistingVault`).
export class VaultExistsError extends Error {
  constructor() {
    super(
      'Wallets from earlier are still saved on this device. Restore them with your old password, or delete them to start over.',
    );
    this.name = 'VaultExistsError';
    this.code = UNLOCK_ERROR_CODES.VAULT_EXISTS;
  }
}

export class MissingSecretsError extends Error {
  constructor(clientIds) {
    super(
      `${clientIds.length} wallet(s) have no keys in the vault. Restore them from their seed phrase.`,
    );
    this.name = 'MissingSecretsError';
    this.code = UNLOCK_ERROR_CODES.MISSING_SECRETS;
    this.clientIds = clientIds;
  }
}

const hasAnyKey = wallet =>
  Boolean(wallet?.phrase) ||
  Boolean(wallet?.privateKey) ||
  (wallet?.coins || []).some(
    coin => coin?.privateKey || coin?.extendedPrivateKey,
  );

export const findWalletsWithoutKeys = allWallets =>
  (allWallets || [])
    .filter(w => w?.clientId && !hasAnyKey(w))
    .map(w => w.clientId);

// Counts for the missing_secrets event, never ids or secrets. A keyless
// wallet the vault has no entry for points at a vault write that was lost or
// overwritten (another tab); one the vault does hold points at hydrate
// failing to restore it (DOKWALLET-WALLET-WEB-1F could not tell these apart).
const describeMissingSecrets = (missing, payload, allWallets) => {
  const vaultWallets = payload?.wallets || {};
  const missingIds = new Set(missing);
  return {
    in_vault: missing.filter(clientId =>
      Object.prototype.hasOwnProperty.call(vaultWallets, clientId),
    ).length,
    vault_wallets: Object.keys(vaultWallets).length,
    state_wallets: (allWallets || []).length,
    pk_imports: (allWallets || []).filter(
      w => missingIds.has(w?.clientId) && w?.isImportWalletWithPrivateKey,
    ).length,
  };
};

// Once per page load: after that the in-memory slices are the freshest copy
// (an idle-lock re-login must not roll them back to the throttled disk copy).
// Again after another tab deleted a wallet (followWalletDeletion).
let sealedRehydrated = false;

// The vault this page created for an orphan commit that then failed: it holds
// nothing but that attempt, so the next Registration submit may replace it.
// Any other existing vault is replaced only when the user starts over.
let failedOrphanVault = false;

const rehydrateSealedSlices = async dispatch => {
  for (const [name, config] of Object.entries(SEALED_PERSIST_CONFIGS)) {
    const payload = await getStoredState(config);
    dispatch({type: REHYDRATE, key: name, payload, err: undefined});
  }
};

// Legacy state migrated without a password, already sealed on disk by
// commitOrphanLegacyMigration: feed the same sanitized slices and secrets
// into the store from memory.
const rehydrateOrphanLegacyState = (dispatch, orphan) => {
  for (const [name, slice] of Object.entries(orphan.slices)) {
    dispatch({type: REHYDRATE, key: name, payload: slice, err: undefined});
  }
  dispatch(hydrateWalletSecrets(orphan.vaultPayload));
};

const runPostUnlockThunks = dispatch => {
  dispatch(createIfNotExistsMasterClientId());
  dispatch(resetCoinsToDefaultAddressForPrivacyMode());
  dispatch(reassignCurrentWalletIfHidden());
  // Coins that stored a tampered catalog contract (helper/contractRepairs.js);
  // a no-op once repaired.
  dispatch(repairWalletContracts());
};

// A failed unlock must not leave a half-open session behind (keys hydrated
// into the store, the sealed adapter readable, the vault holding the DEK)
// while the UI still shows the lock screen. The rehydrated non-secret slices
// stay in memory; only the secrets and the key handles are rolled back.
const rollbackUnlock = dispatch => {
  try {
    dispatch(clearWalletSecrets());
    resetHiddenWalletVault();
  } finally {
    sealStorage();
    vault.lock();
    dispatch(vaultLocked());
  }
};

// Also the restore fast path (vaultRecovery): a vault without an account whose
// sealed wallets are still on disk is unlocked exactly like a login.
// Rebuilds, in the background, the wallets the saved list lost. Counts only
// in the report: the entries carry the phrases and keys.
const recoverLostWallets = (dispatch, {carry, rebuild, hidden, deleted}) => {
  const kept = Object.keys(carry).length;
  if (kept || deleted.length) {
    captureError(new Error('Vault holds wallets the wallet list does not'), {
      level: 'warning',
      tags: {area: 'vault', op: 'vault_only_wallets'},
      extra: {kept, rebuild: rebuild.length, dropped: deleted.length},
    });
  }
  if (hidden.length) {
    dispatch(addHiddenWalletPlaceholders({wallets: hidden}));
  }
  if (rebuild.length) {
    const entries = Object.fromEntries(rebuild.map(id => [id, carry[id]]));
    dispatch(recoverVaultOnlyWallets({entries}));
  }
};

// A hidden wallet has its keys in its sealed copy.
const findMissing = allWallets =>
  findWalletsWithoutKeys(allWallets).filter(
    clientId =>
      !(
        isWalletSealed(clientId) &&
        allWallets.find(wallet => wallet?.clientId === clientId)?.hideSettings
          ?.isHidden
      ),
  );

/**
 * Wallets without keys in the vault: the old storage is kept for them, and only
 * this app can read it. Its keys go into the vault first, then into the list,
 * so they no longer depend on it. Null when it has none, or when that fails:
 * then it stays, and the next sign-in tries again.
 */
const takeKeysFromOldStorage = async ({missing, allWallets, payload}) => {
  try {
    const oldPayload = await readLegacyKeys(allWallets);
    if (!oldPayload) {
      return null;
    }
    // Into what the vault holds now: another tab can have written it since
    // `payload` was read.
    const stored = await vault.readSecrets();
    const wallets = findKeysInOldStorage({
      missing,
      allWallets,
      payload: stored,
      oldPayload,
    });
    const count = Object.keys(wallets).length;
    if (!count) {
      return null;
    }
    const add = to => ({...to, wallets: {...to.wallets, ...wallets}});
    await vault.saveSecrets(add(stored));
    logger.warn('vault.keys_from_old_storage', {count});
    return {payload: add(payload), wallets};
  } catch (error) {
    captureError(error, {tags: {area: 'vault', op: 'keys_from_old_storage'}});
    return null;
  }
};

export const completeUnlock = async (dispatch, getState, payload, via) => {
  let missing;
  try {
    unsealStorage(await vault.getStateKey());
    if (!sealedRehydrated) {
      await rehydrateSealedSlices(dispatch);
      sealedRehydrated = true;
    }
    // Hidden wallets whose keys are sealed with their code stay sealed:
    // only their code's check values go back into memory. A wallet left
    // revealed gets its keys back only when its saved wallet key still opens
    // its sealed copy; otherwise it is hidden again and its code reveals it.
    loadSealedWallets(payload);
    const hiddenWallets = await prepareHiddenWalletsForUnlock(
      payload,
      getState().wallets?.allWallets,
    );
    dispatch(hydrateWalletSecrets(hiddenWallets.payload));
    for (const clientId of hiddenWallets.relock) {
      dispatch(setWalletRevealed({clientId, isHidden: true}));
    }
    // The saved list is from before the wallet was hidden (another tab, or a
    // failed save): hidden again with its own code, or this sign-in would
    // fail for every wallet.
    for (const settings of hiddenWallets.rehide) {
      dispatch(setWalletHideSettings(settings));
    }
    missing = findMissing(getState().wallets?.allWallets);
    if (missing.length) {
      const found = await takeKeysFromOldStorage({
        missing,
        allWallets: getState().wallets?.allWallets,
        payload,
      });
      if (found) {
        payload = found.payload;
        dispatch(hydrateWalletSecrets({v: 1, wallets: found.wallets}));
        missing = findMissing(getState().wallets?.allWallets);
      }
    }
    if (missing.length) {
      captureError(new Error('Wallets without secrets after unlock'), {
        tags: {area: 'vault', op: 'missing_secrets'},
        extra: {
          count: missing.length,
          via,
          ...describeMissingSecrets(
            missing,
            payload,
            getState().wallets?.allWallets,
          ),
        },
      });
      // The others open; these are named below.
      if (!canOpenOtherWallets(missing, payload)) {
        throw new MissingSecretsError(missing);
      }
    }
  } catch (error) {
    rollbackUnlock(dispatch);
    throw error;
  }
  // Wallets the vault holds but the saved list lost (a failed save): kept in
  // every vault write and rebuilt below. A deleted or re-imported one is
  // dropped instead.
  const vaultOnly = findVaultOnlyWallets(
    payload,
    getState().wallets?.allWallets,
    getState().wallets?.deletedWalletIds,
  );
  vaultOnly.deleted.forEach(forgetWallet);
  vaultSync.markSynced(withoutVaultWallets(payload, vaultOnly.deleted), {
    carryForward: vaultOnly.carry,
    deleted: vaultOnly.deleted,
  });
  enableSealedWrites();
  dispatch(vaultUnlocked());
  addBreadcrumb('auth', 'vault.unlocked', {via});
  runPostUnlockThunks(dispatch);
  recoverLostWallets(dispatch, vaultOnly);
  if (missing.length) {
    dispatch(leaveWalletsWithoutKeys(missing));
    // The old storage stays: it can hold the only copy of their keys.
    return;
  }
  try {
    await finalizeLegacyMigration({getState});
  } catch (error) {
    captureError(error, {
      tags: {area: 'storage', op: 'migrate', step: 'finalize'},
    });
  }
};

// What a migration done by two tabs at once leaves: a vault or a wallet list
// that the right password does not open.
const UNFINISHED_MIGRATION_CODES = Object.freeze([
  UNLOCK_ERROR_CODES.CORRUPT_ENVELOPE,
  UNLOCK_ERROR_CODES.NO_VAULT,
  UNLOCK_ERROR_CODES.MISSING_SECRETS,
]);

export const unlockWithPassword = password => async (dispatch, getState) => {
  const signIn = async () => {
    const payload = await vault.unlockWithPassword(password);
    await completeUnlock(dispatch, getState, payload, 'password');
  };
  try {
    await signIn();
  } catch (error) {
    if (
      !UNFINISHED_MIGRATION_CODES.includes(error?.code) ||
      !isLegacyPassword(password)
    ) {
      throw error;
    }
    await migrateAgain(password, () => {
      sealedRehydrated = false;
      return signIn();
    });
  }
  // The vault re-wraps a stale KDF envelope during a password unlock but never
  // fails the unlock over it; if the write did not stick, say so here.
  if (await vault.needsKdfUpgrade().catch(() => false)) {
    captureError(new Error('KDF parameter upgrade did not persist'), {
      level: 'warning',
      tags: {area: 'vault', op: 'kdf_upgrade'},
    });
  }
};

/**
 * Registration: create the vault for a new account. Refused while an account
 * exists: an existing vault is only ever replaced through the explicit reset
 * flow (wipeAllLocalData). A vault found without an account (a state database
 * that came back empty, an unreadable auth slice, or a wipe whose destroy step
 * failed) still holds wallet keys: it is refused with VaultExistsError until
 * the user picks Restore (vaultRecovery) or confirms starting over
 * (`discardExistingVault`). Sealed writes open straight away (there is nothing
 * on disk to rehydrate).
 *
 * Orphaned legacy state (migrated without a password) is sealed, verified and
 * committed (schemaVersion 0 → 2) BEFORE the store sees it, with awaited
 * writes: redux-persist swallows a failed sealed write, so its flush cannot
 * prove anything landed. The parked state is released only after the commit;
 * a failure locks the new vault again, leaves the store untouched and keeps
 * the state parked, so the next Registration submit on this page retries all
 * of it. After a reload, the vault from the failed attempt can't be told apart
 * from a vault holding other wallets, so it is refused like any existing vault
 * (VaultExistsError) until the user picks Restore or starts over.
 */
export const createAccount =
  (password, {discardExistingVault = false} = {}) =>
  async (dispatch, getState) => {
    // The other tab deletes the databases last: also those of an account
    // made here before that.
    if (await isWipeRunning()) {
      throw new WipeRunningError();
    }
    if (getHasAccount(getState())) {
      throw new AccountExistsError();
    }
    if (await vault.hasVault()) {
      // A parked orphan proves nothing about this vault: it may hold wallets
      // created after an earlier migration. Only the user's start-over, or the
      // retry of this page's own failed orphan commit, replaces it.
      if (!discardExistingVault && !failedOrphanVault) {
        throw new VaultExistsError();
      }
      addBreadcrumb('auth', 'vault.discarded', {by: 'registration'}, 'warning');
      logger.warn('vault.discarded', {by: 'registration'});
      await vault.destroy();
      failedOrphanVault = false;
    }
    // Peek, never consume here: consuming before the commit landed would make a
    // retry find nothing to migrate and leave the wallets without keys.
    const orphan = peekOrphanLegacyState();
    // Sealed entries of a vault that is gone (destroyed above, or earlier) can
    // never be read again, and a later unlock would fail on them. The orphan
    // path rewrites the slices under the new key, so there only the others go
    // (walletConnectStorage).
    for (const key of await listSealedKeys()) {
      if (discardExistingVault || !orphan || !key.startsWith('persist:')) {
        await sealedStorage.removeItem(key);
      }
    }
    await vault.createVault(password);
    const stateKey = await vault.getStateKey();
    if (orphan) {
      try {
        await commitOrphanLegacyMigration(stateKey);
      } catch (error) {
        failedOrphanVault = true;
        vault.lock();
        throw error;
      }
    }
    unsealStorage(stateKey);
    sealedRehydrated = true;
    if (orphan) {
      // reset() first: it also drops any pending snapshot. The vault already
      // holds exactly this payload, so the hydrate's write is skipped.
      vaultSync.reset();
      rehydrateOrphanLegacyState(dispatch, orphan);
      vaultSync.markSynced(orphan.vaultPayload);
      consumeOrphanLegacyState();
    }
    enableSealedWrites();
    dispatch(vaultUnlocked());
    addBreadcrumb('auth', 'vault.created', {});
    // Same post-unlock initialisation as a login: the master client id must
    // exist before the first wallet is created (registerUserAPI, logging user
    // context), and orphaned legacy wallets need the privacy-mode / hidden
    // wallet housekeeping that runs on every unlock.
    runPostUnlockThunks(dispatch);
  };

/**
 * Zeroise on lock (Phase 5). Idle lock and logout route to /auth/login; before
 * that, drop every secret from memory: the DEK and state key in the vault,
 * the sealed adapter's key (writes pause until re-login), the mnemonics /
 * private keys on the in-memory wallets, vaultSync's copy of what it wrote
 * last, and the Lightning connections (each holds its wallet's phrase).
 * Non-secret state stays so the page can still render behind the lock;
 * re-login hydrates the secrets back.
 */
export const lockSession = () => async dispatch => {
  if (dispatch(forgetUnaddedScan())) {
    await persistor.flush().catch(() => {});
  }
  await vaultSync.flush().catch(() => {});
  dispatch(clearWalletSecrets());
  // It holds the payload it wrote last. After the dispatch, which stages a
  // write; the next sign-in gives it the vault's payload again.
  vaultSync.reset();
  resetHiddenWalletVault();
  sealStorage();
  vault.lock();
  dispatch(vaultLocked());
  clearPhraseAccess();
  addBreadcrumb('auth', 'vault.locked', {});
  // Not waited for: a connection that hangs must not keep the other tabs open
  // (logOutAllTabs tells them when this is done).
  disconnectAllLightning().catch(error =>
    captureError(error, {tags: {area: 'lightning', op: 'disconnect_on_lock'}}),
  );
};

/** Another tab logged out: the same here, without telling it back. */
export const lockWithOtherTab = () => async dispatch => {
  if (vault.isUnlocked()) {
    await dispatch(lockSession());
  }
};

/**
 * Another tab deleted a wallet. This tab's list is older than the saved one and
 * must not be written over it, so its writes stop, it locks, and the next
 * sign-in reads the saved list again.
 */
export const followWalletDeletion = () =>
  readWalletsAgain('A wallet was deleted in another tab.');

/** Another tab changed the code of a hidden wallet. Its name is not said. */
export const followWalletCodeChange = () =>
  readWalletsAgain('Your wallets were changed in another tab.');

const readWalletsAgain = message => async dispatch => {
  sealStorage();
  dropStartedSaves(`persist:${SEALED_PERSIST_CONFIGS.wallets.key}`);
  sealedRehydrated = false;
  if (vault.isUnlocked()) {
    showToast({
      type: 'warningToast',
      title: 'Sign in again',
      message,
    });
    await dispatch(lockSession());
  }
};

/**
 * Another tab deletes all data: nothing of this tab may be written any more,
 * and its databases must be closed. Nothing is flushed, unlike lockSession.
 */
export const stopForWipe = () => async dispatch => {
  persistor.pause();
  vaultSync.reset();
  sealStorage();
  stopDatabases();
  dispatch(clearWalletSecrets());
  resetHiddenWalletVault();
  vault.lock();
  dispatch(vaultLocked());
  // The lock above can have staged a vault write of its own.
  vaultSync.reset();
  await Promise.all([
    secureStore.close(),
    stateDatabase.close(),
    disconnectAllLightning(),
  ]);
};

export const isInvalidPassword = error =>
  error?.code === VAULT_ERROR_CODES.INVALID_PASSWORD;

export const isUnlockedForWrites = () =>
  vault.isUnlocked() && isSealedWritable();

/** vaultRecovery rebuilt the wallets in memory: the sealed slices count as loaded. */
export const markSealedSlicesLoaded = () => {
  sealedRehydrated = true;
};

// Test hook only.
export const __resetUnlockFlowForTests = () => {
  sealedRehydrated = false;
  failedOrphanVault = false;
};
