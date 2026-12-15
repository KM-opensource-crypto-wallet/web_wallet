import React, {useCallback, useEffect, useMemo, useState} from 'react';
import styles from './WalletConnectTransactionModal.module.css';
import Modal from '@mui/material/Modal';
import Box from '@mui/material/Box';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import {currencySymbol} from 'data/currency';
import {
  convertHexToUtf8IfPossible,
  decodeSolMessage,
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
  selectWalletConnectSignerCoins,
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
import ModalConfirmTransaction from 'components/ModalConfirmTransaction';
import WalletConnectVerifyBadge from 'components/WalletConnectVerifyBadge';
import {
  MessageNode,
  stringifyPrimitive,
} from 'components/WalletConnectMessageTree';
import {
  AcknowledgeRow,
  AdvancedFeesView,
  ApprovalAmountView,
  AssetsCard,
  ConfirmBar,
  DetailsCard,
  FeeCard,
  RawTransactionButton,
  RawTransactionView,
  RequestHeader,
  RiskBanner,
} from 'components/WalletConnectRequest';
import useWalletConnectFeeSettings from 'components/WalletConnectRequest/useWalletConnectFeeSettings';
import useWalletConnectApprovalEdit from 'components/WalletConnectRequest/useWalletConnectApprovalEdit';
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
import {fetchWalletConnectSimulation} from 'dok-wallet-blockchain-networks/service/walletConnectSimulation';
import {
  buildWalletConnectRequestView,
  getWalletConnectNetworkFeeGate,
} from 'dok-wallet-blockchain-networks/helper/walletConnectRequestView';
import {fetchWalletConnectNetworkFee} from 'dok-wallet-blockchain-networks/service/walletConnectNetworkFee';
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
  bgcolor: 'var(--backgroundColor)',
  borderRadius: '10px',
  overflow: 'hidden',
  '@media (min-width: 768px)': {
    width: '50%',
    maxWidth: '560px',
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

// A signature's message (or a non-EVM request's data) with Copy, in its own
// scroll area so a long message never pushes Confirm away.
const MessageCard = ({method, signTypeData}) => {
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
    <div className={styles.messageCard}>
      <div className={styles.msgHeaderRow}>
        <p className={styles.messageTitle}>{'Message'}</p>
        <button
          type='button'
          className={styles.msgCopyAllBtn}
          onClick={onCopyAll}>
          <ContentCopyIcon sx={{fontSize: 14, color: 'var(--gray)'}} />
          <span className={styles.msgCopyAllText}>{'Copy'}</span>
        </button>
      </div>
      <div className={styles.messageScroll}>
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
  // The raw view replaces the request screen; back returns to it.
  const [showRaw, setShowRaw] = useState(false);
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
  const signerCoins = useSelector(selectWalletConnectSignerCoins(sessionId));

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
  // Advanced (⚙): fee, nonce and gas limit for a single EVM transaction
  // (the view's canEditFees). Sent as feeOverrides; the thunk checks them
  // after its review check and applies them to the dApp's request.
  const advanced = useWalletConnectFeeSettings({
    requestId: id,
    tx: evmReview?.tx,
    chainName: walletData?.chain_name,
    enabled: !!evmReview?.tx && !evmReview?.error,
  });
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
  // The approval amount (approve, Permit / Permit2, Tron approve): offered
  // for a fungible token, kept on Save. `approval.edited` is the request as
  // it will be signed; what is shown and the gate below follow it, the
  // review digest stays the dApp's own, and the thunk applies the amount
  // again to the store's copy.
  const approvalRequest = useMemo(
    () => ({
      method,
      tx: evmReview ? transactionData?.params?.[0] : undefined,
      signTypeData: requestSignTypeData,
      tronTx: requestSignTypeData,
    }),
    [method, evmReview, transactionData, requestSignTypeData],
  );
  const approval = useWalletConnectApprovalEdit({
    requestId: id,
    request: approvalRequest,
    chainName: walletData?.chain_name?.toLowerCase(),
    coins: signerCoins,
  });
  const editedSignTypeData = evmReview ? null : approval.edited;
  const shownSignTypeData = editedSignTypeData ?? requestSignTypeData;
  const shownEvmReview = useMemo(() => {
    if (!evmReview || !approval.edited) {
      return checkedEvmReview;
    }
    const edited = reviewEvmWalletConnectTx(approval.edited, {chainId});
    return feeSetBySite && !feeCheckPending
      ? withEvmFeeEstimate(edited, feeEstimate)
      : edited;
  }, [
    evmReview,
    approval.edited,
    checkedEvmReview,
    chainId,
    feeSetBySite,
    feeCheckPending,
    feeEstimate,
  ]);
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
        signTypeData: shownSignTypeData,
        walletAddress: walletData?.address,
        // The site a signature is bound to (ton_signData).
        verifyContext: transactionData?.verifyContext,
        peerUrl: url,
        decoded: decodedRequest,
      }),
    [
      method,
      chainId,
      shownSignTypeData,
      walletData?.address,
      transactionData,
      url,
      decodedRequest,
    ],
  );

  // Balance-change preview on our own nodes (read-only, nothing signed).
  // Keyed by the request and a Try again counter; an answer for an earlier
  // run or after the modal closed is dropped.
  const [simulation, setSimulation] = useState(undefined);
  const [simulationRun, setSimulationRun] = useState(0);
  const simulationAccount =
    getTransactionRequestData?.expectedSignerAddress || walletData?.address;
  // Token contracts the signing wallet holds on this chain.
  const knownContracts = useMemo(
    () =>
      signerCoins
        .filter(
          coin =>
            coin?.chain_name === walletData?.chain_name &&
            !!coin?.contractAddress,
        )
        .map(coin => coin.contractAddress),
    [signerCoins, walletData?.chain_name],
  );
  useEffect(() => {
    let active = true;
    fetchWalletConnectSimulation({
      requestId: id,
      method,
      chainName: walletData?.chain_name,
      evmTx: evmReview?.tx,
      evmBatch: batchReview?.batch,
      signTypeData: requestSignTypeData,
      account: simulationAccount,
      knownContracts,
    }).then(result => {
      if (active) {
        setSimulation(result);
      }
    });
    return () => {
      active = false;
    };
    // The request is a snapshot: only a new request or Try again re-runs it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, simulationRun, walletData?.chain_name, simulationAccount]);
  const onRetrySimulation = useCallback(() => {
    setSimulation(undefined);
    setSimulationRun(run => run + 1);
  }, []);

  // Tron: the exact network fee and whether the wallet can pay it. A Tron
  // transaction that runs out of TRX fails and still burns the TRX it used,
  // so Confirm waits for the answer and is blocked when it cannot be paid.
  const [networkFee, setNetworkFee] = useState(undefined);
  useEffect(() => {
    let active = true;
    fetchWalletConnectNetworkFee({
      requestId: id,
      method,
      chainName: walletData?.chain_name,
      transaction: requestSignTypeData,
    }).then(answer => {
      if (active) {
        setNetworkFee(answer);
      }
    });
    return () => {
      active = false;
    };
    // The request is a snapshot: only a new request re-reads it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const networkFeeGate = getWalletConnectNetworkFeeGate({
    requestId: id,
    method,
    networkFee,
  });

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
          // Only what the user saved under Advanced; checked again there.
          feeOverrides: advanced.saved?.overrides,
          // Only an approval amount the user saved; the thunk applies it to
          // the store's copy of the request after its own checks.
          approvalAmount: approval.approvalAmount,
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
    shownEvmReview?.risk?.level === 'danger' ||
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
    networkFeeGate.pending ||
    networkFeeGate.blocked ||
    (needsAcknowledgement && !acknowledged);

  const transactionFee = getTransactionRequestData?.transactionFees;
  const transactionFeeNumber = Number(
    getTransactionRequestData?.transactionFees,
  );
  const finalTransactionFee =
    isNaN(transactionFeeNumber) || BigNumber(transactionFeeNumber).lte(0)
      ? 0
      : transactionFee;

  const fiatSymbol = currencySymbol[localCurrency] || '';
  // What the screen shows, built from the reviews above and the preview.
  // Display only: what is signed and the gate above do not depend on it.
  const view = useMemo(
    () =>
      buildWalletConnectRequestView({
        requestId: id,
        method,
        chainId,
        nativeCoin: walletData,
        coins: signerCoins,
        signerName,
        peer: {name: title, url, icon: image},
        evmReview: shownEvmReview,
        batchReview,
        signReview,
        signState: isSignBlocked ? 'blocked' : isOpaqueSign ? 'opaque' : null,
        requestReview,
        signTypeData: shownSignTypeData,
        transactionData,
        simulation,
        networkFee,
        fiatSymbol,
        approvalEdit: approval.viewInput,
        gate: {
          needsAcknowledgement,
          blocked:
            isSignBlocked || !!requestReview?.blocked || networkFeeGate.blocked,
        },
      }),
    [
      id,
      method,
      chainId,
      walletData,
      signerCoins,
      signerName,
      title,
      url,
      image,
      shownEvmReview,
      batchReview,
      signReview,
      isSignBlocked,
      isOpaqueSign,
      requestReview,
      shownSignTypeData,
      transactionData,
      simulation,
      networkFee,
      fiatSymbol,
      approval.viewInput,
      needsAcknowledgement,
      networkFeeGate.blocked,
    ],
  );

  // Transactions show the request in the raw view; signatures show it here.
  const showMessage =
    !evmReview && !batchReview && view.assets.state === 'none';
  const feeUnknown = !!getTransactionRequestData?.feeUnknown;
  // After a Save under Advanced: the fee from the user's settings.
  const customFee = advanced.saved;
  const customFeeNative =
    customFee?.maxFeeWei != null ? parseBalance(customFee.maxFeeWei, 18) : null;
  const showFee =
    !!evmReview?.tx && (!!customFee || feeUnknown || !!finalTransactionFee);
  const feeFiatBN = customFee
    ? BigNumber(customFeeNative || '0').multipliedBy(
        BigNumber(walletData?.currencyRate || '0'),
      )
    : BigNumber(getTransactionRequestData?.fiatTransactionFees || '0');
  const toFeeFiat = amountBN =>
    !amountBN.isFinite() || amountBN.lte(0)
      ? null
      : amountBN.lt(0.01)
        ? `< ${fiatSymbol}0.01`
        : `${fiatSymbol}${amountBN.toFixed(2)}`;
  const feeFiat = toFeeFiat(feeFiatBN);
  // Tron: the exact fee from the chain (view.networkFee).
  const tronFee = view.networkFee;
  const tronFeeFiat = tronFee?.native
    ? toFeeFiat(
        BigNumber(tronFee.native).multipliedBy(
          BigNumber(walletData?.currencyRate || '0'),
        ),
      )
    : null;
  const feeNote = customFee
    ? customFee.high
      ? 'Custom · well above the network fee'
      : 'Custom'
    : feeUnknown
      ? feeUnknownLabel({feeSetBySite, feeCheckPending})
      : getTransactionRequestData?.feeEstimated
        ? 'Estimated max'
        : null;

  return (
    <>
      <Modal
        open={props.visible}
        onClose={() => props.onClose(false)}
        aria-labelledby='modal-modal-title'
        aria-describedby='modal-modal-description'>
        <Box sx={style}>
          <div className={styles.container}>
            {showRaw ? (
              <div className={styles.rawView}>
                <RawTransactionView
                  raw={view.raw}
                  onBack={() => setShowRaw(false)}
                />
              </div>
            ) : view.canEditFees && advanced.isOpen ? (
              <div className={styles.rawView}>
                <AdvancedFeesView
                  sheetProps={advanced.sheetProps}
                  onSave={advanced.save}
                  onBack={advanced.close}
                />
              </div>
            ) : approval.isOpen ? (
              <div className={styles.rawView}>
                <ApprovalAmountView {...approval.viewProps} />
              </div>
            ) : (
              <>
                <RequestHeader
                  title={view.title}
                  onClose={onPressReject}
                  onAdvanced={view.canEditFees ? advanced.open : undefined}
                />
                <div className={styles.scroll}>
                  {isVerifyRisky && (
                    <WalletConnectVerifyBadge
                      verifyContext={transactionData?.verifyContext}
                      appUrl={url}
                    />
                  )}
                  <RiskBanner warning={view.warning} />
                  <AssetsCard
                    assets={view.assets}
                    onRetry={onRetrySimulation}
                  />
                  <DetailsCard
                    details={view.details}
                    site={{icon: image}}
                    onEditApproval={
                      approval.offered ? approval.open : undefined
                    }
                  />
                  {view.calls.map((call, index) => (
                    <DetailsCard
                      key={`call-${index}`}
                      title={call.title}
                      details={call.details}
                    />
                  ))}
                  {showMessage && (
                    <MessageCard
                      method={method}
                      signTypeData={
                        editedSignTypeData ??
                        getTransactionRequestData?.signTypeData
                      }
                    />
                  )}
                  {showFee && (
                    <FeeCard
                      native={
                        customFee
                          ? customFeeNative
                          : feeUnknown
                            ? null
                            : String(finalTransactionFee)
                      }
                      symbol={walletData?.chain_symbol}
                      icon={walletData?.icon}
                      fiat={feeFiat}
                      note={feeNote}
                    />
                  )}
                  {!!tronFee && (
                    <FeeCard
                      native={tronFee.native}
                      symbol={walletData?.chain_symbol}
                      icon={walletData?.icon}
                      fiat={tronFeeFiat}
                      note={tronFee.note}
                    />
                  )}
                  {!showMessage && (
                    <RawTransactionButton onClick={() => setShowRaw(true)} />
                  )}
                </div>
                <div className={styles.bottomView}>
                  {view.needsAcknowledgement && (
                    <AcknowledgeRow
                      checked={acknowledged}
                      onToggle={e => setAcknowledged(e.target.checked)}
                    />
                  )}
                  <ConfirmBar
                    disabled={approveDisabled}
                    onConfirm={() => setConfirmVisible(true)}
                  />
                </div>
              </>
            )}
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
