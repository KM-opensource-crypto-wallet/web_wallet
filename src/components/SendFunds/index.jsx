'use client';
import {
  parseXrpDestinationTag,
  XRP_TAG_ERROR,
} from 'dok-wallet-blockchain-networks/helper/xrpTag';
import {
  getInvalidAddressMessage,
  leavesTooLittleDot,
  POLKADOT_KEEP_MESSAGE,
} from 'dok-wallet-blockchain-networks/helper/polkadotMinimum';

import {useAppRoutes} from 'src/hooks/useAppRoutes';
import React, {useState, useEffect, useRef, useMemo, useCallback} from 'react';
import {Formik} from 'formik';
import {useSelector, useDispatch} from 'react-redux';
import {validationSchemaSendFunds} from 'utils/validationSchema';
import {getLocalCurrency} from 'dok-wallet-blockchain-networks/redux/settings/settingsSelectors';
import BigNumber from 'bignumber.js';
import {
  calculateEstimateFee,
  updateCurrentTransferData,
} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice';
import {currencySymbol} from 'data/currency';
import {
  selectCurrentCoin,
  selectCurrentWallet,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';
import {useRouter, useSearchParams} from 'next/navigation';
import ModalSend from 'components/ModalSend';
import ModalDelegation from 'components/ModalDelegation';
import {
  refreshCurrentCoin,
  revokeDelegation,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {getChain} from 'dok-wallet-blockchain-networks/cryptoChain';
import {
  isNameSupportChain,
  isMemoSupportChain,
  multiplyBNWithFixed,
  validateBigNumberStr,
  validateNumberInInput,
  isEip7702SupportedChain,
  isBatchSupportedChain,
} from 'dok-wallet-blockchain-networks/helper';
import {getCoinAmountFromFiat} from 'dok-wallet-blockchain-networks/helper/fiatAmount';
import PageTitle from 'components/PageTitle';
import InscriptionsNotice from 'components/InscriptionsNotice';
import s from './SendFunds.module.css';
import {showToast} from 'src/utils/toast';
import {delegationRemovalToast} from 'dok-wallet-blockchain-networks/helper/sendErrors';
import {setExchangeSuccess} from 'dok-wallet-blockchain-networks/redux/exchange/exchangeSlice';
import {setRouteStateData} from 'dok-wallet-blockchain-networks/redux/extraData/extraDataSlice';
import {getTransferData} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSelector';
import {v4} from 'uuid';
import {addBatchTransaction} from 'dok-wallet-blockchain-networks/redux/batchTransaction/batchTransactionSlice';
import {
  getCustomRPCWithData,
  selectAllCustomRpc,
} from 'dok-wallet-blockchain-networks/redux/customRpc/customRpcSelectors';
import {getBolt11InvoiceAmount} from 'dok-wallet-blockchain-networks/helper/bolt11';
import ModalAddressPoisoningWarning from 'components/ModalAddressPoisoningWarning';
import useAddressPoisoningCheck from 'src/hooks/useAddressPoisoningCheck';
import {useHederaRecipientLookup} from 'src/hooks/useHederaAccount';
import {
  hasConflictingPaymentFields,
  isCoinOfLink,
  OTHER_TOKEN_TOAST,
  PAYMENT_LINK_CONFLICT_TOAST,
  readMemoField,
} from 'dok-wallet-blockchain-networks/helper/paymentLinkFields';
import {getPickedUtxos} from 'dok-wallet-blockchain-networks/helper/pickedUtxos';
import {
  getAvailableAmount,
  getKeptBackNote,
  getStakedNote,
} from 'dok-wallet-blockchain-networks/helper/availableAmount';
import {getSendLinkPrefill} from './linkPrefill';

const HEDERA_LOOKUP_DEBOUNCE_MS = 400;

// Hedera recipients can be typed as an EVM address or a `0.0.N` account id;
// show the other identifier, or warn that a brand-new address will be
// auto-created at the sender's expense.
const HederaRecipientHint = ({address, getHederaChain}) => {
  const {status, result: info} = useHederaRecipientLookup({
    address,
    getHederaChain,
    debounceMs: HEDERA_LOOKUP_DEBOUNCE_MS,
  });
  if (status !== 'done' || !info) {
    return null;
  }
  let text = null;
  if (info.inputType === 'accountId') {
    text = !info.exists
      ? 'Account not found'
      : info.evmAddress
        ? `EVM address: ${info.evmAddress}`
        : null;
  } else if (info.inputType === 'evmAddress') {
    text = info.exists
      ? `Account ID: ${info.accountId}`
      : 'New account. A one-time account creation fee is added to the network fee.';
  }
  if (!text) {
    return null;
  }
  return <p className={s.infoText}>{text}</p>;
};

const SendFunds = () => {
  const currentCoin = useSelector(selectCurrentCoin);
  const routes = useAppRoutes();
  const searchParams = useSearchParams();
  // A link that names a field twice does not say clearly what to pay: nothing
  // of it is filled in.
  const hasLinkConflict = useMemo(
    () => hasConflictingPaymentFields(searchParams.toString()),
    [searchParams],
  );
  // Back or a reload can open this page with the other of two tokens that share
  // a symbol: the link is not for that one.
  const isOtherToken =
    !!currentCoin && !isCoinOfLink(currentCoin, searchParams.get('contract'));
  const isLinkRefused = hasLinkConflict || isOtherToken;
  const getLinkField = name => (isLinkRefused ? null : searchParams.get(name));
  const qrAddress = getLinkField('address');
  const qrAmount = getLinkField('amount');
  const linkMemo = readMemoField(getLinkField);
  const localCurrency = useSelector(getLocalCurrency);
  const transferData = useSelector(getTransferData);
  const isLightning = currentCoin?.chain_name === 'bitcoin_lightning';
  const isHedera = currentCoin?.chain_name === 'hedera';
  const allCustomRPC = useSelector(selectAllCustomRpc);
  const currentWallet = useSelector(selectCurrentWallet);
  const {
    poisonWarning,
    checkPoisoningThenProceed,
    cancelPoisonWarning,
    confirmPoisonWarning,
  } = useAddressPoisoningCheck(currentCoin?.chain_name);
  const getHederaChain = useCallback(
    () =>
      getChain(
        currentCoin?.chain_name,
        currentWallet?.phrase,
        getCustomRPCWithData(
          allCustomRPC,
          currentCoin?.chain_name,
          currentWallet?.clientId,
        ),
      ),
    [
      allCustomRPC,
      currentCoin?.chain_name,
      currentWallet?.clientId,
      currentWallet?.phrase,
    ],
  );
  const [modal, setModal] = useState(false);
  const [maxAmount, setMaxAmount] = useState('0.00000');

  // A fixed-amount invoice must be paid exactly and locks the amount fields
  // (see isInvoiceAmountLocked below), so it outranks any amount carried by the
  // QR/deep link -- otherwise "lightning:lnbc..?amount=" would prefill an
  // uneditable wrong amount. Variable-amount invoices fall through as before.
  const linkInvoiceAmount = useMemo(() => {
    return isLightning ? getBolt11InvoiceAmount(qrAddress) : null;
  }, [isLightning, qrAddress]);
  // The link's amount cut to the coin's decimals, and its memo or tag on
  // chains that send one (an exchange deposit is not credited without it).
  const linkPrefill = useMemo(
    () =>
      getSendLinkPrefill({
        amount: qrAmount,
        memo: linkMemo,
        coin: {
          decimal: currentCoin?.decimal,
          chain_name: currentCoin?.chain_name,
        },
      }),
    [qrAmount, linkMemo, currentCoin?.decimal, currentCoin?.chain_name],
  );
  // The form starts over when its first values change. The link's fiat value
  // is one of them, so it keeps the rate the page opened with: a price refresh
  // must not put the link's recipient back over a typed one.
  // The effect on the rate below shows the new value.
  const [linkRate] = useState(currentCoin?.currencyRate);
  const [sendInput, setSendInput] = useState(qrAddress || '');
  const [isDelegationModalVisible, setIsDelegationModalVisible] =
    useState(false);
  const [isDelegationLoading, setIsDelegationLoading] = useState(false);
  // The address whose removal is on its way: a second one would only cost
  // another fee.
  const [removalSentFor, setRemovalSentFor] = useState(null);
  const addressKey = `${currentCoin?.chain_name}:${currentCoin?.address}`;
  const dispatch = useDispatch();
  const formikRef = useRef(null);
  // Whether the link's memo was taken out of the form because the recipient
  // changed. One the user deleted or changed does not come back.
  const isLinkMemoTakenRef = useRef(false);

  const uuid = useMemo(() => {
    return v4();
  }, []);

  useEffect(() => {
    if (isLinkRefused) {
      showToast(
        hasLinkConflict ? PAYMENT_LINK_CONFLICT_TOAST : OTHER_TOKEN_TOAST,
      );
    }
  }, [isLinkRefused, hasLinkConflict]);

  // Coins picked by hand count only for the coin they were picked for.
  const pickedUtxos = useMemo(
    () => getPickedUtxos(currentCoin, transferData),
    [currentCoin, transferData],
  );

  const availableAmount = useMemo(
    () =>
      getAvailableAmount({
        totalAmount: currentCoin?.totalAmount,
        minimumBalance: currentCoin?.minimumBalance,
        selectedUTXOsValue: pickedUtxos.selectedUTXOsValue,
        decimals: currentCoin?.decimal,
      }),
    [
      currentCoin?.minimumBalance,
      currentCoin?.totalAmount,
      currentCoin?.decimal,
      pickedUtxos.selectedUTXOsValue,
    ],
  );
  const balanceNotes = [
    getKeptBackNote(currentCoin),
    getStakedNote(currentCoin),
  ].filter(Boolean);

  const availableAmountCurrency = useMemo(() => {
    return multiplyBNWithFixed(availableAmount, currentCoin?.currencyRate, 2);
  }, [availableAmount, currentCoin?.currencyRate]);
  const isMemoSupported = useMemo(() => {
    return isMemoSupportChain(currentCoin?.chain_name);
  }, [currentCoin?.chain_name]);

  // useEffect(() => {
  //   if (qrAddress) {
  //     formikRef?.current?.setFieldValue("send", qrAddress);
  //   }
  //   if (qrAmount) {
  //     formikRef?.current?.setFieldValue("amount", qrAmount);
  //   }
  //   if (qrAddress || qrAmount) {
  //     setTimeout(() => {
  //       formikRef?.current?.setFieldTouched("send", true);
  //       formikRef?.current?.setFieldTouched("amount", true);
  //     }, 0);
  //   }
  // }, [newDate, qrAddress, qrAmount]);

  useEffect(() => {
    // Anonymous function: the react-hooks compiler lint flags setState calls
    // made directly in an effect body; the same update here is accepted.
    (() => {
      if (new BigNumber(availableAmount).gt(new BigNumber(0))) {
        setMaxAmount(availableAmount);
      }
    })();
  }, [availableAmount]);

  // Max and a fixed-amount invoice show their value at the current rate. An
  // amount the user typed keeps the value they saw or typed next to it.
  useEffect(() => {
    const form = formikRef.current;
    const {send, amount, currencyAmount, isMax} = form?.values || {};
    if (!amount || !(isMax || (isLightning && getBolt11InvoiceAmount(send)))) {
      return;
    }
    const value = multiplyBNWithFixed(amount, currentCoin?.currencyRate, 2);
    if (value !== currencyAmount) {
      form.setFieldValue('currencyAmount', value);
    }
  }, [currentCoin?.currencyRate, isLightning]);

  const validateRecipientAddress = useCallback(
    async sendValue => {
      const customRPC = getCustomRPCWithData(
        allCustomRPC,
        currentCoin?.chain_name,
        currentWallet?.clientId,
      );
      const currentChain = getChain(
        currentCoin?.chain_name,
        currentWallet?.phrase,
        customRPC,
      );
      const isValid = await currentChain.isValidAddress({address: sendValue});
      let validAddress = null;
      if (!isValid && isNameSupportChain(currentCoin?.chain_name)) {
        validAddress = await currentChain?.isValidName({name: sendValue});
      }
      return {isValid, validAddress};
    },
    [
      allCustomRPC,
      currentCoin?.chain_name,
      currentWallet?.clientId,
      currentWallet?.phrase,
    ],
  );

  const handleSubmitForm = async values => {
    if (
      currentCoin?.chain_name === 'polkadot' ||
      currentCoin.chain_name === 'cardano'
    ) {
      const availableAmountBN = new BigNumber(availableAmount);
      const amount = new BigNumber(values.amount);
      if (
        currentCoin.chain_name === 'polkadot' &&
        leavesTooLittleDot({
          balance: availableAmountBN,
          amount,
          kept: currentCoin?.minimumBalance,
        })
      ) {
        showToast({
          type: 'errorToast',
          title: 'Polkadot warning',
          message: POLKADOT_KEEP_MESSAGE,
        });
        return;
      }
      if (currentCoin.chain_name === 'cardano') {
        if (amount.lt(new BigNumber(1))) {
          formikRef?.current?.setFieldError(
            'amount',
            'minimum 1 ADA is required for transaction',
          );
          return;
        }
        if (
          !amount.eq(availableAmountBN) &&
          availableAmountBN.minus(amount).lt(new BigNumber(1))
        ) {
          formikRef?.current?.setFieldError(
            'amount',
            'Remaining balance is less than 1 ADA, please send max amount',
          );
          return;
        }
      }
    }
    // XRP: the memo field is the destination tag. Anything that is not a tag
    // is refused here (the send refuses it too) so it is never left out.
    if (
      currentCoin?.chain_name === 'ripple' &&
      parseXrpDestinationTag(values?.memo) === undefined
    ) {
      showToast({
        type: 'errorToast',
        title: 'Invalid MEMO or TAG',
        message: XRP_TAG_ERROR,
      });
      return;
    }
    if (new BigNumber(values.amount).gt(availableAmount)) {
      setModal(true);
      return;
    }

    const {isValid, validAddress} = await validateRecipientAddress(
      values?.send,
    );
    if (isValid || validAddress) {
      const resolvedToAddress = validAddress || values?.send?.trim();
      checkPoisoningThenProceed(resolvedToAddress, () => {
        dispatch(
          // Full reset+merge: drops whatever a previous flow (exchange quote,
          // staking, batch) left behind in transferData. The UTXO fields
          // are the one thing set before this dispatch (SelectUTXOs screen)
          // that the fee poll, the max clamp and the send itself still read
          // from the store, so they must be carried through the reset.
          updateCurrentTransferData({
            toAddress: resolvedToAddress,
            currentCoin,
            amount: validateBigNumberStr(values?.amount),
            initialAmount:
              currentCoin?.type !== 'token' &&
              validateBigNumberStr(values?.amount),
            // Max follows the balance on Transfer; a typed or link amount
            // never goes above itself, also when it is the whole balance.
            // Coins picked after Max can leave the amount below what is
            // available: then it is a plain amount again.
            sendsAll:
              !!values?.isMax &&
              new BigNumber(values?.amount).gte(availableAmount),
            isSendFunds: true,
            validName: validAddress ? values?.send : null,
            memo: values?.memo?.trim(),
            ...pickedUtxos,
          }),
        );
        dispatch(
          calculateEstimateFee({
            isFetchNonce: true,
            fromAddress: currentCoin?.address,
            toAddress: resolvedToAddress,
            amount: validateBigNumberStr(values?.amount),
            contractAddress: currentCoin?.contractAddress,
            balance: availableAmount,
            memo: values?.memo?.trim(),
            selectedUTXOs: pickedUtxos.selectedUTXOs,
          }),
        );
        dispatch(setExchangeSuccess(false));
        dispatch(
          setRouteStateData({
            transfer: {
              fromScreen: 'SendFunds',
            },
          }),
        );
        router.push(routes.coin.transfer());
      });
    } else {
      formikRef?.current?.setFieldError(
        'send',
        getInvalidAddressMessage(currentCoin?.chain_name),
      );
    }
  };

  const router = useRouter();

  const addToBatch = useCallback(async () => {
    const values = formikRef.current.values;
    const {isValid, validAddress} = await validateRecipientAddress(
      values?.send,
    );
    if (isValid || validAddress) {
      // The button shares the Next button's `isValid` gate, but Next runs the
      // schema through handleSubmit and this path does not: until validation
      // has run once `errors` is empty, so `isValid` is true on an untouched
      // form. An empty amount would reach validateBigNumberStr, which turns it
      // into '0' and silently queues a zero-value call. SET_ERRORS from
      // validateForm surfaces the message and disables the button.
      const formErrors = await formikRef.current.validateForm();
      if (formErrors?.amount) {
        return;
      }
      const resolvedToAddress = validAddress || values?.send?.trim();
      checkPoisoningThenProceed(resolvedToAddress, () => {
        dispatch(
          addBatchTransaction({
            transactionId: uuid,
            selectedCoin: currentCoin,
            transferData: {
              contractAddress: currentCoin?.contractAddress,
              fromAddress: currentCoin?.address,
              toAddress: resolvedToAddress,
              decimals: currentCoin?.decimal,
              amount: validateBigNumberStr(values?.amount),
              fiatAmount: values?.currencyAmount || '0',
            },
            isERC20Token: currentCoin?.type?.toLowerCase() === 'token',
            router,
          }),
        );
      });
    } else {
      formikRef?.current?.setFieldError(
        'send',
        getInvalidAddressMessage(currentCoin?.chain_name),
      );
    }
  }, [
    validateRecipientAddress,
    checkPoisoningThenProceed,
    currentCoin,
    dispatch,
    router,
    uuid,
  ]);

  return (
    <>
      <PageTitle title='Send Funds' />
      <div style={{padding: '0 20px'}}>
        <InscriptionsNotice chainName={currentCoin?.chain_name} />
      </div>
      <div className={s.contentContainerStyle}>
        <Formik
          innerRef={formikRef}
          enableReinitialize={true}
          initialValues={{
            send: isLinkRefused ? '' : qrAddress || sendInput,
            amount: linkInvoiceAmount || linkPrefill.amount,
            currencyAmount: linkInvoiceAmount
              ? multiplyBNWithFixed(linkInvoiceAmount, linkRate, 2)
              : '',
            memo: linkPrefill.memo,
            isMax: false,
          }}
          validationSchema={validationSchemaSendFunds(
            availableAmount,
            availableAmountCurrency,
            currentCoin?.decimal,
          )}
          onSubmit={handleSubmitForm}>
          {({
            handleChange,
            handleBlur,
            handleSubmit,
            values,
            errors,
            touched,
            isValid,
            setFieldValue,
          }) => {
            // Fixed-amount BOLT11 invoices must be paid exactly, so the amount
            // fields stay locked while such an invoice is entered.
            const isInvoiceAmountLocked =
              isLightning && !!getBolt11InvoiceAmount(values.send);
            return (
              <div style={{display: 'flex', flex: 1}}>
                <div className={s.container}>
                  <div className={s.formInput}>
                    <p className={s.title}>Your balance</p>
                    <div className={s.box}>
                      <p className={s.boxTitle}>{availableAmount}</p>
                      <p className={s.boxTitle}>{' ' + currentCoin?.symbol}</p>
                    </div>
                    <div className={s.box}>
                      <p className={s.boxBalance}>
                        {currencySymbol[localCurrency] || ''}
                        {availableAmountCurrency}
                      </p>
                    </div>
                    {balanceNotes.map(note => (
                      <p key={note} className={s.boxBalance}>
                        {note}
                      </p>
                    ))}

                    <div className={s.boxInputFull}>
                      <p className={s.listTitle}>Send to</p>
                      <input
                        className={s.input}
                        placeholder='Enter wallet adress'
                        style={{
                          borderColor: errors.send ? 'red' : 'var(--gray)',
                        }}
                        name='send'
                        onChange={async event => {
                          const text = event.target.value;
                          await setFieldValue('send', text);
                          // The link's memo or tag belongs to its address: it
                          // goes with it, and comes back with it (unless the
                          // user deleted or changed it before).
                          const linkAddress = qrAddress?.trim();
                          const wasLink = values.send?.trim() === linkAddress;
                          const isLink = text.trim() === linkAddress;
                          if (linkPrefill.memo && wasLink !== isLink) {
                            if (!isLink) {
                              isLinkMemoTakenRef.current =
                                values.memo === linkPrefill.memo;
                              if (isLinkMemoTakenRef.current) {
                                await setFieldValue('memo', '');
                              }
                            } else if (
                              isLinkMemoTakenRef.current &&
                              !values.memo
                            ) {
                              await setFieldValue('memo', linkPrefill.memo);
                            }
                          }
                          if (!isLightning) {
                            return;
                          }
                          const invoiceAmount = getBolt11InvoiceAmount(text);
                          if (invoiceAmount) {
                            await setFieldValue('amount', invoiceAmount);
                            await setFieldValue('isMax', false, false);
                            await setFieldValue(
                              'currencyAmount',
                              multiplyBNWithFixed(
                                invoiceAmount,
                                currentCoin?.currencyRate,
                                2,
                              ),
                            );
                          } else if (getBolt11InvoiceAmount(values.send)) {
                            // The previous recipient was a fixed-amount invoice;
                            // its amount no longer applies to this recipient.
                            await setFieldValue('amount', '');
                            await setFieldValue('isMax', false, false);
                            await setFieldValue('currencyAmount', '');
                          }
                        }}
                        onBlur={handleBlur('send')}
                        value={values.send}
                        onSubmit={handleSubmit}
                      />
                      {isHedera && !errors.send && (
                        <HederaRecipientHint
                          address={values.send}
                          getHederaChain={getHederaChain}
                        />
                      )}
                      {isHedera && !!currentCoin?.accountId && (
                        <p className={s.infoText}>
                          {`Your account ID: ${currentCoin.accountId}`}
                        </p>
                      )}
                      {errors.send && (
                        <p className={s.textConfirm}>{errors.send}</p>
                      )}
                    </div>

                    <div className={s.inputWrapper}>
                      {/* //////////amount//////////// */}
                      <div className={s.boxInput}>
                        <p className={s.listTitle}>Amount</p>
                        <div className={s.inputView}>
                          <input
                            className={s.input}
                            placeholder='Enter amount of Crypto to send'
                            style={{
                              borderColor: errors.amount
                                ? 'red'
                                : 'var(--gray)',
                              color: isInvoiceAmountLocked
                                ? 'var(--gray)'
                                : undefined,
                            }}
                            name='amount'
                            readOnly={isInvoiceAmountLocked}
                            onChange={async event => {
                              const tempValues = validateNumberInInput(
                                event.target.value,
                                currentCoin?.decimal,
                              );
                              const tempAmount = multiplyBNWithFixed(
                                tempValues,
                                currentCoin?.currencyRate,
                                2,
                              );
                              await setFieldValue('amount', tempValues);
                              await setFieldValue('currencyAmount', tempAmount);
                              await setFieldValue('isMax', false, false);
                            }}
                            onBlur={handleBlur('amount')}
                            value={values.amount}
                            onSubmit={handleSubmit}
                            type='number'
                          />
                          {!isInvoiceAmountLocked && (
                            <button
                              className={s.btnMax}
                              onClick={async () => {
                                await setFieldValue(
                                  'currencyAmount',
                                  availableAmountCurrency,
                                );
                                await setFieldValue('amount', maxAmount + '');
                                await setFieldValue('isMax', true, false);
                              }}>
                              <p className={s.btnText}>Max</p>
                            </button>
                          )}
                        </div>

                        {errors.amount && (
                          <p className={s.textConfirm}>{errors.amount}</p>
                        )}
                      </div>
                      <div className={s.boxInput}>
                        <p className={s.listTitle}>Currency Amount</p>
                        <div className={s.inputView}>
                          <input
                            className={s.input}
                            placeholder={`Enter ${localCurrency} amount of Crypto to send`}
                            style={{
                              borderColor: errors.currencyAmount
                                ? 'red'
                                : 'var(--gray)',
                              color: isInvoiceAmountLocked
                                ? 'var(--gray)'
                                : undefined,
                            }}
                            name='currencyAmount'
                            readOnly={isInvoiceAmountLocked}
                            onChange={async event => {
                              const tempValues = validateNumberInInput(
                                event.target.value,
                                2,
                              );
                              const tempAmount = getCoinAmountFromFiat(
                                tempValues,
                                currentCoin?.currencyRate,
                                currentCoin?.decimal,
                              );
                              await setFieldValue('currencyAmount', tempValues);
                              await setFieldValue('amount', tempAmount);
                              await setFieldValue('isMax', false, false);
                            }}
                            onBlur={handleBlur('currencyAmount')}
                            value={values.currencyAmount}
                            onSubmit={handleSubmit}
                            type='number'
                          />
                          {!isInvoiceAmountLocked && (
                            <button
                              className={s.btnMax}
                              onClick={async () => {
                                await setFieldValue(
                                  'currencyAmount',
                                  availableAmountCurrency,
                                );
                                await setFieldValue('amount', maxAmount + '');
                                await setFieldValue('isMax', true, false);
                              }}>
                              <p className={s.btnText}>Max</p>
                            </button>
                          )}
                        </div>

                        {errors.currencyAmount && (
                          <p className={s.textConfirm}>
                            {errors.currencyAmount}
                          </p>
                        )}
                      </div>
                      {isMemoSupported && (
                        <div className={s.boxInputFull}>
                          <p className={s.listTitle}>Memo</p>
                          <input
                            className={s.input}
                            placeholder='Enter memo'
                            style={{
                              borderColor: errors.memo ? 'red' : 'var(--gray)',
                            }}
                            name='send'
                            onChange={handleChange('memo')}
                            onBlur={handleBlur('memo')}
                            value={values.memo}
                          />
                          <p className={s.infoText}>
                            {
                              'Memo or Tag is optional, It is only required when recipient needed.'
                            }
                          </p>
                          {errors.memo && (
                            <p className={s.textConfirm}>{errors.memo}</p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  {isBatchSupportedChain(currentCoin?.chain_name) && (
                    <button
                      disabled={!isValid}
                      className={s.button}
                      style={{
                        backgroundColor: isValid
                          ? 'var(--background)'
                          : 'var(--gray)',
                      }}
                      onClick={addToBatch}>
                      <p className={s.buttonTitle}>Add to Batch</p>
                    </button>
                  )}
                  <button
                    disabled={!isValid}
                    className={s.button}
                    style={{
                      backgroundColor: isValid
                        ? 'var(--background)'
                        : 'var(--gray)',
                    }}
                    onClick={handleSubmit}>
                    <p className={s.buttonTitle}>Next</p>
                  </button>
                </div>
              </div>
            );
          }}
        </Formik>

        {currentCoin?.isDelegationAvailable &&
          removalSentFor !== addressKey &&
          isEip7702SupportedChain(currentCoin?.chain_name) && (
            <button
              className={s.button}
              disabled={isDelegationLoading}
              style={{
                backgroundColor: isDelegationLoading
                  ? 'var(--gray)'
                  : 'var(--background)',
                marginTop: 12,
              }}
              onClick={() => setIsDelegationModalVisible(true)}>
              <p className={s.buttonTitle}>
                {isDelegationLoading
                  ? 'Removing Delegation…'
                  : 'Remove Delegation'}
              </p>
            </button>
          )}

        <ModalDelegation
          visible={isDelegationModalVisible}
          onClose={() => setIsDelegationModalVisible(false)}
          onConfirm={async () => {
            setIsDelegationLoading(true);
            try {
              const {status} = await dispatch(revokeDelegation()).unwrap();
              if (status === 'pending') {
                setRemovalSentFor(addressKey);
              }
              showToast(delegationRemovalToast(status, 'Delegation Removed'));
              // Only for the button; it says nothing about the removal itself.
              await dispatch(refreshCurrentCoin({isFetchDelegation: true}));
            } catch (e) {
              console.error('Error revoking delegation', e);
              showToast({
                type: 'errorToast',
                title: 'Failed to Remove Delegation',
                message: e?.message,
              });
            } finally {
              setIsDelegationLoading(false);
            }
          }}
        />

        <ModalSend
          visible={modal}
          hideModal={setModal}
          currentCoin={currentCoin}
        />

        <ModalAddressPoisoningWarning
          visible={!!poisonWarning}
          suspiciousAddress={poisonWarning?.suspiciousAddress}
          matchedAddress={poisonWarning?.matchedAddress}
          onCancel={cancelPoisonWarning}
          onContinue={confirmPoisonWarning}
        />
      </div>
    </>
  );
};

export default SendFunds;
