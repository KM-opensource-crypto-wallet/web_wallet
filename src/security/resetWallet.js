// "Reset Wallet" removes every wallet of the account; the account and its
// password stay. The other open tabs drop what they have not written yet and
// start over at the login page (tabSync RESET), so none of them can write the
// old wallets back. Connected sites and Lightning are let go (best effort)
// before the wallets are removed.
import {resetWallet} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {disconnectAllWalletConnectSessions} from 'dok-wallet-blockchain-networks/service/walletconnect';
import {disconnectAllLightning} from 'myWallet/lightningSessions';
import {TAB_MESSAGES, tellOtherTabs} from 'security/tabSync';

const WALLET_CONNECT_TIMEOUT_MS = 3000;

export const resetWalletAllTabs = () => async dispatch => {
  tellOtherTabs(TAB_MESSAGES.RESET);
  await disconnectAllWalletConnectSessions({
    timeoutMs: WALLET_CONNECT_TIMEOUT_MS,
  }).catch(() => {});
  await disconnectAllLightning().catch(() => {});
  dispatch(resetWallet());
};
