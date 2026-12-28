import {useEffect, useState} from 'react';
import {useSelector} from 'react-redux';
import {getDisableMessage} from 'dok-wallet-blockchain-networks/redux/cryptoProviders/cryptoProvidersSelectors';
import {isPaymentRunning} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSelector';

// Longer than any payment waits for its confirmation: a flag that stays on
// must not keep the wallet open.
const PAYMENT_LIMIT_MS = 3 * 60 * 1000;

/**
 * Whether the text of the server is shown instead of the wallet. A payment on
 * its way is shown to its end first.
 */
export const useIsDisabled = () => {
  const isDisabled = !!useSelector(getDisableMessage);
  const isPaying = useSelector(isPaymentRunning);
  const [isTooLong, setIsTooLong] = useState(false);
  useEffect(() => {
    if (!isPaying) {
      return undefined;
    }
    const timer = setTimeout(() => setIsTooLong(true), PAYMENT_LIMIT_MS);
    return () => {
      clearTimeout(timer);
      setIsTooLong(false);
    };
  }, [isPaying]);
  return isDisabled && (!isPaying || isTooLong);
};
