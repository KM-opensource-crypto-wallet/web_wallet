import {useEffect, useState} from 'react';
import {useStore} from 'react-redux';
import {createRetryingTasks} from 'dok-wallet-blockchain-networks/helper/retryingTasks';
import {fetchSupportedBuyCryptoCurrency} from 'dok-wallet-blockchain-networks/redux/cryptoProviders/cryptoProviderSlice';
import {
  checkNewsAvailable,
  fetchCurrencies,
} from 'dok-wallet-blockchain-networks/redux/currency/currencySlice';
import {fetchRPCUrl} from 'dok-wallet-blockchain-networks/rpcUrls/rpcUrls';

const MINUTE = 60 * 1000;

const createLaunchTasks = ({dispatch}) => [
  // Disabled, and the settings of the brand.
  {
    run: () =>
      dispatch(
        fetchSupportedBuyCryptoCurrency({
          fromDevice: 'web',
          isBackground: true,
        }),
      ).unwrap(),
    refreshMs: 10 * MINUTE,
  },
  {run: fetchRPCUrl, refreshMs: 10 * MINUTE},
  {run: () => dispatch(checkNewsAvailable({key: 'web'})).unwrap()},
  {
    run: () =>
      dispatch(
        fetchCurrencies({checkNewCoins: true, ignoreLimit: true}),
      ).unwrap(),
  },
];

// Only a certain "no" of the browser counts as offline.
const isPaused = () =>
  navigator.onLine === false || document.visibilityState === 'hidden';

/**
 * What every load of the page asks the server for, once the store is ready. A
 * new call belongs in the list above, and its promise must reject when it
 * failed: then it is repeated until it worked. The phone has the same hook.
 */
export const useLaunchTasks = isReady => {
  const store = useStore();
  const [tasks] = useState(() => createRetryingTasks(createLaunchTasks(store)));

  useEffect(() => {
    const update = () => tasks.setPaused(isPaused());
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [tasks]);

  useEffect(() => {
    if (!isReady) {
      return undefined;
    }
    tasks.start();
    return tasks.stop;
  }, [isReady, tasks]);
};
