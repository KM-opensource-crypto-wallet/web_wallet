// "Reset Wallet" removes every wallet of the account; the account and its
// password stay. The other open tabs stop writing at once (tabSync RESET) and
// log in again only once this tab has saved the empty wallet list (RESET_DONE),
// so none of them can write the old wallets back or read them at login.
// Connected sites and Lightning are let go (best effort) before the wallets
// are removed, and what Lightning stored is deleted at the end.
import {resetWallet} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {disconnectAllWalletConnectSessions} from 'dok-wallet-blockchain-networks/service/walletconnect';
import {
  disconnectAllLightning,
  removeLightningStorage,
} from 'myWallet/lightningSessions';
import {persistor, vaultSync} from 'redux/store';
import {TAB_MESSAGES, tellOtherTabs} from 'security/tabSync';

const WALLET_CONNECT_TIMEOUT_MS = 3000;

export const resetWalletAllTabs = () => async dispatch => {
  tellOtherTabs(TAB_MESSAGES.RESET);
  await disconnectAllWalletConnectSessions({
    timeoutMs: WALLET_CONNECT_TIMEOUT_MS,
  }).catch(() => {});
  await disconnectAllLightning().catch(() => {});
  dispatch(resetWallet());
  await Promise.all([persistor.flush(), vaultSync.flush()]).catch(() => {});
  tellOtherTabs(TAB_MESSAGES.RESET_DONE);
  // The payments of the removed wallets, which the library keeps readable.
  // Not waited for: another tab can still hold its database for a while.
  removeLightningStorage().catch(error =>
    console.warn('Lightning data not removed', error?.message),
  );
};

// How long another tab waits for RESET_DONE before it logs in again anyway
// (the tab that reset was closed meanwhile).
export const RESET_WAIT_MS = 20 * 1000;

/**
 * For the other tabs: `onReset` stops this tab's writes (`stop`), and the
 * page goes to the login (`goToLogin`) once the reset is saved (`onResetDone`)
 * or RESET_WAIT_MS later, and never before `stop` has finished.
 */
export const createResetFollower = ({stop, goToLogin}) => {
  let stopping = Promise.resolve();
  let timer = null;
  let hasLeft = false;
  const goOnce = () => {
    if (!hasLeft) {
      hasLeft = true;
      goToLogin();
    }
  };
  const leave = () => {
    clearTimeout(timer);
    stopping.then(goOnce, goOnce);
  };
  return {
    onReset: () => {
      // Started right away; a failure is the caller's to report.
      stopping = new Promise(resolve => resolve(stop())).catch(() => {});
      clearTimeout(timer);
      timer = setTimeout(leave, RESET_WAIT_MS);
    },
    onResetDone: leave,
    dispose: () => clearTimeout(timer),
  };
};
