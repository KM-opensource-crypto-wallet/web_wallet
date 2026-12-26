'use client';
import {authRoutes, stripTrailingSlash} from 'utils/routes';
import React, {useEffect} from 'react';
import {useParams, usePathname, useRouter} from 'next/navigation';
import {useDispatch, useSelector} from 'react-redux';
import {
  hasVisibleWallet,
  isWalletHiddenAndLocked,
  selectAllWallets,
  selectCurrentWalletClientId,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';
import {setCurrentWalletClientId} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {isReduxStoreLoaded} from 'dok-wallet-blockchain-networks/redux/walletConnect/walletConnectSelectors';
import {getHasAccount} from 'dok-wallet-blockchain-networks/redux/auth/authSelectors';

// Routes that manage a wallet without making it the active one - e.g. hiding,
// scanning, or backing up another wallet from its Edit screen while a
// different wallet stays selected everywhere else in the app.
const NON_ACTIVATING_ROUTE_SUFFIXES = [
  '/home/coin-sync',
  '/wallets/hide-wallet',
  '/verify/verify-create',
  '/verify/verify-screen',
];

export default function WalletScopedLayout({children}) {
  const {clientId} = useParams();
  const router = useRouter();
  const pathname = usePathname();
  const dispatch = useDispatch();
  const isStoreLoaded = useSelector(isReduxStoreLoaded);
  const allWallets = useSelector(selectAllWallets);
  const currentWalletClientId = useSelector(selectCurrentWalletClientId);
  const hasPassword = useSelector(getHasAccount);
  const hasWallets = useSelector(hasVisibleWallet);

  useEffect(() => {
    if (!isStoreLoaded) {
      return;
    }
    // No wallets at all (reset, or the last one deleted), or only hidden ones,
    // while still on a wallet page: the /home forwarder has nothing to resolve
    // to, so go to login, which continues to create/import. Without a password
    // AppRouting owns the onboarding redirect.
    if (!hasWallets) {
      if (hasPassword) {
        router.replace(authRoutes.login);
      }
      return;
    }
    // A hidden (locked) wallet is treated as absent: its URL survives a
    // refresh via the login redirectRoute, a bookmark or the back button, and
    // activating it here would undo the relock that unlock just applied.
    const wallet = allWallets.find(item => item?.clientId === clientId);
    if (!wallet || isWalletHiddenAndLocked(wallet)) {
      router.replace('/home');
      return;
    }
    // next.config.js sets trailingSlash: true, so pathname ends in '/' - strip
    // it before comparing against the plain suffixes above.
    const normalizedPathname = stripTrailingSlash(pathname);
    const isNonActivatingRoute = NON_ACTIVATING_ROUTE_SUFFIXES.some(suffix =>
      normalizedPathname?.endsWith(suffix),
    );
    if (!isNonActivatingRoute && clientId !== currentWalletClientId) {
      dispatch(setCurrentWalletClientId(clientId));
    }
  }, [
    clientId,
    pathname,
    allWallets,
    hasWallets,
    currentWalletClientId,
    hasPassword,
    isStoreLoaded,
    dispatch,
    router,
  ]);

  // Draw nothing for a hidden (locked) wallet while the effect above
  // redirects: its pages (the recovery phrase among them) must not render
  // even for a moment.
  const urlWallet = allWallets?.find(item => item?.clientId === clientId);
  if (urlWallet && isWalletHiddenAndLocked(urlWallet)) {
    return null;
  }
  return children;
}
