import React, {useCallback, useEffect, useMemo, useState} from 'react';
import styles from './WalletConnectTransactionModal.module.css';
import Modal from '@mui/material/Modal';
import Box from '@mui/material/Box';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import GppMaybeOutlinedIcon from '@mui/icons-material/GppMaybeOutlined';
import {currencySymbol} from 'data/currency';
import {
  convertHexToUtf8IfPossible,
  decodeSolMessage,
  getCustomizePublicAddress,
  parseBalance,
  safelyJsonParse,
  safelyJsonStringify,
} from 'dok-wallet-blockchain-networks/helper';
import {shallowEqual, useDispatch, useSelector} from 'react-redux';
import {rejectSessionRequest} from 'dok-wallet-blockchain-networks/service/walletconnect';
import {selectWalletConnectTransactionData} from 'dok-wallet-blockchain-networks/redux/walletConnect/walletConnectSelectors';
import {
  isBatchDelegationExposed,
  selectLivePrivateKey,
  selectWalletConnectData,
  selectWalletConnectSignerName,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';
import {walletConnect} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {
  EVM_SIGN_REQUEST_HANDLERS,
  isNonEVMChain,
  NON_EVM_METHOD_HANDLERS,
} from 'dok-wallet-blockchain-networks/config/config';
import {getSolanaFeePayer} from 'dok-wallet-blockchain-networks/helper/solanaTransaction';
import {describeHederaRequest} from 'dok-wallet-blockchain-networks/helper/hederaWalletConnect';
import BigNumber from 'bignumber.js';
import {getLocalCurrency} from 'dok-wallet-blockchain-networks/redux/settings/settingsSelectors';
import {copyToClipboard} from 'utils/copyToClipboard';
import {showToast} from 'utils/toast';
import WalletConnectModalHeader from 'components/WalletConnectModalHeader';
import ModalConfirmTransaction from 'components/ModalConfirmTransaction';
import {
  BatchCallDataView,
  MessageNode,
  MessageValueRow,
  stringifyPrimitive,
} from 'components/WalletConnectMessageTree';
import {clearWalletConnectTransactionData} from 'dok-wallet-blockchain-networks/redux/walletConnect/walletConnectSlice';
import {
  FEE_SET_WHEN_SIGNING,
  getEvmTxMaxFeeWei,
  isEvmFeeSetBySite,
  reviewEvmWalletConnectTx,
  reviewWalletSendCalls,
  withEvmFeeEstimate,
} from 'dok-wallet-blockchain-networks/helper/evmTxReview';
import {fetchEvmWalletConnectFeeEstimate} from 'dok-wallet-blockchain-networks/service/walletConnectFee';
import {fetchWalletConnectDecodedRequest} from 'dok-wallet-blockchain-networks/service/walletConnectDecode';
import {
  getWalletConnectVerifyStatus,
  isRiskyVerifyStatus,
} from 'dok-wallet-blockchain-networks/helper/walletConnectVerify';
import {
  EVM_MESSAGE_SIGN_METHODS,
  reviewEvmSignMessage,
} from 'dok-wallet-blockchain-networks/helper/evmSignReview';
import {reviewNonEvmSignMessage} from 'dok-wallet-blockchain-networks/helper/signMessageReview';
import {reviewWalletConnectRequest} from 'dok-wallet-blockchain-networks/helper/walletConnectRequestReview';

const style = {
  position: 'absolute',
  top: '50%',
  left: '50%',
  transform: 'translate(-50%, -50%)',
  width: '95%',
  bgcolor: 'var(--secondaryBackgroundColor)',
  borderRadius: '10px',
  overflow: 'hidden',
  '@media (min-width: 768px)': {
    width: '50%',
  },
};

export const ETH_SEND_TRANSACTION = 'eth_sendTransaction';
export const ETH_SIGN_TRANSACTION = 'eth_signTransaction';
const transactionType = [ETH_SEND_TRANSACTION, ETH_SIGN_TRANSACTION];
const isWalletConnectTransaction = method => transactionType.includes(method);
function parseSolanaSignTransaction(txData) {
  // Default values for summary properties
  let sender = 'N/A';
  let data = 'N/A';

  try {
    if (!txData || typeof txData !== 'object') {
      throw new Error('Invalid transaction data provided');
    }
    // The fee payer is always read from the transaction itself, never from a
    // feePayer / pubkey field the dApp supplies.
    const firstTx = txData.transaction ?? txData.transactions?.[0];
    sender = getSolanaFeePayer(firstTx) || sender;
    data = txData?.transaction
      ? txData?.transaction
      : Array.isArray(txData?.transactions)
        ? `${txData.transactions.length} transaction(s): ${JSON.stringify(
            txData.transactions,
          )}`
        : data;
  } catch (error) {
    console.error('Error parsing transaction:', error);
  }
  return {
    sender,
    data,
  };
}
const getMessageData = (method, message) => {
  switch (method) {
    case 'personal_sign':
    case 'eth_sign':
      return {type: 'text', value: convertHexToUtf8IfPossible(message)};
    case 'solana_signMessage':
      return {type: 'text', value: decodeSolMessage(message)};
    case 'solana_signTransaction':
    case 'solana_signAndSendTransaction':
    case 'solana_signAllTransactions':
      return {type: 'json', value: parseSolanaSignTransaction(message)};
    case 'xrpl_signMessage':
      return {type: 'text', value: convertHexToUtf8IfPossible(message)};
    case 'polkadot_signMessage':
      return {
        type: 'text',
        value: convertHexToUtf8IfPossible(message?.message ?? message),
      };
    case 'stellar_signMessage':
      return {type: 'text', value: message};
    case 'hedera_signMessage':
      return {type: 'text', value: message?.message ?? ''};
    case 'hedera_signTransaction':
    case 'hedera_signAndExecuteTransaction':
    case 'hedera_executeTransaction':
    case 'hedera_signAndExecuteQuery':
      // Base64 protobuf is opaque; show the decoded transaction instead.
      return {type: 'json', value: describeHederaRequest(method, message)};
    default:
      return {
        type: 'json',
        value: typeof message === 'string' ? safelyJsonParse(message) : message,
      };
  }
};

const COPIED_TITLE = 'Copied to clipboard';
const WALLET_SEND_CALLS = 'wallet_sendCalls';

const DetailRow = ({label, value}) => (
  <div className={styles.transferItemView}>
    <p className={styles.transferTitle}>{label}</p>
    <p className={styles.boxBalance}>{value}</p>
  </div>
);

// Review section for a single eth_sendTransaction / eth_signTransaction: the
// risk banner, the decoded approval summary rows, the decoded method +
// arguments (or selector + calldata when unknown) and the raw calldata, so the
// user always sees exactly what the signer will sign (KIML-002).
const TxCalldataView = ({review}) => {
  if (!review) {
    return null;
  }
  const {tx, risk} = review;
  const hasData = !!tx?.data && tx.data !== '0x';
  return (
    <>
      {risk.level === 'danger' && (
        <div className={styles.dangerBanner}>
          <GppMaybeOutlinedIcon sx={{fontSize: 18, color: '#e5484d'}} />
          <p className={styles.dangerBannerText}>{risk.reasons.join(' ')}</p>
        </div>
      )}
      {risk.level === 'warn' && (
        <div className={styles.batchLimitWarning}>
          <WarningAmberIcon sx={{fontSize: 16, color: 'var(--warning)'}} />
          <p className={styles.batchLimitWarningText}>
            {risk.reasons.join(' ')}
          </p>
        </div>
      )}
      {risk.rows.map(row => (
        <MessageValueRow key={row.label} label={row.label} value={row.value} />
      ))}
      {review.decoded?.kind === 'decoded' && (
        <BatchCallDataView
          call={tx}
          rowClassName={styles.transferItemView}
          labelClassName={styles.transferTitle}
          valueClassName={styles.boxBalance}
        />
      )}
      {hasData && (
        <MessageValueRow
          label={review.decoded?.kind === 'decoded' ? 'Raw data' : 'Calldata'}
          value={tx.data}
        />
      )}
    </>
  );
};

// What the fee row says when no fee can be shown: the wallet sets it, or the
// site set a price and the check is still running or got no answer.
const feeUnknownLabel = ({feeSetBySite, feeCheckPending}) => {
  if (!feeSetBySite) {
    return FEE_SET_WHEN_SIGNING;
  }
  return feeCheckPending ? 'Checking…' : 'Could not be worked out';
};

const WalletConnectTransactionModal = props => {
  // Snapshot of the request this modal instance was opened for. Sidebar keys
  // the modal by request id, so a new request remounts it; what the user
  // reviews and approves is frozen here, the WalletConnect service refuses new
  // requests while the modal is open, and the thunk re-checks id and digest.
  const liveTransactionData = useSelector(selectWalletConnectTransactionData);
  const [transactionData] = useState(() => liveTransactionData);
  const [acknowledged, setAcknowledged] = useState(false);
  const dispatch = useDispatch();
  const image = transactionData?.peerMeta?.icons?.[0] || null;
  const title = transactionData?.peerMeta?.name || '';
  const url = transactionData?.peerMeta?.url || '';
  const id = transactionData?.id || '';
  const sessionId = transactionData?.sessionId || '';
  const method = transactionData?.method;
  const topic = transactionData?.topic;
  const chainId = transactionData?.chainId;
  const localCurrency = useSelector(getLocalCurrency);

  const walletConnectData = useSelector(selectWalletConnectData, shallowEqual);
  // The wallet this session belongs to: its key signs, whichever wallet is
  // open on screen.
  const signerName = useSelector(selectWalletConnectSignerName(sessionId));

  const walletData = useMemo(() => {
    const chains = walletConnectData[sessionId];
    const finalChains = Array.isArray(chains) ? chains : [];
    return finalChains.find(item => item.key === chainId);
  }, [chainId, sessionId, walletConnectData]);
  // Per-session walletData is persisted without its private key; sign with
  // the live coin that owns the session's address.
  const selectSessionPrivateKey = useCallback(
    state =>
      selectLivePrivateKey(state, {
        chain_name: walletData?.chain_name,
        address: walletData?.address,
      }),
    [walletData?.chain_name, walletData?.address],
  );
  const livePrivateKey = useSelector(selectSessionPrivateKey);

  // Canonical allow-listed tx + decoded calldata + risk for EVM transactions.
  const evmReview = useMemo(
    () =>
      isWalletConnectTransaction(method) && !isNonEVMChain(chainId)
        ? reviewEvmWalletConnectTx(transactionData?.params?.[0], {chainId})
        : null,
    [method, chainId, transactionData],
  );
  // When the site sets the gas price, the fee is checked against the
  // network's current price (read-only, time-limited) and Approve waits for
  // that check. `feeEstimate`: undefined while asking, null when no answer.
  const feeSetBySite = isEvmFeeSetBySite(evmReview?.tx);
  const [feeEstimate, setFeeEstimate] = useState(undefined);
  const chainName = walletData?.chain_name;
  useEffect(() => {
    if (!feeSetBySite) {
      return undefined;
    }
    let active = true;
    fetchEvmWalletConnectFeeEstimate({
      chain_name: chainName,
      tx: evmReview.tx,
    }).then(estimate => {
      if (active) {
        setFeeEstimate(estimate);
      }
    });
    return () => {
      active = false;
    };
  }, [feeSetBySite, evmReview, chainName]);
  const feeCheckPending = feeSetBySite && feeEstimate === undefined;
  // The review with the fee check folded into its risk; same tx and digest.
  const checkedEvmReview = useMemo(
    () =>
      feeSetBySite && !feeCheckPending
        ? withEvmFeeEstimate(evmReview, feeEstimate)
        : evmReview,
    [evmReview, feeSetBySite, feeCheckPending, feeEstimate],
  );
  // wallet_sendCalls: the canonical batch, each call reviewed like a single tx.
  const batchReview = useMemo(
    () =>
      method === WALLET_SEND_CALLS && !isNonEVMChain(chainId)
        ? reviewWalletSendCalls(transactionData?.params?.[0], {
            chainId,
            account: walletData?.address,
          })
        : null,
    [method, chainId, transactionData, walletData?.address],
  );

  const getTransactionRequestData = useMemo(() => {
    if (isNonEVMChain(transactionData?.chainId)) {
      // Unmapped methods fall through with raw params so the request renders
      // and the thunk rejects it as unsupported instead of crashing here.
      const handler =
        NON_EVM_METHOD_HANDLERS[transactionData?.method] ||
        (params => ({finaltransactionData: params, signTypeData: params}));
      const {finaltransactionData, signTypeData, expectedSignerAddress} =
        handler(transactionData?.params);
      return {finaltransactionData, signTypeData, expectedSignerAddress};
    } else {
      if (batchReview) {
        return {
          finaltransactionData: batchReview.batch || {},
          expectedSignerAddress: batchReview.batch?.from,
        };
      }
      if (evmReview) {
        // eth_sendTransaction / eth_signTransaction: everything shown comes
        // from the canonical tx the signer will receive. A malformed request
        // renders with no tx and cannot be approved.
        const tx = evmReview.tx;
        if (!tx) {
          return {finaltransactionData: {}, expectedSignerAddress: undefined};
        }
        const etherAmount = parseBalance(tx.value, 18);
        // The site's own limit x price, else the node's gas estimate x the
        // site's price (when the site set a price without a gas limit).
        const maxFeeWei =
          getEvmTxMaxFeeWei(tx) ?? checkedEvmReview?.fee?.maxFeeWei ?? null;
        const transactionFees =
          maxFeeWei == null ? '0' : parseBalance(maxFeeWei, 18);
        const fiatTransactionFees = BigNumber(transactionFees)
          .multipliedBy(BigNumber(walletData?.currencyRate || '0'))
          .toString();
        return {
          finaltransactionData: tx,
          etherAmount,
          expectedSignerAddress: tx.from,
          transactionFees,
          fiatTransactionFees,
          // No gas price or gas limit from the site: the signer fills them in.
          feeUnknown: maxFeeWei == null,
          feeEstimated: !!checkedEvmReview?.fee?.estimated,
          toAddress: tx.to,
        };
      }
      const finaltransactionData = transactionData?.params?.[0] || {};
      const {signTypeData, expectedSignerAddress} = EVM_SIGN_REQUEST_HANDLERS[
        transactionData?.method
      ]?.(transactionData?.params) || {
        signTypeData: transactionData?.params?.[1],
        expectedSignerAddress: undefined,
      };
      return {
        finaltransactionData,
        signTypeData,
        expectedSignerAddress,
      };
    }
  }, [transactionData, walletData, evmReview, checkedEvmReview, batchReview]);

  // personal_sign / eth_sign and the Solana, Polkadot, Tezos and Aptos
  // sign-message methods: any unreadable message (blind signing) needs an
  // acknowledgement; a 32-byte EVM one from a listed account that still has
  // batch sending set up is not offered at all (the walletConnect thunk
  // refuses too).
  const signReview = useMemo(() => {
    const signTypeData = getTransactionRequestData?.signTypeData;
    if (isNonEVMChain(chainId)) {
      return reviewNonEvmSignMessage(method, signTypeData);
    }
    return EVM_MESSAGE_SIGN_METHODS.includes(method)
      ? reviewEvmSignMessage(signTypeData)
      : null;
  }, [method, chainId, getTransactionRequestData]);
  const signerAddress =
    getTransactionRequestData?.expectedSignerAddress || walletData?.address;
  const selectIsSignerExposed = useCallback(
    state => isBatchDelegationExposed(state, signerAddress),
    [signerAddress],
  );
  const isSignerExposed = useSelector(selectIsSignerExposed);
  const isSignBlocked = !!signReview?.digestSized && isSignerExposed;
  const isOpaqueSign = !!signReview && !signReview.readable && !isSignBlocked;
  // Typed data (permits, orders, chain), PSBTs and non-EVM transactions:
  // decoded rows, a risk level, and `blocked` for account takeovers.
  // What can only be read over the network (a Polkadot call needs the
  // chain's metadata): read-only and time-limited. Until it answers, the
  // review shows the request as unreadable, which is the stricter state.
  const requestSignTypeData = getTransactionRequestData?.signTypeData;
  const [decodedRequest, setDecodedRequest] = useState(undefined);
  useEffect(() => {
    let active = true;
    fetchWalletConnectDecodedRequest({
      method,
      signTypeData: requestSignTypeData,
    }).then(decoded => {
      if (active) {
        setDecodedRequest(decoded);
      }
    });
    return () => {
      active = false;
    };
  }, [method, requestSignTypeData]);
  const requestReview = useMemo(
    () =>
      reviewWalletConnectRequest({
        method,
        chainId,
        signTypeData: requestSignTypeData,
        walletAddress: walletData?.address,
        // The site a signature is bound to (ton_signData).
        verifyContext: transactionData?.verifyContext,
        peerUrl: url,
        decoded: decodedRequest,
      }),
    [
      method,
      chainId,
      requestSignTypeData,
      walletData?.address,
      transactionData,
      url,
      decodedRequest,
    ],
  );

  // Approving signs with the wallet key: the same password / biometric gate as
  // every other send applies (D2). The dApp request itself is executed by
  // approveRequest once the confirm modal succeeds.
  const [confirmVisible, setConfirmVisible] = useState(false);
  const onPressReject = useCallback(() => {
    props?.onClose?.();
    // Fire and forget: it settles even when the request has already expired
    // (an unawaited reply here was DOKWALLET-WALLET-WEB-1T).
    rejectSessionRequest({id, topic});
    dispatch(clearWalletConnectTransactionData({id}));
  }, [dispatch, id, props, topic]);

  const approveRequest = async () => {
    // walletData is persisted without secrets; the live key is gone after an
    // idle lock or when the paired coin was removed. Never hand the thunk an
    // undefined key: it would show a progress toast and fail inside the signer.
    const privateKey = walletData?.privateKey ?? livePrivateKey;
    if (!privateKey) {
      showToast({
        type: 'errorToast',
        title: 'Wallet key unavailable',
        message:
          'Unlock your wallet and ask the dApp to send the request again.',
      });
      onPressReject();
      return;
    }
    try {
      props?.onClose?.();
      dispatch(
        walletConnect({
          transactionData: getTransactionRequestData?.finaltransactionData,
          // Binds this approval to the reviewed request: the thunk rebuilds
          // the tx from the store and refuses if id or digest differ.
          reviewedTxDigest: evmReview?.digest ?? batchReview?.digest,
          reviewedRequestId: id,
          chain_name: walletData?.chain_name?.toLowerCase(),
          // CAIP-2 id of the request; picks the executor for chains that
          // serve more than one namespace (Hedera native vs eip155).
          chainId,
          privateKey,
          walletAddress: walletData?.address,
          expectedSignerAddress:
            getTransactionRequestData?.expectedSignerAddress,
          id,
          topic,
          method,
          signTypeData: getTransactionRequestData?.signTypeData,
          domain: transactionData?.peerMeta?.url,
        }),
      );
    } catch (e) {
      console.error('Error in approve request', e);
    }
  };

  // Danger-level calls (unlimited approvals, operator grants, opaque or
  // malformed calldata, contract creation) need an explicit acknowledgement;
  // a malformed request can never be approved.
  // Each request carries its own Verify result; a flagged or mismatched
  // domain needs the same acknowledgement as a dangerous call.
  const isVerifyRisky = isRiskyVerifyStatus(
    getWalletConnectVerifyStatus(transactionData?.verifyContext).status,
  );
  const needsAcknowledgement =
    checkedEvmReview?.risk?.level === 'danger' ||
    batchReview?.level === 'danger' ||
    isVerifyRisky ||
    isOpaqueSign ||
    (requestReview?.level === 'danger' && !requestReview.blocked);
  const approveDisabled =
    !!evmReview?.error ||
    feeCheckPending ||
    !!batchReview?.error ||
    isSignBlocked ||
    !!requestReview?.blocked ||
    (needsAcknowledgement && !acknowledged);

  // A batch over BATCH_MAX_CALLS never gets here: service/walletconnect.js
  // answers it with 5740 before any UI, and the review would list no calls.
  const BatchCallsView = () => {
    const calls = batchReview?.calls || [];
    return (
      <div className={styles.contentContainerStyle}>
        <p className={styles.chainTitle}>{`Batch Calls (${calls.length})`}</p>
        <div className={styles.scrollView}>
          {calls.map((call, index) => (
            <div key={index} className={styles.batchCallBox}>
              <DetailRow label={'Call'} value={`#${index + 1}`} />
              <DetailRow
                label={'To'}
                value={getCustomizePublicAddress(call.tx.to)}
              />
              {BigInt(call.tx.value) > 0n && (
                <DetailRow
                  label={'Value'}
                  value={`${parseBalance(call.tx.value, 18)} ${
                    walletData?.symbol || ''
                  }`}
                />
              )}
              <TxCalldataView review={call} />
            </div>
          ))}
        </div>
      </div>
    );
  };

  const MessageView = () => {
    const signTypeData = getTransactionRequestData?.signTypeData;
    const messageData = getMessageData(method, signTypeData);
    const isStructured =
      messageData.type === 'json' &&
      messageData.value !== null &&
      typeof messageData.value === 'object';

    const onCopyAll = () => {
      const text = isStructured
        ? safelyJsonStringify(messageData.value)
        : stringifyPrimitive(messageData.value);
      copyToClipboard(text || '', COPIED_TITLE);
    };

    return (
      <div className={styles.contentContainerStyle}>
        {(isSignBlocked || isOpaqueSign) && (
          <div className={styles.dangerBanner}>
            <GppMaybeOutlinedIcon sx={{fontSize: 18, color: '#e5484d'}} />
            <p className={styles.dangerBannerText}>
              {isSignBlocked
                ? 'This account needs a quick update before it can sign this kind of request. Switch off batch sending from the Home screen, then try again.'
                : 'This request asks you to sign an unreadable code, not a message. It could approve something you cannot see here. Only continue if you trust this site and know why it needs this.'}
            </p>
          </div>
        )}
        {requestReview?.level === 'danger' && (
          <div className={styles.dangerBanner}>
            <GppMaybeOutlinedIcon sx={{fontSize: 18, color: '#e5484d'}} />
            <p className={styles.dangerBannerText}>
              {requestReview.reasons.join(' ')}
            </p>
          </div>
        )}
        {requestReview?.level === 'warn' && (
          <div className={styles.batchLimitWarning}>
            <WarningAmberIcon sx={{fontSize: 16, color: 'var(--warning)'}} />
            <p className={styles.batchLimitWarningText}>
              {requestReview.reasons.join(' ')}
            </p>
          </div>
        )}
        {requestReview?.rows?.map((row, index) => (
          <MessageValueRow
            key={`${row.label}-${index}`}
            label={row.label}
            value={row.value}
          />
        ))}
        <div className={styles.msgHeaderRow}>
          <p className={styles.chainTitle} style={{marginTop: 0}}>
            {'Message'}
          </p>
          <button
            type='button'
            className={styles.msgCopyAllBtn}
            onClick={onCopyAll}>
            <ContentCopyIcon sx={{fontSize: 14, color: 'var(--gray)'}} />
            <span className={styles.msgCopyAllText}>{'Copy'}</span>
          </button>
        </div>
        <div className={styles.scrollView}>
          {isStructured ? (
            <MessageNode value={messageData.value} depth={0} />
          ) : (
            <p className={styles.messageStyle}>
              {messageData.type === 'text'
                ? messageData.value
                : stringifyPrimitive(messageData.value)}
            </p>
          )}
        </div>
      </div>
    );
  };

  const currencyRate = walletData?.currencyRate || '0';
  const amount = getTransactionRequestData?.etherAmount || '0';
  const currentRateBN = new BigNumber(currencyRate);
  const amountBN = new BigNumber(amount);
  const priceValue = currentRateBN.multipliedBy(amountBN);
  const fiatEstimateFee = getTransactionRequestData?.fiatTransactionFees || '0';
  const fiatEstimateFeeBN = new BigNumber(fiatEstimateFee);
  const totalValue = priceValue.plus(fiatEstimateFeeBN).toFixed(2);
  const transactionFee = getTransactionRequestData?.transactionFees;
  const transactionFeeNumber = Number(
    getTransactionRequestData?.transactionFees,
  );
  const finalTransactionFee =
    isNaN(transactionFeeNumber) || BigNumber(transactionFeeNumber).lte(0)
      ? 0
      : transactionFee;

  return (
    <>
      <Modal
        open={props.visible}
        onClose={() => props.onClose(false)}
        aria-labelledby='modal-modal-title'
        aria-describedby='modal-modal-description'>
        <Box sx={style}>
          <div className={styles.container}>
            <WalletConnectModalHeader
              image={image}
              title={title}
              url={url}
              verifyContext={transactionData?.verifyContext}
            />
            {!!walletData?.address && (
              <p className={styles.signingAccount}>
                {`Signing with: ${
                  signerName ? `${signerName} · ` : ''
                }${getCustomizePublicAddress(walletData.address)}`}
              </p>
            )}
            {batchReview ? (
              BatchCallsView()
            ) : isWalletConnectTransaction(method) ? (
              <div className={styles.formInput}>
                <p className={styles.amountTitle}>{`-${amount || 0} ${
                  walletData?.symbol || ''
                }`}</p>
                <div className={styles.boxBalance}>
                  {currencySymbol[localCurrency] || ''}
                  {priceValue?.toFixed(2) || '0'}
                </div>

                <div className={styles.box2Balance}>
                  <DetailRow
                    label={'Chain'}
                    value={`${walletData?.chain_display_name}`}
                  />
                  <DetailRow
                    label={'Asset'}
                    value={`${walletData?.name} (${walletData?.symbol})`}
                  />
                  <DetailRow
                    label={'From'}
                    value={getCustomizePublicAddress(walletData?.address)}
                  />
                  <DetailRow
                    label={'To'}
                    value={
                      getTransactionRequestData?.toAddress
                        ? getCustomizePublicAddress(
                            getTransactionRequestData?.toAddress,
                          )
                        : evmReview?.tx
                          ? 'Contract creation'
                          : '—'
                    }
                  />
                </div>
                <div className={styles.box}>
                  <TxCalldataView review={checkedEvmReview} />
                </div>
                <div className={styles.box}>
                  {getTransactionRequestData?.feeUnknown ? (
                    <DetailRow
                      label={'Network Fee'}
                      value={feeUnknownLabel({feeSetBySite, feeCheckPending})}
                    />
                  ) : (
                    !!finalTransactionFee && (
                      <DetailRow
                        label={
                          getTransactionRequestData?.feeEstimated
                            ? 'Network Fee (estimated max)'
                            : 'Network Fee'
                        }
                        value={`${finalTransactionFee} ${walletData?.chain_symbol}`}
                      />
                    )
                  )}
                  <DetailRow
                    label={
                      getTransactionRequestData?.feeUnknown
                        ? 'Total (before network fee)'
                        : 'Max Total'
                    }
                    value={`${currencySymbol[localCurrency]}${totalValue || 0}`}
                  />
                </div>
                {needsAcknowledgement && (
                  <label className={styles.checkboxRow}>
                    <input
                      type='checkbox'
                      checked={acknowledged}
                      onChange={e => setAcknowledged(e.target.checked)}
                    />
                    <span className={styles.checkboxText}>
                      {'I understand the risk and want to continue'}
                    </span>
                  </label>
                )}
              </div>
            ) : (
              MessageView()
            )}
            {needsAcknowledgement && !isWalletConnectTransaction(method) && (
              <label className={styles.checkboxRow}>
                <input
                  type='checkbox'
                  checked={acknowledged}
                  onChange={e => setAcknowledged(e.target.checked)}
                />
                <span className={styles.checkboxText}>
                  {'I understand the risk and want to continue'}
                </span>
              </label>
            )}
            <div className={styles.bottomView}>
              <div className={styles.rowView}>
                <button className={styles.button} onClick={onPressReject}>
                  {'Reject'}
                </button>
                <button
                  className={styles.button}
                  onClick={() => setConfirmVisible(true)}
                  disabled={approveDisabled}>
                  {'Approve'}
                </button>
              </div>
            </div>
          </div>
        </Box>
      </Modal>
      <ModalConfirmTransaction
        visible={confirmVisible}
        hideModal={() => setConfirmVisible(false)}
        onSuccess={() => {
          setConfirmVisible(false);
          approveRequest();
        }}
      />
    </>
  );
};
export default WalletConnectTransactionModal;
