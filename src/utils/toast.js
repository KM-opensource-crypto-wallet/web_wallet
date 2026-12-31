import {toast} from 'react-toastify';
import {addBreadcrumb} from 'services/logger';

const TOAST_BREADCRUMB_LEVEL = {
  errorToast: 'error',
  warningToast: 'warning',
  rpcError: 'error',
};

const customView = (title, message, onViewTransaction) => {
  return (
    <div style={{display: 'flex', flexDirection: 'column'}}>
      <div style={{fontSize: 14}}>{title}</div>
      {!!message && <div style={{fontSize: 12}}>{message}</div>}
      {!!onViewTransaction && (
        <button
          onClick={onViewTransaction}
          style={{
            marginTop: 6,
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--primary, #6c63ff)',
            background: 'none',
            border: 'none',
            padding: 0,
            textDecoration: 'underline',
            cursor: 'pointer',
            textAlign: 'left',
          }}>
          View Transaction Details →
        </button>
      )}
    </div>
  );
};

const RpcErrorMsg = ({chain_name, customRpcUrl, toastId}) => {
  const {useDispatch, useStore} = require('react-redux');
  const {
    deleteCustomRpc,
  } = require('dok-wallet-blockchain-networks/redux/customRpc/customRpcSlice');
  const {
    getWalletsOfCustomRpc,
    selectAllCustomRpc,
  } = require('dok-wallet-blockchain-networks/redux/customRpc/customRpcSelectors');
  const {
    selectVisibleWallets,
  } = require('dok-wallet-blockchain-networks/redux/wallets/walletsSelector');
  const dispatch = useDispatch();
  const store = useStore();
  const displayName = chain_name
    ? chain_name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
    : 'Unknown';

  const onPress = () => {
    if (!chain_name) return;
    // Only the wallets that use this server: another one can have its own for
    // the same network.
    const state = store.getState();
    getWalletsOfCustomRpc(
      selectAllCustomRpc(state),
      selectVisibleWallets(state),
      {chain_name, customRpcUrl},
    ).forEach(walletClientId =>
      dispatch(deleteCustomRpc({chain_name, walletClientId})),
    );
    if (toastId) toast.dismiss(toastId);
  };

  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
      <div style={{fontSize: 14, fontWeight: 600}}>Custom RPC Error</div>
      <div style={{fontSize: 12}}>
        {`Your custom RPC for ${displayName} is not responding.`}
      </div>
      <button
        onClick={onPress}
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: 'var(--primary, #6c63ff)',
          background: 'none',
          border: 'none',
          padding: 0,
          textDecoration: 'underline',
          cursor: 'pointer',
          textAlign: 'left',
        }}>
        Change to Default RPC
      </button>
    </div>
  );
};

// The messages that belong to one wallet: their id and whose they are.
const walletToasts = new Map();

/** Closes the messages of all wallets but these (security/vaultSync). */
export const closeWalletToasts = ({except}) => {
  walletToasts.forEach((walletClientId, toastId) => {
    if (!except.includes(walletClientId)) {
      // First: this is no close by the user (`onDismiss`).
      walletToasts.delete(toastId);
      toast.dismiss(toastId);
    }
  });
};

// `props.walletClientId`: the message closes with this wallet. `onDismiss`: the
// user closed it before that.
export const showToast = ({
  type,
  title,
  message,
  props,
  onDismiss,
  ...options
}) => {
  // Every error/warning the user sees becomes context on the next report.
  // Title only: messages can carry addresses or amounts.
  const breadcrumbLevel = TOAST_BREADCRUMB_LEVEL[type];
  if (breadcrumbLevel) {
    addBreadcrumb('ui.toast', title || type, undefined, breadcrumbLevel);
  }
  if (options?.toastId) {
    toast.dismiss(options?.toastId);
  }
  if (type === 'rpcError') {
    if (!props?.chain_name) {
      return toast.error(
        customView('Custom RPC Error', 'RPC is not responding.'),
        {
          autoClose: false,
        },
      );
    }
    const toastId = `rpcError_${props?.chain_name}`;
    return toast.error(
      <RpcErrorMsg
        chain_name={props?.chain_name}
        customRpcUrl={props?.customRpcUrl}
        toastId={toastId}
      />,
      {autoClose: false, toastId},
    );
  } else if (type === 'progressToast') {
    return toast.loading(customView(title, message, props?.onViewTransaction), {
      autoClose: false,
    });
  }
  // As on the phone: such a message stays until the user closes it.
  const stays = options?.autoHide === false ? {autoClose: false} : undefined;
  if (type === 'successToast') {
    return toast.success(
      customView(title, message, props?.onViewTransaction),
      stays,
    );
  } else if (type === 'warningToast') {
    if (!props?.walletClientId) {
      return toast.warning(customView(title, message), stays);
    }
    const toastId = toast.warning(customView(title, message), {
      ...stays,
      onClose: () => {
        if (walletToasts.delete(toastId)) {
          onDismiss?.();
        }
      },
    });
    walletToasts.set(toastId, props.walletClientId);
    return toastId;
  } else if (type === 'errorToast') {
    return toast.error(
      customView(title, message, props?.onViewTransaction),
      stays,
    );
  }
};
