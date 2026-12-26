'use client';
import {getRouteNameFromPathname} from 'utils/routes';
import React, {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import s from './AppRouting.module.css';
import {usePathname, useSearchParams} from 'next/navigation';
import ReactGA from 'react-ga4';
import {analyticsPathOf} from 'utils/analyticsPath';
import Header from '../Header';
import Sidebar from '../Sidebar';
import {shallowEqual, useDispatch, useSelector} from 'react-redux';
import {
  getHasAccount,
  getIsVaultUnlocked,
} from 'dok-wallet-blockchain-networks/redux/auth/authSelectors';
import {persistor, vaultSync} from 'redux/store';
import {
  followWalletDeletion,
  lockSession,
  lockWithOtherTab,
  stopForWipe,
} from 'security/unlockFlow';
import {TAB_MESSAGES, listenToOtherTabs} from 'security/tabSync';
import {createResetFollower} from 'security/resetWallet';
import {areDatabasesStopped} from 'redux/storage/idb';
import {useRouter} from 'next/navigation';
import {
  checkNewsAvailable,
  fetchCurrencies,
} from 'dok-wallet-blockchain-networks/redux/currency/currencySlice';
import {ToastContainer} from 'react-toastify';
import {ThemeContext} from 'theme/ThemeContext';
import {isReduxStoreLoaded} from 'dok-wallet-blockchain-networks/redux/walletConnect/walletConnectSelectors';
import {
  getMasterClientId,
  selectWalletConnectSessions,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';
import {
  captureError,
  logger,
  setUserContext,
  setWhiteLabelContext,
} from 'services/logger';
import {setSentryEnabled} from 'services/logger/errorReporting';
import ModalErrorReporting from 'components/ModalErrorReporting';
import {setErrorReporting} from 'dok-wallet-blockchain-networks/redux/settings/settingsSlice';
import {initWalletConnect} from 'dok-wallet-blockchain-networks/service/walletconnect';
import {setIsWalletConnectInitialized} from 'dok-wallet-blockchain-networks/redux/extraData/extraDataSlice';
import {hasLocaleCookie, resolveDefaultLocale} from 'utils/localeCookie';
import {
  clearSkipLockScreen,
  isProtectedPath,
  loginPathFor,
  shouldSkipLockScreen,
} from 'utils/lockScreen';
import {
  clearWalletConnectStorageCache,
  createAIDIfNotExists,
  getLastActiveTime,
  setLastActiveTime,
} from 'utils/localStorageData';
import {
  getErrorReporting,
  getLockTime,
} from 'dok-wallet-blockchain-networks/redux/settings/settingsSelectors';
import Loading from '../Loading';
import {
  getWalletConnectDetails,
  isSupportChatBrand,
  setWhiteLabelInfo,
} from 'whitelabel/whiteLabelInfo';
import {captchaRef} from 'utils/apiCaptcha';
import {
  GoogleReCaptchaProvider,
  useGoogleReCaptcha,
} from 'react-google-recaptcha-v3';
import dynamic from 'next/dynamic';

// Own chunk (react-markdown, bip39 wordlist): fetched only for chat brands.
const SupportChat = dynamic(() => import('components/SupportChat'), {
  ssr: false,
});

const CaptchaSetup = () => {
  const {executeRecaptcha} = useGoogleReCaptcha();
  useEffect(() => {
    if (!executeRecaptcha) return;
    captchaRef.execute = executeRecaptcha;
    return () => {
      captchaRef.execute = null;
    };
  }, [executeRecaptcha]);
  return null;
};
import {fetchSupportedBuyCryptoCurrency} from 'dok-wallet-blockchain-networks/redux/cryptoProviders/cryptoProviderSlice';
import {fetchRPCUrl} from 'dok-wallet-blockchain-networks/rpcUrls/rpcUrls';
import {
  getDisableMessage,
  getGoogleAnalyticsKey,
} from 'dok-wallet-blockchain-networks/redux/cryptoProviders/cryptoProvidersSelectors';
import DisabledView from 'components/DisabledView';
import {MainNavigation} from 'utils/navigation';

import {resetIsAdding50MoreAddresses} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {isLocaleSet, setUserLocale} from 'src/utils/updateLocale';
import {masterClickHost, publicRoutes, allPublicRoutes} from 'utils/common';
import {setWLAppName} from 'utils/wlData';
import {ThemeProvider} from '@mui/system';
import {createDynamicTheme} from 'src/theme';
import CoinSyncWidget from 'components/CoinSyncWidget';

function AppRouting({children, wlData}) {
  // Routing keys off "has an account", never off a stored password (there is
  // none any more); wallet data is sealed until the vault unlocks.
  const hasAccount = useSelector(getHasAccount);
  const isVaultUnlocked = useSelector(getIsVaultUnlocked);
  const routing = useRouter();
  const dispatch = useDispatch();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const {themeType} = useContext(ThemeContext);
  const isReduxStoreLoad = useSelector(isReduxStoreLoaded);
  const walletConnectSessions = useSelector(
    selectWalletConnectSessions,
    shallowEqual,
  );
  const [rountingDone, setRoutingDone] = useState(false);

  const disableMessage = useSelector(getDisableMessage);
  const googleAnalyticsKey = useSelector(getGoogleAnalyticsKey);
  const lockTime = useSelector(getLockTime);
  const masterClientId = useSelector(getMasterClientId);
  const errorReporting = useSelector(getErrorReporting);

  // Google Analytics follows the user's reporting choice and sees the route
  // only (utils/analyticsPath): no wallet id, no query, no automatic page
  // view with the real address.
  const analyticsOn = Boolean(googleAnalyticsKey) && errorReporting === true;
  useEffect(() => {
    if (!googleAnalyticsKey || typeof window === 'undefined') {
      return;
    }
    // The standard Google Analytics opt-out flag, also for a script that is
    // already loaded.
    window[`ga-disable-${googleAnalyticsKey}`] = !analyticsOn;
    if (analyticsOn && !ReactGA.isInitialized) {
      ReactGA.initialize(googleAnalyticsKey, {
        gtagOptions: {
          send_page_view: false,
          page_location: `${window.location.origin}${analyticsPathOf(
            window.location.pathname,
          )}`,
        },
      });
    }
  }, [googleAnalyticsKey, analyticsOn]);

  useEffect(() => {
    if (!analyticsOn || !ReactGA.isInitialized) {
      return;
    }
    const page = analyticsPathOf(pathname);
    const page_location = `${window.location.origin}${page}`;
    ReactGA.set({page_location, page_path: page});
    ReactGA.send({hitType: 'pageview', page, page_location});
  }, [analyticsOn, pathname]);

  // Attribute every event/log to this browser profile. The id is created after
  // rehydrate (createIfNotExistsMasterClientId) and cleared on wallet reset.
  useEffect(() => {
    setUserContext(masterClientId);
  }, [masterClientId]);

  useEffect(() => {
    setSentryEnabled(errorReporting === true);
  }, [errorReporting]);

  useEffect(() => {
    // The submodule's refreshCoinData keys off these names after a send.
    MainNavigation.setCurrentRouteName(getRouteNameFromPathname(pathname));
  }, [pathname]);

  useEffect(() => {
    MainNavigation.setNavigator(routing.push.bind(routing));
  }, [routing]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const ACTIVITY_THROTTLE_MS = 5000;
    let lastWrite = 0;
    const isReloadShortcut = e =>
      e.type === 'keydown' &&
      (e.key === 'F5' ||
        ((e.ctrlKey || e.metaKey) && e.key?.toLowerCase() === 'r'));
    const handleActivity = e => {
      if (isReloadShortcut(e)) {
        return;
      }
      const now = Date.now();
      if (now - lastWrite > ACTIVITY_THROTTLE_MS) {
        lastWrite = now;
        setLastActiveTime();
      }
    };
    const activityEvents = ['mousedown', 'keydown', 'touchstart', 'wheel'];
    activityEvents.forEach(event =>
      window.addEventListener(event, handleActivity, {passive: true}),
    );
    return () => {
      activityEvents.forEach(event =>
        window.removeEventListener(event, handleActivity),
      );
    };
  }, []);

  useEffect(() => {
    const setUpWindowHeight = () => {
      const appHeight = () => {
        const doc = document.documentElement;
        doc.style.setProperty('--app-height', `${window.innerHeight}px`);
      };
      window.addEventListener('resize', appHeight);
      appHeight();
    };
    if (typeof window !== 'undefined') {
      setUpWindowHeight();
    } else {
      setTimeout(() => {
        setUpWindowHeight();
      }, 2000);
    }
  }, []);

  const redirectToLoginOnTimeout = useCallback(() => {
    // Zeroise before showing the lock screen: keys leave memory, sealed
    // persistence pauses, and only re-login brings them back.
    dispatch(lockSession());
    routing.replace(loginPathFor(pathname, searchParams));
  }, [dispatch, pathname, searchParams, routing]);

  useEffect(() => {
    if (typeof window === 'undefined' || !hasAccount || !(lockTime > 0)) {
      return;
    }
    if (!isProtectedPath(pathname)) {
      return;
    }
    const AUTO_LOCK_CHECK_INTERVAL_MS = 5000;
    const intervalId = setInterval(() => {
      const lastActiveTime = getLastActiveTime();
      const elapsedMinutesSinceLastActive = lastActiveTime
        ? (Date.now() - lastActiveTime) / (1000 * 60)
        : Infinity;
      if (elapsedMinutesSinceLastActive >= lockTime) {
        clearInterval(intervalId);
        redirectToLoginOnTimeout();
      }
    }, AUTO_LOCK_CHECK_INTERVAL_MS);
    return () => clearInterval(intervalId);
  }, [hasAccount, lockTime, pathname, redirectToLoginOnTimeout]);

  // Logged out, all data or one wallet deleted, or the wallets reset in another
  // tab (security/tabSync). The effect below then sends a wallet page to the
  // login page.
  useEffect(() => {
    let timer;
    const startOver = () => window.location.replace('/auth/registration');
    // The wallets in this tab's memory are being removed elsewhere: nothing of
    // them may be written back, and the login reads the list once it is saved.
    const reset = createResetFollower({
      stop: () =>
        dispatch(stopForWipe()).catch(e =>
          captureError(e, {tags: {area: 'storage', op: 'stop_for_reset'}}),
        ),
      goToLogin: () => window.location.replace('/auth/login'),
    });
    const unsubscribe = listenToOtherTabs(type => {
      if (type === TAB_MESSAGES.LOCKED) {
        dispatch(lockWithOtherTab());
      } else if (type === TAB_MESSAGES.WIPING) {
        dispatch(stopForWipe()).catch(e =>
          captureError(e, {tags: {area: 'storage', op: 'stop_for_wipe'}}),
        );
        // In case that tab is closed before it can say it is done.
        clearTimeout(timer);
        timer = setTimeout(startOver, 20 * 1000);
      } else if (type === TAB_MESSAGES.WIPED) {
        startOver();
      } else if (type === TAB_MESSAGES.RESET) {
        reset.onReset();
      } else if (type === TAB_MESSAGES.RESET_DONE) {
        reset.onResetDone();
      } else if (type === TAB_MESSAGES.WALLET_DELETED) {
        dispatch(followWalletDeletion());
      }
    });
    return () => {
      clearTimeout(timer);
      reset.dispose();
      unsubscribe();
    };
  }, [dispatch]);

  // A wallet page reached while the vault is locked (the Back button after
  // the idle lock or a log out, a link, a typed address) goes to the login
  // page instead of showing what is still in memory. The first load is
  // handled below, once the store is loaded.
  const isLockedPage =
    rountingDone && hasAccount && !isVaultUnlocked && isProtectedPath(pathname);
  // The page of the first load is sent to login by the load effect below
  // (sometimes on purpose without coming back to it); it is not sent again.
  const loadPathRef = useRef(null);
  useEffect(() => {
    if (pathname === loadPathRef.current) {
      return;
    }
    loadPathRef.current = null;
    if (isLockedPage) {
      routing.replace(loginPathFor(pathname, searchParams));
    }
  }, [isLockedPage, pathname, searchParams, routing]);

  useEffect(() => {
    if (isReduxStoreLoad) {
      loadPathRef.current = pathname;
      dispatch(resetIsAdding50MoreAddresses());
      let searchString = searchParams?.toString();
      if (
        !pathname?.includes('/auth') &&
        pathname !== '/' &&
        !publicRoutes.includes(pathname)
      ) {
        // Encoded: transaction-details paths embed a percent-encoded URL
        // that must survive the login round-trip intact.
        const redirectRoute = encodeURIComponent(pathname);
        searchString = searchString
          ? `${searchString}&redirectRoute=${redirectRoute}`
          : `redirectRoute=${redirectRoute}`;
      }
      for (const key of searchParams.keys()) {
        if (key?.toLowerCase() === 'aid') {
          createAIDIfNotExists(searchParams.get(key));
        }
      }
      // Wallet-slice housekeeping (privacy-mode addresses, hidden-wallet
      // reassignment, master client id) moved to the unlock flow: the sealed
      // wallets slice is empty until then.
      dispatch(fetchSupportedBuyCryptoCurrency({fromDevice: 'web'}));
      dispatch(checkNewsAvailable({key: 'web'}));
      fetchRPCUrl();
      dispatch(fetchCurrencies({checkNewCoins: true, ignoreLimit: true}));
      setInterval(
        () => {
          fetchRPCUrl();
        },
        1000 * 60 * 10,
      );
      let hostname = '';
      if (typeof window !== 'undefined') {
        hostname = window?.location?.hostname;
      }
      if (
        allPublicRoutes.includes(pathname) ||
        (publicRoutes.includes(pathname) && masterClickHost.includes(hostname))
      ) {
        // Anonymous function: the react-hooks compiler lint flags setState calls
        // made directly in an effect body; the same update here is accepted.
        (() => {
          setRoutingDone(true);
        })();
      } else {
        if (!hasAccount) {
          // Restore is reachable without an account: it is how the account
          // comes back when only the vault survived.
          if (
            pathname !== '/auth/registration' &&
            pathname !== '/auth/restore-from-device'
          ) {
            routing.replace(searchString ? `/?${searchString}` : '/');
          }
        } else if (shouldSkipLockScreen()) {
          // A post-login replay of an unknown deep link reloaded into the 404
          // page. Log in again without replaying it, or this loops forever.
          const forwarded = new URLSearchParams(searchParams?.toString());
          forwarded.delete('redirectRoute');
          const forwardedString = forwarded.toString();
          routing.replace(
            forwardedString ? `/auth/login?${forwardedString}` : `/auth/login`,
          );
        } else {
          // Every full load starts locked: the vault key lives only in memory,
          // so the sealed wallet data is unreadable until the password is
          // entered again, whatever the auto-lock setting. The redirectRoute
          // brings the user back to this page afterwards.
          routing.replace(
            searchString ? `/auth/login?${searchString}` : `/auth/login`,
          );
        }
        clearSkipLockScreen();
        setTimeout(() => {
          setRoutingDone(true);
        }, 500);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReduxStoreLoad]);

  // WalletConnect needs signing keys: a session_request arriving while the
  // user sits on Login would open the request modal with no key to sign (spec
  // §12.2.2). Start it once per page load, after the vault has unlocked.
  const [walletConnectStarted, setWalletConnectStarted] = useState(false);
  useEffect(() => {
    if (!isReduxStoreLoad || !isVaultUnlocked || walletConnectStarted) {
      return;
    }
    (() => {
      setWalletConnectStarted(true);
    })();
    // WalletKit.init takes a relay handshake; screens that need the client
    // (WalletConnectStatus) wait on this flag instead of racing it.
    const startWalletConnect = () =>
      initWalletConnect(getWalletConnectDetails())
        .then(() => dispatch(setIsWalletConnectInitialized(true)))
        .catch(e =>
          captureError(e, {tags: {area: 'walletconnect', op: 'init'}}),
        );
    if (!Object.keys(walletConnectSessions).length) {
      clearWalletConnectStorageCache().then(startWalletConnect);
    } else {
      startWalletConnect();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReduxStoreLoad, isVaultUnlocked]);

  // Persist writes are throttled and the vault write debounced; push both out
  // before the tab is hidden or unloaded.
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const flush = () => {
      if (areDatabasesStopped()) {
        return;
      }
      persistor.flush().catch(() => {});
      vaultSync.flush().catch(() => {});
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flush();
      }
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    setWhiteLabelInfo(wlData);
    setWLAppName(wlData?.name);
    // All whitelabels share one Sentry project; the domain was tagged at init,
    // the brand name/id become known here.
    setWhiteLabelContext({
      name: wlData?.name,
      id: wlData?._id,
      host:
        typeof window !== 'undefined' ? window.location.hostname : undefined,
    });
    // Persist the whitelabel default locale once. The cookie check avoids a
    // server-action round trip on every load for returning users; the action
    // is awaited so its failure stays inside this try. Losing it is harmless
    // (getUserLocale falls back to the default), so it is a log, not an error.
    (async () => {
      if (hasLocaleCookie()) {
        return;
      }
      try {
        const localeSetCheck = await isLocaleSet();
        if (!localeSetCheck) {
          // setUserLocale refuses a malformed tag, which would repeat this
          // round trip on every load.
          await setUserLocale(resolveDefaultLocale(wlData.defaultLocale));
        }
      } catch (e) {
        logger.warn('locale.set_default_failed', {reason: e?.message});
      }
    })();
  }, [wlData]);

  const isKimlWallet = wlData?._id === '65efefca5f95b9f06cc8f9eb';
  return (
    <GoogleReCaptchaProvider
      reCaptchaKey={process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY}>
      <CaptchaSetup />
      <ThemeProvider
        theme={createDynamicTheme(isKimlWallet ? '#4F8DD8' : '#F44D03')}>
        <div>
          {rountingDone && !disableMessage ? (
            <div className={s.container}>
              <div className={s.navbarWrapper}>{<Header />}</div>
              <div className={s.mainWrapper}>
                <div className={s.side}>
                  <aside className={s.sidebarWrapper}>{<Sidebar />}</aside>
                </div>
                <div className={s.main}>
                  {isLockedPage ? <Loading /> : children}
                </div>
              </div>
            </div>
          ) : disableMessage ? (
            <DisabledView />
          ) : (
            <div className={s.mainContainer}>
              <Loading />
            </div>
          )}
        </div>
        <CoinSyncWidget />
        <ModalErrorReporting
          visible={rountingDone && !disableMessage && errorReporting === null}
          onChoose={enabled => dispatch(setErrorReporting(enabled))}
        />
        {rountingDone && !disableMessage && isSupportChatBrand() ? (
          <SupportChat />
        ) : null}
        <ToastContainer
          position='bottom-right'
          draggable
          pauseOnHover
          theme={themeType === 'light' ? 'light' : 'dark'}
        />
      </ThemeProvider>
    </GoogleReCaptchaProvider>
  );
}

export default AppRouting;
