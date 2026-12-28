import {useCallback, useEffect, useMemo, useState} from 'react';
import {
  validateNumberInInput,
  weiToGwei,
} from 'dok-wallet-blockchain-networks/helper';
import {isEvmFeeSetBySite} from 'dok-wallet-blockchain-networks/helper/evmTxReview';
import {
  buildWalletConnectFeePresets,
  checkWalletConnectFeeSettings,
  getWalletConnectFeeFamily,
} from 'dok-wallet-blockchain-networks/helper/walletConnectFeeSettings';
import {fetchEvmWalletConnectFeeDefaults} from 'dok-wallet-blockchain-networks/service/walletConnectFee';

// Both fee inputs are in gwei.
const GWEI_DECIMALS = 9;
const digitsOnly = text => String(text ?? '').replace(/[^0-9]/g, '');
const decimalOf = hex => {
  try {
    return hex == null ? null : BigInt(hex).toString();
  } catch (e) {
    return null;
  }
};

/**
 * Advanced (fees, nonce, gas limit) for one WalletConnect EVM transaction
 * (web; the mobile hook is the same with a bottom sheet): the
 * AdvancedFeesSheet props, `isOpen` / `open()` / `close()` for the view,
 * `save()`, and `saved`, the checked settings from the last Save
 * ({overrides, maxFeeWei, high}) or null when nothing differs from the
 * dApp's request. What is typed counts only once saved; opening again
 * starts from the last Save. `enabled` is the view's canEditFees: otherwise
 * nothing is asked from the network.
 */
const useWalletConnectFeeSettings = ({
  requestId,
  tx,
  chainName,
  enabled,
  customRpcUrl,
}) => {
  const [defaults, setDefaults] = useState(undefined);
  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    let active = true;
    fetchEvmWalletConnectFeeDefaults({
      chain_name: chainName,
      tx,
      customRpcUrl,
    }).then(result => {
      if (active) {
        setDefaults(result);
      }
    });
    return () => {
      active = false;
    };
    // The request is a snapshot: a new request id asks again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId, enabled, chainName]);

  const initialDraft = useMemo(
    () => ({
      feesType: isEvmFeeSetBySite(tx) ? 'site' : 'recommended',
      maxFee: '',
      priorityFee: '',
      nonce: '',
      gasLimit: '',
    }),
    [tx],
  );
  const [draft, setDraft] = useState(initialDraft);
  const [saved, setSaved] = useState(null);
  const [isOpen, setIsOpen] = useState(false);

  const presets = useMemo(
    () => buildWalletConnectFeePresets({tx, defaults}),
    [tx, defaults],
  );
  const check = useMemo(
    () =>
      enabled && tx
        ? checkWalletConnectFeeSettings({tx, defaults, settings: draft})
        : null,
    [enabled, tx, defaults, draft],
  );

  const open = useCallback(() => {
    setDraft(saved?.draft ?? initialDraft);
    setIsOpen(true);
  }, [saved, initialDraft]);
  const close = useCallback(() => setIsOpen(false), []);
  const save = useCallback(() => {
    if (!check || check.error) {
      return;
    }
    setSaved(check.changed ? {draft, check} : null);
    setIsOpen(false);
  }, [check, draft]);

  const onSelectFeesType = useCallback(
    type =>
      setDraft(current => {
        if (type !== 'custom' || current.maxFee) {
          return {...current, feesType: type};
        }
        // Custom starts from the network's fee, as on Transfer.
        const recommended =
          presets.find(preset => preset.title === 'Recommended') || presets[0];
        return {
          ...current,
          feesType: type,
          maxFee: recommended?.gasPrice ?? '',
          priorityFee:
            current.priorityFee ||
            weiToGwei(defaults?.maxPriorityFeePerGas) ||
            '',
        };
      }),
    [presets, defaults],
  );
  const setField = useCallback(
    (field, value) => setDraft(current => ({...current, [field]: value})),
    [],
  );

  const sheetProps = {
    feesOptions: presets,
    selectedFeesType: draft.feesType,
    customFees: draft.maxFee,
    customPriorityFee: draft.priorityFee,
    customNonce: draft.nonce,
    customGasLimit: draft.gasLimit,
    gasCurrency: 'Gwei',
    chainName,
    isEip1559: getWalletConnectFeeFamily(tx, defaults) === 'eip1559',
    onSelectFeesType,
    onChangeCustomFees: text =>
      setField('maxFee', validateNumberInInput(text, GWEI_DECIMALS) || ''),
    onChangeCustomPriorityFee: text =>
      setField('priorityFee', validateNumberInInput(text, GWEI_DECIMALS) || ''),
    onChangeCustomNonce: text => setField('nonce', digitsOnly(text)),
    onChangeCustomGasLimit: text => setField('gasLimit', digitsOnly(text)),
    noncePlaceholder:
      decimalOf(tx?.nonce) ?? defaults?.nonce ?? 'Enter custom nonce',
    gasLimitPlaceholder:
      decimalOf(tx?.gasLimit) ?? defaults?.gasLimit ?? 'Enter gas limit',
    customFeesError: check?.error ?? null,
    showGasLimit: true,
  };

  return {
    sheetProps,
    isOpen,
    open,
    close,
    save,
    saved: saved?.check ?? null,
  };
};

export default useWalletConnectFeeSettings;
