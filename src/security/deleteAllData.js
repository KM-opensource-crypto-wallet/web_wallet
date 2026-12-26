import {signOut} from 'next-auth/react';
import {logOutSuccess} from 'dok-wallet-blockchain-networks/redux/auth/authSlice';
import {resetBatchTransactions} from 'dok-wallet-blockchain-networks/redux/batchTransaction/batchTransactionSlice';
import {resetCurrentTransferData} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice';
import {resetWallet} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {disconnectAllWalletConnectSessions} from 'dok-wallet-blockchain-networks/service/walletconnect';
import {wipeAllLocalData} from 'redux/storage/wipe';
import {persistor} from 'redux/store';
import {TAB_MESSAGES, tellOtherTabs} from 'security/tabSync';
import {withWipeLock} from 'security/wipeLock';
import {captureError} from 'services/logger';

const WALLET_CONNECT_TIMEOUT_MS = 3000;
const GOOGLE_SIGN_OUT_TIMEOUT_MS = 5000;

const signOutOfGoogle = () =>
  Promise.race([
    signOut({redirect: false}),
    new Promise(resolve => setTimeout(resolve, GOOGLE_SIGN_OUT_TIMEOUT_MS)),
  ]);

/**
 * "Forgot password", and "Wallet Reset on Failure" after too many wrong
 * passwords: the vault cannot be opened any more, so the account, its wallets,
 * the vault and every local trace go (seed phrase or nothing). Ends on the
 * registration page.
 */
export const deleteAllData = () => dispatch =>
  withWipeLock(() => runWipe(dispatch));

const runWipe = async dispatch => {
  // Other open tabs stop writing and let go of the databases first.
  tellOtherTabs(TAB_MESSAGES.WIPING);
  // Connected sites are told the wallet is gone, and the Google session used
  // for Drive backups ends with the account. Both best effort.
  await disconnectAllWalletConnectSessions({
    timeoutMs: WALLET_CONNECT_TIMEOUT_MS,
  }).catch(() => {});
  await signOutOfGoogle().catch(error =>
    captureError(error, {
      level: 'warning',
      tags: {area: 'backup', op: 'google_sign_out', from: 'wipe'},
    }),
  );
  // Pause redux-persist first so the resets below cannot stage writes that
  // would re-open the databases while the wipe deletes them.
  persistor.pause();
  dispatch(logOutSuccess());
  dispatch(resetWallet());
  dispatch(resetCurrentTransferData());
  dispatch(resetBatchTransactions());
  try {
    await wipeAllLocalData({persistor});
  } catch (e) {
    captureError(e, {tags: {area: 'storage', op: 'wipe'}});
  }
  tellOtherTabs(TAB_MESSAGES.WIPED);
  // Full page load, not a client-side push: it drops every IndexedDB
  // connection (a delete blocked by one only completes then) and boots the
  // empty profile from scratch instead of the reset in-memory store.
  window.location.replace('/auth/registration');
};
