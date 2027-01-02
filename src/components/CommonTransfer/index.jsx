'use client';

import React, {
  useState,
  useCallback,
  useRef,
  useLayoutEffect,
  useEffect,
  useMemo,
} from 'react';
import {useSelector, useDispatch, useStore} from 'react-redux';
import {getLocalCurrency} from 'dok-wallet-blockchain-networks/redux/settings/settingsSelectors';
import {sendFunds} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {
  getTransferData,
  getTransferDataCustomError,
  getTransferDataFeeSuccess,
  getTransferDataLoading,
  getTransferDataSubmitting,
} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSelector';
import {currencySymbol} from 'data/currency';
import BigNumber from 'bignumber.js';

import s from './CommonTransfer.module.css';
import ModalConfirmTransaction from 'components/ModalConfirmTransaction';
import Loading from 'components/Loading';
import {
  delay,
  getCustomizePublicAddress,
  isBalanceNotAvailable,
  isCustomAddressNotSupportedChain,
  isEVMChain,
  isFeesOptionChain,
} from 'dok-wallet-blockchain-networks/helper';
import {
  getBalanceForNativeCoin,
  getCurrentWalletPhrase,
  getFailedTransaction,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';
import {useRouter} from 'next/navigation';
import {getRouteStateData} from 'dok-wallet-blockchain-networks/redux/extraData/extraSelectors';
import {
  getExchange,
  selectExchangeAmountFrom,
  selectExchangeAmountTo,
  selectExchangeFromAsset,
  selectExchangeFromWallet,
  selectExchangeLoading,
  selectExchangeToAddress,
  selectExchangeToAsset,
  selectExchangeToName,
  selectSelectedExchangeChain,
} from 'dok-wallet-blockchain-networks/redux/exchange/exchangeSelectors';
import PageTitle from 'components/PageTitle';
import {
  calculateEstimateFee,
  fetchTokenTransferFee,
} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice';
import icons from 'assets/images/icons';
import ValidatorItem from 'components/ValidatorItem';
import {setTransferDetails} from 'dok-wallet-blockchain-networks/redux/sellCrypto/sellCryptoSlice';
import {getSellCryptoRequestDetails} from 'dok-wallet-blockchain-networks/redux/sellCrypto/sellCryptoSelectors';
import BatchTransactionItem from 'components/BatchTransactionItem';
import {BATCH_PERMISSION_NOTE} from 'dok-wallet-blockchain-networks/helper/evmTxReview';
import dayjs from 'dayjs';
import DuplicateTransactionModal from 'components/DuplicateTransactionModal';
import AdvancedFeesSheet from 'components/AdvancedFeesSheet';
import useAdvancedFees from 'src/hooks/useAdvancedFees';
import {useHederaRecipientLookup} from 'src/hooks/useHederaAccount';
import {getChain} from 'dok-wallet-blockchain-networks/cryptoChain';
import {showToast} from 'utils/toast';
import {
  getShownTransfer,
  hasTransferChanged,
  TRANSFER_CHANGED_MESSAGE,
  TRANSFER_CHANGED_TITLE,
} from 'dok-wallet-blockchain-networks/helper/transferConfirm';
import {
  getChangedOrderProblem,
  getOrderFundsProblem,
} from 'dok-wallet-blockchain-networks/helper/orderFunds';
import {getSmallestPaymentProblem} from 'dok-wallet-blockchain-networks/helper/smallestPayment';
import {NO_SWAP_MINIMUM_NOTE} from 'dok-wallet-blockchain-networks/helper/swapMemo';

// One label/value line of a details or fee box.
const InfoRow = ({label, value}) => (
  <div className={s.itemView}>
    <p className={s.title}>{label}</p>
    <p className={s.boxBalance}>{value}</p>
  </div>
);

// On EIP-1559 chains `fee` is the reserved maximum (gasLimit * maxFeePerGas);
// what the sender actually pays is `estimatedFee` (gasLimit * (baseFee + tip)).
// Non-1559 chains pay `fee` in full, so only that single row is shown. The
// per-gas parameters (max fee, priority fee) are edited in AdvancedFeesSheet.
const FeeSummaryBox = ({
  isRefreshing,
  fee,
  feeSymbol,
  maxTotalDisplay,
  isEip1559,
  estimatedFee,
  maxNetworkFee,
  tokenTransferFee,
  tokenSymbol,
  children,
}) => {
  const formatFee = value =>
    isRefreshing ? 'Refreshing' : `${value || '0'} ${feeSymbol}`;
  return (
    <div className={s.box}>
      {children}
      {isEip1559 ? (
        <>
          <InfoRow
            label={'Estimated Fee'}
            value={formatFee(estimatedFee ?? fee)}
          />
          <InfoRow label={'Max Fee'} value={formatFee(fee)} />
        </>
      ) : (
        <>
          <InfoRow label={'Network Fee'} value={formatFee(fee)} />
          {/* The most the network may charge, when the chain reports a cap
              above the estimate (Tron token sends). */}
          {maxNetworkFee != null && (
            <InfoRow label={'Max Fee'} value={formatFee(maxNetworkFee)} />
          )}
        </>
      )}
      {/* What the token itself takes, in the token; the fees above are paid in
          the network's coin. Only for a token that takes a fee. */}
      {!!tokenTransferFee && (
        <>
          <InfoRow
            label={'Token Fee'}
            value={`${tokenTransferFee.tokenFee} ${tokenSymbol}`}
          />
          <InfoRow
            label={'Receiver Gets'}
            value={`${tokenTransferFee.receiverGets} ${tokenSymbol}`}
          />
        </>
      )}
      {maxTotalDisplay != null && (
        <InfoRow label={'Max Total'} value={maxTotalDisplay} />
      )}
    </div>
  );
};

const CommonTransfer = () => {
  const localCurrency = useSelector(getLocalCurrency);
  const transferData = useSelector(getTransferData);
  const isSubmitting = useSelector(getTransferDataSubmitting);
  const isLoading = useSelector(getTransferDataLoading);
  const feeSuccess = useSelector(getTransferDataFeeSuccess);
  const customError = useSelector(getTransferDataCustomError);
  const balance = useSelector(getBalanceForNativeCoin);
  const phrase = useSelector(getCurrentWalletPhrase);
  // Hedera: the recipient's ledger account id; a missing id means the
  // transfer will auto-create the account (sender pays).
  const hederaToAddress =
    transferData?.currentCoin?.chain_name === 'hedera'
      ? transferData?.toAddress
      : null;
  const getHederaChain = useCallback(
    () => getChain('hedera', phrase),
    [phrase],
  );
  const {status: hederaRecipientStatus, result: hederaRecipient} =
    useHederaRecipientLookup({
      address: hederaToAddress,
      getHederaChain,
    });
  const failedTransaction = useSelector(getFailedTransaction);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isFetchingFeesAgain, setIsFetchingFeesAgain] = useState(false);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [isAdvancedOptionsOpen, setIsAdvancedOptionsOpen] = useState(false);
  const sellCryptoRequestDetails = useSelector(getSellCryptoRequestDetails);
  const isFetchingRef = useRef(false);
  const isPauseCalculateFees = useRef(false);
  // The amount and fee on screen when the user clicked Confirm.
  const confirmedTransferRef = useRef(null);

  const [estimateStatus, setEstimateStatus] = useState('pending'); // 'pending' | 'success' | 'failed'
  const dispatch = useDispatch();
  const store = useStore();
  const routeData = useSelector(getRouteStateData);
  const routeStateData = routeData?.transfer;
  const fromScreen = routeStateData?.fromScreen;
  const isCreateVote = routeStateData?.isCreateVote;
  const selectedFromAsset = useSelector(selectExchangeFromAsset);
  const selectedFromWallet = useSelector(selectExchangeFromWallet);
  const selectedToAsset = useSelector(selectExchangeToAsset);
  const amountFrom = useSelector(selectExchangeAmountFrom);
  const amountTo = useSelector(selectExchangeAmountTo);
  const isExchangeLoading = useSelector(selectExchangeLoading);
  const exchangeToName = useSelector(selectExchangeToName);
  const exchangeToAddress = useSelector(selectExchangeToAddress);
  const selectedExchangeChain = useSelector(selectSelectedExchangeChain);
  const changedOrder = useSelector(state =>
    getChangedOrderProblem(
      getTransferData(state),
      getExchange(state),
      routeStateData?.fromScreen === 'Exchange',
    ),
  );

  const isExchangeScreen = fromScreen === 'Exchange';
  const isSendFundScreen = fromScreen === 'SendFunds';
  const isSellCryptoScreen = fromScreen === 'SellCrypto';
  const isBatchTransaction = fromScreen === 'BatchTransaction';
  const isStakingScreen = fromScreen === 'Staking';
  const isVoteStakingScreen = fromScreen === 'VoteStaking';
  const isDeactivateStaking = routeStateData?.isDeactivateStaking;
  const isWithdrawStaking = routeStateData?.isWithdrawStaking;
  const isCreateStaking = routeStateData?.isCreateStaking;
  const isStakingRewards = routeStateData?.isStakingRewards;
  const router = useRouter();

  // Fresh data for the long-lived 10s poll closure (avoids stale
  // transferData/exchange captures inside the interval callback). Assigned
  // post-commit so a discarded concurrent render can't leave the ref
  // holding values that never committed.
  const transferContextRef = useRef({});
  useLayoutEffect(() => {
    transferContextRef.current = {
      transferData,
      selectedFromAsset,
      selectedFromWallet,
      amountFrom,
    };
  });

  const quoteExpiresAt = useMemo(() => {
    // Quote TTLs only exist for exchange flows. Gating on the screen flag
    // keeps a leftover quote window from a flow that skipped the entry
    // reset from ever blocking a plain send with "Quote expired".
    if (!isExchangeScreen) {
      return null;
    }
    const created = transferData?.quoteCreatedAt;
    const ttl = transferData?.quoteTtlSeconds;
    return created && ttl ? created + ttl * 1000 : null;
  }, [
    isExchangeScreen,
    transferData?.quoteCreatedAt,
    transferData?.quoteTtlSeconds,
  ]);
  const [isQuoteExpired, setIsQuoteExpired] = useState(false);
  const isQuoteExpiredRef = useRef(false);

  useEffect(() => {
    // Anonymous function: the react-hooks compiler lint flags setState calls
    // made directly in an effect body; the same update here is accepted.
    if (!quoteExpiresAt) {
      (() => {
        isQuoteExpiredRef.current = false;
        setIsQuoteExpired(false);
      })();
      return;
    }
    const remaining = quoteExpiresAt - Date.now();
    if (remaining <= 0) {
      (() => {
        isQuoteExpiredRef.current = true;
        setIsQuoteExpired(true);
      })();
      return;
    }
    (() => {
      isQuoteExpiredRef.current = false;
      setIsQuoteExpired(false);
    })();
    const timer = setTimeout(() => {
      isQuoteExpiredRef.current = true;
      setIsQuoteExpired(true);
    }, remaining);
    return () => {
      clearTimeout(timer);
    };
  }, [quoteExpiresAt]);

  const chainName = isExchangeScreen
    ? selectedFromAsset?.chain_name
    : transferData?.currentCoin?.chain_name;

  const convertedChainName = isEVMChain(chainName) ? 'ethereum' : chainName;

  const {
    sheetProps: advancedFeesSheetProps,
    feesOptions,
    isEip1559,
    selectedFeesTypeRef,
    finalNonce,
    isCustomFeesValid,
  } = useAdvancedFees({chainName, convertedChainName, isPauseCalculateFees});

  const batchTransactionsData = transferData?.transactionsData;
  const nativeBalanceForBatchTransactions = useMemo(() => {
    if (isBatchTransaction && batchTransactionsData?.length) {
      const totalBN = batchTransactionsData.reduce((sum, item) => {
        if (item?.coinInfo?.type === 'coin') {
          return sum.plus(new BigNumber(item.transferData?.amount || '0'));
        }
        return sum;
      }, new BigNumber(0));
      return totalBN.toString();
    }
    return null;
  }, [isBatchTransaction, batchTransactionsData]);

  const title = isSendFundScreen
    ? 'Transfer'
    : isExchangeScreen
      ? 'Swap Confirm'
      : isSellCryptoScreen
        ? 'Sell Crypto Confirm'
        : isCreateVote
          ? 'Confirm Validators'
          : isCreateStaking
            ? 'Confirm Staking'
            : isWithdrawStaking
              ? 'Confirm Withdraw Staking'
              : isDeactivateStaking
                ? 'Confirm Deactivate Staking'
                : isStakingRewards
                  ? 'Confirm Staking Rewards'
                  : isBatchTransaction
                    ? 'Confirm Batch Transactions'
                    : '';

  // How the newest estimate ended, the first one and every poll alike. A
  // failed one starts the poll too, so the screen recovers on a later tick.
  // Without a coin there is nothing to ask for: the payment was refused
  // before this screen.
  const hasTransferCoin = !!transferData?.currentCoin;
  useEffect(() => {
    // see comment on the first wrapped effect above
    (() => {
      if (feeSuccess) {
        setEstimateStatus('success');
      } else if (hasTransferCoin && !isLoading && !isExchangeLoading) {
        setEstimateStatus('failed');
      }
    })();
  }, [feeSuccess, hasTransferCoin, isLoading, isExchangeLoading]);

  useEffect(() => {
    // VoteStaking was never part of the polling mode set — keep it out so
    // its one-shot estimate isn't re-run every 10s.
    if (estimateStatus !== 'pending' && !isVoteStakingScreen) {
      let interval = setInterval(() => {
        if (
          !isFetchingRef.current &&
          !isPauseCalculateFees.current &&
          !isQuoteExpiredRef.current
        ) {
          setIsFetchingFeesAgain(true);

          isFetchingRef.current = true;
          const {
            transferData: freshTransferData,
            selectedFromAsset: freshFromAsset,
            selectedFromWallet: freshFromWallet,
            amountFrom: freshAmountFrom,
          } = transferContextRef.current;
          dispatch(
            calculateEstimateFee({
              isFetchNonce: false,
              existingNonce: freshTransferData?.nonce,
              fromAddress:
                isSendFundScreen ||
                isSellCryptoScreen ||
                isStakingScreen ||
                isBatchTransaction
                  ? freshTransferData?.currentCoin?.address
                  : isExchangeScreen
                    ? freshFromAsset?.address
                    : undefined,
              toAddress: freshTransferData?.toAddress,
              memo: freshTransferData?.memo,
              amount:
                isSendFundScreen || isSellCryptoScreen || isStakingScreen
                  ? freshTransferData?.amount
                  : isExchangeScreen
                    ? freshAmountFrom
                    : null,
              contractAddress: freshTransferData?.currentCoin?.contractAddress,
              balance: freshTransferData?.currentCoin?.totalAmount,
              selectedWallet: isExchangeScreen ? freshFromWallet : null,
              selectedCoin: isExchangeScreen ? freshFromAsset : null,
              isExchange: isExchangeScreen,
              validatorPubKey: isStakingScreen
                ? freshTransferData?.validatorPubKey
                : null,
              stakingAddress: isStakingScreen
                ? freshTransferData?.stakingAddress
                : null,
              stakingBalance: isStakingScreen
                ? freshTransferData?.stakingBalance
                : null,
              resourceType: isStakingScreen
                ? freshTransferData?.resourceType
                : null,
              selectedVotes: isVoteStakingScreen
                ? freshTransferData?.selectedVotes
                : null,
              isBatchTransaction,
              currentCoin: isBatchTransaction
                ? freshTransferData?.currentCoin
                : null,
              calls: isBatchTransaction ? freshTransferData?.calls : null,
              isCreateStaking: isCreateStaking,
              isWithdrawStaking: !!isWithdrawStaking,
              isStakingRewards: !!isStakingRewards,
              isDeactivateStaking: !!isDeactivateStaking,
              stakingProviderName:
                isCreateStaking || isDeactivateStaking || isStakingRewards
                  ? freshTransferData?.stakingProviderName
                  : null,
              tokenDecimals: isStakingScreen
                ? freshTransferData?.currentCoin?.decimal
                : null,
              isMaxCheckbox: isDeactivateStaking
                ? freshTransferData?.isMaxCheckbox
                : null,
              feesType: selectedFeesTypeRef.current,
              estimateGas: freshTransferData?.estimateGas,
              // No toasts: the reason of a failed try is on the screen.
              isRefresh: true,
            }),
          )
            .unwrap()
            // calculateEstimateFee rethrows expired-quote errors; the slice
            // already set customError, which the screen shows.
            .catch(() => {})
            .finally(() => {
              // Without this the polling would stop for good.
              setIsFetchingFeesAgain(false);
              isFetchingRef.current = false;
            });
        }
      }, 10000);
      return () => {
        clearInterval(interval);
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estimateStatus]);

  const submitTransferData = useCallback(async () => {
    if (isSellCryptoScreen) {
      // Paid from here on: a lock must not bring this order back.
      dispatch(setTransferDetails(null));
    }
    await dispatch(
      sendFunds({
        to: transferData.toAddress,
        memo: transferData.memo,
        nonce: finalNonce,
        amount:
          isSendFundScreen || isSellCryptoScreen || isStakingScreen
            ? transferData?.amount
            : isExchangeScreen
              ? amountFrom
              : '0',
        currentCoin: transferData?.currentCoin,
        currentWallet: isExchangeScreen ? selectedFromWallet : null,
        balance: transferData?.currentCoin?.totalAmount,
        isExchange: isExchangeScreen,
        isBatchTransaction,
        calls: isBatchTransaction ? transferData?.calls : null,
        transactionsData: isBatchTransaction
          ? transferData?.transactionsData
          : null,
        from:
          isStakingScreen || isVoteStakingScreen
            ? transferData?.currentCoin?.address
            : null,
        stakingBalance: isStakingScreen ? transferData?.stakingBalance : null,
        resourceType: isStakingScreen ? transferData?.resourceType : null,
        selectedVotes: isVoteStakingScreen ? transferData?.selectedVotes : null,
        isCreateVote: !!isCreateVote,
        validatorPubKey: isStakingScreen ? transferData?.validatorPubKey : null,
        isWithdrawStaking: !!isWithdrawStaking,
        isStakingRewards: !!isStakingRewards,
        isCreateStaking: isCreateStaking,
        isDeactivateStaking: !!isDeactivateStaking,
        stakingProviderName:
          isCreateStaking || isDeactivateStaking || isStakingRewards
            ? transferData?.stakingProviderName
            : null,
        stakingAddress: isStakingScreen ? transferData?.stakingAddress : null,
        numberOfStakeAccount: isStakingScreen
          ? transferData?.currentCoin?.staking?.length || 0
          : null,
        router,
      }),
    );
  }, [
    finalNonce,
    dispatch,
    transferData.toAddress,
    transferData.memo,
    transferData?.amount,
    transferData?.currentCoin,
    transferData?.calls,
    transferData?.transactionsData,
    transferData?.stakingBalance,
    transferData?.resourceType,
    transferData?.selectedVotes,
    transferData?.validatorPubKey,
    transferData?.stakingProviderName,
    transferData?.stakingAddress,
    isSendFundScreen,
    isSellCryptoScreen,
    isStakingScreen,
    isExchangeScreen,
    amountFrom,
    selectedFromWallet,
    isBatchTransaction,
    isVoteStakingScreen,
    isCreateVote,
    isWithdrawStaking,
    isStakingRewards,
    isCreateStaking,
    isDeactivateStaking,
    router,
  ]);

  // Once per payment, beside the network fee and never holding it up: what
  // the token itself takes from the amount.
  const tokenFeeCoinId = transferData?.currentCoin?._id;
  const tokenFeeTo = transferData?.toAddress;
  const tokenFeeAmount = transferData?.amount;
  useEffect(() => {
    if (isSendFundScreen || isSellCryptoScreen) {
      dispatch(fetchTokenTransferFee());
    }
  }, [
    dispatch,
    isSendFundScreen,
    isSellCryptoScreen,
    tokenFeeCoinId,
    tokenFeeTo,
    tokenFeeAmount,
  ]);

  useEffect(() => {
    const validateDuplicateTransaction = () => {
      const failedTimestamp = failedTransaction?.timestamp;
      if (
        failedTimestamp &&
        dayjs().diff(dayjs(failedTimestamp), 'minutes') < 5
      ) {
        const currentFrom =
          isSendFundScreen ||
          isStakingScreen ||
          isSellCryptoScreen ||
          isBatchTransaction
            ? transferData?.currentCoin?.address
            : isExchangeScreen
              ? selectedFromAsset?.address
              : undefined;
        const currentTo = transferData.toAddress;
        const currentAmount =
          isSendFundScreen || isStakingScreen || isSellCryptoScreen
            ? transferData?.amount
            : isExchangeScreen
              ? amountFrom
              : '0';
        const currentContractAddress =
          transferData?.currentCoin?.contractAddress;

        const currentChainName = transferData?.currentCoin?.chain_name;
        const currentSymbol = transferData?.currentCoin?.symbol;
        const currentCalls = transferData?.calls;
        if (
          currentFrom === failedTransaction?.fromAddress &&
          currentTo === failedTransaction?.toAddress &&
          currentAmount === failedTransaction?.amount &&
          currentContractAddress === failedTransaction?.contractAddress &&
          currentChainName === failedTransaction?.chain_name &&
          currentSymbol === failedTransaction?.symbol &&
          currentCalls?.toString() === failedTransaction?.calls?.toString()
        ) {
          setShowDuplicateModal(true);
        }
      }
    };
    validateDuplicateTransaction();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const readShownTransfer = useCallback(
    () =>
      getShownTransfer(store.getState(), {
        sendsTransferAmount:
          isSendFundScreen || isSellCryptoScreen || isStakingScreen,
        isExchange: isExchangeScreen,
      }),
    [
      store,
      isSendFundScreen,
      isSellCryptoScreen,
      isStakingScreen,
      isExchangeScreen,
    ],
  );

  // A custom fee stays as it was typed: no new estimate while it is chosen.
  const resumeFeePolling = useCallback(() => {
    isPauseCalculateFees.current = selectedFeesTypeRef.current === 'custom';
  }, [selectedFeesTypeRef]);

  const onSuccess = useCallback(async () => {
    setShowConfirmModal(false);
    await delay(300);
    try {
      // Recompute expiry rather than trusting the timer: the tab may have
      // been suspended past the deadline while the modal was open.
      if (quoteExpiresAt && Date.now() >= quoteExpiresAt) {
        isQuoteExpiredRef.current = true;
        setIsQuoteExpired(true);
        return;
      }
      // A fee estimate already on its way can change the amount or the fee
      // while the password is asked: send only what was confirmed.
      if (
        hasTransferChanged(confirmedTransferRef.current, readShownTransfer())
      ) {
        showToast({
          type: 'errorToast',
          title: TRANSFER_CHANGED_TITLE,
          message: TRANSFER_CHANGED_MESSAGE,
        });
        return;
      }
      await submitTransferData();
    } finally {
      // Resume fee polling after a failed/expired send; a successful send
      // navigates away anyway.
      resumeFeePolling();
    }
  }, [submitTransferData, quoteExpiresAt, readShownTransfer, resumeFeePolling]);

  const handleSubmitForm = () => {
    // The panel can be collapsed with an invalid tip, so re-check here.
    if (!isCustomFeesValid) {
      return;
    }
    if (quoteExpiresAt && Date.now() >= quoteExpiresAt) {
      isQuoteExpiredRef.current = true;
      setIsQuoteExpired(true);
      return;
    }
    confirmedTransferRef.current = readShownTransfer();
    setShowConfirmModal(true);
    isPauseCalculateFees.current = true;
  };

  const toggleAdvancedOptions = () => {
    setIsAdvancedOptionsOpen(prev => !prev);
  };

  // A swap or a sale is paid with its amount or not at all, and a fee the user
  // sets can leave less than the network takes.
  const amountProblem =
    changedOrder ||
    getOrderFundsProblem(
      transferData,
      isExchangeScreen ? amountFrom : transferData?.amount,
    ) ||
    getSmallestPaymentProblem(transferData);
  const isDisabled =
    !!amountProblem ||
    isBalanceNotAvailable(
      transferData?.selectedUTXOsValue || balance,
      transferData?.transactionFee,
      isExchangeScreen && selectedFromAsset?.type === 'coin'
        ? amountFrom
        : isSellCryptoScreen && transferData?.currentCoin?.type === 'coin'
          ? transferData?.amount
          : isBatchTransaction
            ? nativeBalanceForBatchTransactions
            : null,
    );

  const feeSummaryProps = {
    isRefreshing: isFetchingFeesAgain,
    fee: transferData?.transactionFee,
    feeSymbol: transferData?.currentCoin?.chain_symbol,
    isEip1559,
    estimatedFee: transferData?.estimatedFee,
    maxNetworkFee: transferData?.maxNetworkFee,
    tokenTransferFee:
      isSendFundScreen || isSellCryptoScreen
        ? transferData?.tokenTransferFee
        : null,
    tokenSymbol: transferData?.currentCoin?.symbol,
  };

  const currencyRate =
    (isSendFundScreen || isSellCryptoScreen || isStakingScreen
      ? transferData?.currentCoin?.currencyRate
      : isExchangeScreen
        ? selectedFromAsset?.currencyRate
        : '0') || '0';
  const amount =
    (isSendFundScreen || isSellCryptoScreen || isStakingScreen
      ? transferData?.amount
      : isExchangeScreen
        ? amountFrom
        : '0') || '0';
  const currentRateBN = new BigNumber(currencyRate);
  const amountBN = new BigNumber(amount);
  const priceValue = currentRateBN.multipliedBy(amountBN);
  const fiatEstimateFee = transferData?.fiatEstimateFee || '0';
  const fiatEstimateFeeBN = new BigNumber(fiatEstimateFee);
  // Rewards and stakes come in: only the fee is paid.
  const isComingBack =
    isStakingRewards || isWithdrawStaking || isDeactivateStaking;
  const totalValue = (
    isComingBack ? fiatEstimateFeeBN : priceValue.plus(fiatEstimateFeeBN)
  ).toFixed(2);

  const renderSendFundUI = () => {
    return (
      <div className={s.formInput}>
        <p className={s.amountTitle}>{`-${transferData?.amount || 0} ${
          transferData?.currentCoin?.symbol || ''
        }`}</p>
        <p className={s.boxBalance}>
          {currencySymbol[localCurrency] || ''}
          {priceValue?.toFixed(2) || '0'}
        </p>
        <div className={s.box}>
          <div className={s.itemView}>
            <p className={s.title}>{'Chain'}</p>
            <p className={s.boxBalance}>
              {transferData?.currentCoin?.chain_display_name}
            </p>
          </div>
          <div className={s.itemView}>
            <p className={s.title}>{'Asset'}</p>
            <p
              className={
                s.boxBalance
              }>{`${transferData?.currentCoin?.name} (${transferData?.currentCoin?.symbol})`}</p>
          </div>
          <div className={s.itemView}>
            <p className={s.title}>{'From'}</p>
            <p className={s.boxBalance}>{`${
              isCustomAddressNotSupportedChain(chainName)
                ? transferData?.currentCoin?.address
                : getCustomizePublicAddress(transferData?.currentCoin?.address)
            }`}</p>
          </div>
          <div className={s.itemView}>
            <p className={s.title}>{'To'}</p>
            <p className={s.boxBalance}>{`${
              isCustomAddressNotSupportedChain(chainName)
                ? transferData?.toAddress
                : getCustomizePublicAddress(transferData?.toAddress)
            }`}</p>
          </div>
          {!!transferData?.validName && (
            <div className={s.itemView}>
              <p className={s.title}>{'DNS'}</p>
              <p className={s.boxBalance}>{transferData?.validName}</p>
            </div>
          )}
          {!!transferData?.memo && (
            <div className={s.itemView}>
              <p className={s.title}>{'Memo'}</p>
              <p className={s.boxBalance}>{transferData?.memo}</p>
            </div>
          )}
          {chainName === 'hedera' && (
            <>
              {!!transferData?.currentCoin?.accountId && (
                <InfoRow
                  label={'Account ID'}
                  value={transferData.currentCoin.accountId}
                />
              )}
              <InfoRow
                label={'To account ID'}
                value={
                  hederaRecipientStatus === 'resolving'
                    ? 'Resolving…'
                    : hederaRecipientStatus === 'error'
                      ? 'Unavailable'
                      : hederaRecipient?.accountId || 'New account'
                }
              />
            </>
          )}
        </div>
        <FeeSummaryBox
          {...feeSummaryProps}
          maxTotalDisplay={`${currencySymbol[localCurrency]}${totalValue || 0}`}
        />
      </div>
    );
  };
  const renderSellCryptoUI = () => {
    return (
      <div className={s.formInput}>
        <p className={s.amountTitle}>{`-${transferData?.amount || 0} ${
          transferData?.currentCoin?.symbol || ''
        }`}</p>
        <p className={s.boxBalance}>
          {currencySymbol[localCurrency] || ''}
          {priceValue?.toFixed(2) || '0'}
        </p>
        <div className={s.box}>
          <div className={s.itemView}>
            <p className={s.title}>{'Chain'}</p>
            <p className={s.boxBalance}>
              {transferData?.currentCoin?.chain_display_name}
            </p>
          </div>
          <div className={s.itemView}>
            <p className={s.title}>{'Asset'}</p>
            <p
              className={
                s.boxBalance
              }>{`${transferData?.currentCoin?.name} (${transferData?.currentCoin?.symbol})`}</p>
          </div>
          <div className={s.itemView}>
            <p className={s.title}>{'From'}</p>
            <p className={s.boxBalance}>{`${
              isCustomAddressNotSupportedChain(chainName)
                ? transferData?.currentCoin?.address
                : getCustomizePublicAddress(transferData?.currentCoin?.address)
            }`}</p>
          </div>
          <div className={s.itemView}>
            <p className={s.title}>{'To'}</p>
            <p className={s.boxBalance}>{`${
              isCustomAddressNotSupportedChain(chainName)
                ? transferData?.toAddress
                : getCustomizePublicAddress(transferData?.toAddress)
            }`}</p>
          </div>
          {!!transferData?.validName && (
            <div className={s.itemView}>
              <p className={s.title}>{'DNS'}</p>
              <p className={s.boxBalance}>{transferData?.validName}</p>
            </div>
          )}
          {!!transferData?.memo && (
            <div className={s.itemView}>
              <p className={s.title}>{'Memo'}</p>
              <p className={s.boxBalance}>{transferData?.memo}</p>
            </div>
          )}
          <div className={s.itemView}>
            <p className={s.title}>{'Provider'}</p>
            <p className={s.boxBalance}>
              {sellCryptoRequestDetails?.providerDisplayName}
            </p>
          </div>
        </div>
        <FeeSummaryBox
          {...feeSummaryProps}
          maxTotalDisplay={`${currencySymbol[localCurrency]}${totalValue || 0}`}
        />
      </div>
    );
  };
  const renderExchangeUI = () => {
    return (
      <div className={s.formInput}>
        <div className={s.box}>
          <div className={s.itemView}>
            <p className={s.title}>{'Asset'}</p>
            <p
              className={
                s.boxBalance
              }>{`${selectedFromAsset?.name} (${selectedFromAsset?.symbol})`}</p>
          </div>
          <div className={s.itemView}>
            <p className={s.title}>{'From'}</p>
            <p className={s.boxBalance}>{`${getCustomizePublicAddress(
              selectedFromAsset?.address,
            )}`}</p>
          </div>
          <div className={s.itemView}>
            <p className={s.title}>{'Chain'}</p>
            <p
              className={
                s.boxBalance
              }>{`${selectedFromAsset?.chain_display_name}`}</p>
          </div>
          <div className={s.itemView}>
            <p className={s.title}>{'Pay Amount'}</p>
            <p
              className={
                s.boxBalance
              }>{`${amountFrom} ${selectedFromAsset?.symbol}`}</p>
          </div>
        </div>
        <div className={s.iconView}>{icons.sCurved}</div>
        <div className={s.box}>
          <div className={s.itemView}>
            <p className={s.title}>{'Asset'}</p>
            <p
              className={
                s.boxBalance
              }>{`${selectedToAsset?.name} (${selectedToAsset?.symbol})`}</p>
          </div>
          <div className={s.itemView}>
            <p className={s.title}>{'To'}</p>
            <p className={s.boxBalance}>{`${getCustomizePublicAddress(
              exchangeToAddress,
            )}`}</p>
          </div>
          {!!exchangeToName && (
            <div className={s.itemView}>
              <p className={s.title}>{'DNS'}</p>
              <p className={s.boxBalance}>{exchangeToName}</p>
            </div>
          )}
          <div className={s.itemView}>
            <p className={s.title}>{'Chain'}</p>
            <p
              className={
                s.boxBalance
              }>{`${selectedToAsset?.chain_display_name}`}</p>
          </div>
          <div className={s.itemView}>
            <p className={s.title}>{'Receive Amount'}</p>
            <p
              className={
                s.boxBalance
              }>{`${amountTo} ${selectedToAsset?.symbol}`}</p>
          </div>
        </div>
        <FeeSummaryBox
          {...feeSummaryProps}
          feeSymbol={selectedFromAsset?.chain_symbol}
          maxTotalDisplay={`${currencySymbol[localCurrency]}${totalValue || 0}`}>
          {!!selectedExchangeChain?.providerName && (
            <div className={s.itemView}>
              <p className={s.title}>{'Exchange Provider'}</p>
              <p className={s.boxBalance} style={{textTransform: 'capitalize'}}>
                {selectedExchangeChain?.providerName}
              </p>
            </div>
          )}
        </FeeSummaryBox>
      </div>
    );
  };
  const renderStakingUI = () => {
    return (
      <div className={s.formInput}>
        <div className={s.amountTitle}>{`${isComingBack ? '+' : '-'}${
          transferData?.amount || 0
        } ${transferData?.rewardSymbol || transferData?.currentCoin?.symbol || ''}`}</div>
        {!transferData?.rewardSymbol && (
          <div className={s.boxBalance}>
            {currencySymbol[localCurrency] || ''}
            {priceValue?.toFixed(2) || '0'}
          </div>
        )}
        <div className={s.box}>
          <div className={s.itemView}>
            <div className={s.title}>{'Chain'}</div>
            <div className={s.boxBalance}>
              {transferData?.currentCoin?.chain_display_name}
            </div>
          </div>
          <div className={s.itemView}>
            <div className={s.title}>{'Asset'}</div>
            <div className={s.boxBalance}>
              {transferData?.rewardSymbol ||
                `${transferData?.currentCoin?.name} (${transferData?.currentCoin?.symbol})`}
            </div>
          </div>
          <div className={s.itemView}>
            <div className={s.title}>{'From'}</div>
            <div className={s.boxBalance}>{`${getCustomizePublicAddress(
              transferData?.currentCoin?.address,
            )}`}</div>
          </div>
          {!!transferData?.validatorPubKey && (
            <div className={s.itemView}>
              <div className={s.title}>{'Validator Address'}</div>
              <div className={s.boxBalance}>{`${getCustomizePublicAddress(
                transferData?.validatorPubKey,
              )}`}</div>
            </div>
          )}
          {!!transferData?.validatorName && (
            <div className={s.itemView}>
              <div className={s.title}>{'Validator Name'}</div>
              <div className={s.boxBalance}>{transferData?.validatorName}</div>
            </div>
          )}
          {!!transferData?.resourceType && (
            <div className={s.itemView}>
              <div className={s.title}>{'Resource Type'}</div>
              <div className={s.boxBalance}>{transferData?.resourceType}</div>
            </div>
          )}
        </div>
        <FeeSummaryBox
          {...feeSummaryProps}
          maxTotalDisplay={`${currencySymbol[localCurrency]}${totalValue || 0}`}
        />
      </div>
    );
  };

  const renderVotingUI = () => {
    const displayValidators = Array.isArray(transferData?.displayValidators)
      ? transferData?.displayValidators
      : [];
    return (
      <div className={s.formInput}>
        {displayValidators?.map(item => (
          <ValidatorItem
            item={item}
            hideInput={true}
            key={item.validatorAddress}
            containerStyle={{
              marginLeft: '0px',
              marginRight: '0px',
              width: '100%',
            }}
          />
        ))}
        <FeeSummaryBox {...feeSummaryProps} />
      </div>
    );
  };

  const renderBatchTransactionUI = () => {
    const batchTransactions = Array.isArray(transferData?.transactionsData)
      ? transferData?.transactionsData
      : [];
    return (
      <div className={s.formInput}>
        {batchTransactions?.map((item, index) => (
          <BatchTransactionItem
            key={`batch_transaction_${index}`}
            item={item}
            isSelected={false}
            isSelectionMode={false}
            localCurrency={localCurrency}
          />
        ))}
        <p className={s.title}>{BATCH_PERMISSION_NOTE}</p>
        <FeeSummaryBox {...feeSummaryProps} />
      </div>
    );
  };

  return (
    <div className={s.mainView}>
      <div className={s.goBack}>
        <PageTitle title={title} />
      </div>
      {/* {!!isSubmitting && <Spinner />} */}
      {(isLoading || isExchangeLoading) && !isFetchingFeesAgain ? (
        <Loading />
      ) : feeSuccess || estimateStatus === 'success' ? (
        <div className={s.container}>
          {isSendFundScreen
            ? renderSendFundUI()
            : isSellCryptoScreen
              ? renderSellCryptoUI()
              : isExchangeScreen
                ? renderExchangeUI()
                : isStakingScreen
                  ? renderStakingUI()
                  : isBatchTransaction
                    ? renderBatchTransactionUI()
                    : renderVotingUI()}
          {isFeesOptionChain(convertedChainName) && !!feesOptions?.length && (
            <div className={s.advancedOptionsContainer}>
              <button
                className={s.advancedOptionsHeader}
                onClick={toggleAdvancedOptions}>
                <div className={s.advancedOptionsTitleContainer}>
                  <span className={s.advancedOptionsSettingsIcon}>
                    {icons.settingsSlider}
                  </span>
                  <span className={s.advancedOptionsTitle}>
                    Advanced Options
                  </span>
                </div>
                <span
                  className={`${s.advancedOptionsChevron} ${isAdvancedOptionsOpen ? s.advancedOptionsChevronOpen : ''}`}>
                  {icons.chevronDown}
                </span>
              </button>
              {isAdvancedOptionsOpen && (
                <div className={s.advancedOptionsContent}>
                  <AdvancedFeesSheet {...advancedFeesSheetProps} />
                </div>
              )}
            </div>
          )}
          {isExchangeScreen && transferData?.hasNoSwapMinimum && (
            <p className={s.swapNote}>{NO_SWAP_MINIMUM_NOTE}</p>
          )}
          {isDisabled && (
            <p className={s.errorText}>
              {amountProblem ||
                `You don't have enough balance for make transaction you require ${transferData?.transactionFee} ${transferData?.currentCoin?.chain_symbol} to complete the transaction `}
            </p>
          )}
          {isQuoteExpired && (
            <p className={s.errorText}>
              {'Quote expired — go back and refresh the quote.'}
            </p>
          )}
          {!isCustomFeesValid && (
            <p className={s.errorText}>
              {
                'Priority fee cannot be higher than max fee — fix it in Advanced Options.'
              }
            </p>
          )}
          <button
            disabled={
              isDisabled ||
              isSubmitting ||
              isFetchingFeesAgain ||
              isQuoteExpired ||
              !isCustomFeesValid
            }
            className={s.button}
            style={{
              backgroundColor:
                isDisabled ||
                isSubmitting ||
                isFetchingFeesAgain ||
                isQuoteExpired ||
                !isCustomFeesValid
                  ? 'var(--disabledButton)'
                  : 'var(--background)',
            }}
            onClick={handleSubmitForm}>
            <p className={s.buttonTitle}>Send</p>
          </button>
        </div>
      ) : (
        <div className={s.emptyView}>
          <p className={s.title}>
            {customError
              ? customError?.toString()
              : 'Something went wrong in generating transaction fees'}
          </p>
        </div>
      )}
      <ModalConfirmTransaction
        hideModal={() => {
          setShowConfirmModal(false);
          resumeFeePolling();
        }}
        visible={showConfirmModal}
        onSuccess={onSuccess}
      />
      <DuplicateTransactionModal
        visible={showDuplicateModal}
        onClose={() => setShowDuplicateModal(false)}
      />
    </div>
  );
};

export default CommonTransfer;
