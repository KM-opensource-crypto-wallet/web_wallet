/*
 * Lightning (Breez) connections, as seen from lock, sign-out, hiding and wipe.
 *
 * Each connected SDK holds a wallet's recovery phrase in memory and keeps
 * working on its own, so it must be closed when the session ends.
 * wallet-lightning.service registers how to close them when it first loads.
 * Nothing can be connected before that, so the callers of this module never
 * load the SDK themselves.
 */
import {createListenerMiddleware} from '@reduxjs/toolkit';
import {deleteDatabase, isIndexedDbAvailable} from 'redux/storage/idb';

// The SDK's storage root (`withDefaultStorage`). It keeps one IndexedDB
// database per wallet and network under it, named
// `<root>/<network>/<8 hex of the wallet id>`, plus a `-tree` one each.
export const LIGHTNING_STORAGE_DIR = './.data';

export const isLightningDatabaseName = name =>
  typeof name === 'string' &&
  (name === LIGHTNING_STORAGE_DIR ||
    name.startsWith(`${LIGHTNING_STORAGE_DIR}/`));

let closeAll = null;

/** For wallet-lightning.service only. */
export const registerLightningSessions = close => {
  closeAll = close;
};

/** Closes every Lightning connection. Failures are reported, never thrown. */
export const disconnectAllLightning = async () => {
  if (closeAll) {
    await closeAll();
  }
};

/**
 * Store listener: when a hidden wallet's keys leave memory
 * (walletsSlice.clearWalletKeys, dispatched by the vaultSync hiding listener
 * once they are sealed), its Lightning connection, which holds the same
 * recovery phrase, is closed too. All connections close; the visible wallet's
 * connects again on its next use.
 */
export const createCloseLightningOnHide = keysClearedAction => {
  const listener = createListenerMiddleware();
  listener.startListening({
    actionCreator: keysClearedAction,
    effect: () => disconnectAllLightning(),
  });
  return listener;
};

/**
 * Deletes the SDK's databases ("delete all data"). Browsers without
 * `indexedDB.databases()` cannot list them; nothing is deleted there.
 */
export const removeLightningStorage = async () => {
  if (!isIndexedDbAvailable() || typeof indexedDB.databases !== 'function') {
    return;
  }
  const names = (await indexedDB.databases())
    .map(database => database?.name)
    .filter(isLightningDatabaseName);
  const results = await Promise.allSettled(
    names.map(name => deleteDatabase(name)),
  );
  const failed = results.find(result => result.status === 'rejected');
  if (failed) {
    throw failed.reason;
  }
};
