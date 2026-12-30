/*
 * Log out and "delete all data" count for every open tab of the wallet, not
 * only the one they were pressed in. The tabs talk over a BroadcastChannel
 * (same site, same browser); no key or wallet data is ever sent.
 *
 *  locked  another tab logged out: lock this one too.
 *  wiping  another tab started deleting everything: stop writing and let go
 *          of the databases, or they could not be deleted (or would come back).
 *  wiped   it is done: start over on the empty profile.
 *  reset   another tab is removing every wallet (Reset Wallet): stop
 *          writing and drop what is not written yet.
 *  reset_done  the empty wallet list is saved: log in again.
 *  wallet_deleted  another tab deleted a wallet: stop writing, lock, and read
 *          the saved wallet list again at the next login.
 *  wallet_code_changed  another tab set, changed or removed the code of a
 *          hidden wallet: the same, or this one would seal it with the old code.
 *  reports_on, reports_off  error reports were switched on or off.
 */
export const TAB_MESSAGES = Object.freeze({
  LOCKED: 'locked',
  WIPING: 'wiping',
  WIPED: 'wiped',
  RESET: 'reset',
  RESET_DONE: 'reset_done',
  WALLET_DELETED: 'wallet_deleted',
  WALLET_CODE_CHANGED: 'wallet_code_changed',
  REPORTS_ON: 'reports_on',
  REPORTS_OFF: 'reports_off',
});

const CHANNEL_NAME = 'dokwallet.session';

// One channel object per tab: it never hears its own messages.
let channel = null;
const getChannel = () => {
  if (!channel && typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(CHANNEL_NAME);
  }
  return channel;
};

export const tellOtherTabs = type => {
  try {
    getChannel()?.postMessage({type});
  } catch (e) {
    console.warn('could not reach the other tabs', e?.name);
  }
};

/** Calls `onMessage(type)` for what other tabs say; returns the unsubscribe. */
export const listenToOtherTabs = onMessage => {
  const target = getChannel();
  if (!target) {
    return () => {};
  }
  const handler = event => {
    const type = event?.data?.type;
    if (Object.values(TAB_MESSAGES).includes(type)) {
      onMessage(type);
    }
  };
  target.addEventListener('message', handler);
  return () => target.removeEventListener('message', handler);
};

// Test hook only.
export const __resetTabSyncForTests = () => {
  channel?.close();
  channel = null;
};
