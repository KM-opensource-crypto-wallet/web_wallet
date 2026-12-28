'use client';
import React, {useCallback, useEffect, useState} from 'react';
import {useDispatch, useSelector} from 'react-redux';
import {selectCurrentCoin} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';

import styles from './UpdateTransaction.module.css';

import PageTitle from 'components/PageTitle';

import {useRouter} from 'next/navigation';
import {Formik} from 'formik';
import {updateTransactionValidation} from 'utils/validationSchema';
import FormControl from '@mui/material/FormControl';
import InputLabel from '@mui/material/InputLabel';
import OutlinedInput from '@mui/material/OutlinedInput';
import {getUpdateTransactionData} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSelector';
import {
  fetchTransactionData,
  resetUpdateTransactionData,
} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice';
import {sendPendingTransactions} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {getSpeedUpCheck} from 'dok-wallet-blockchain-networks/helper/pendingPayment';
import {
  getCustomizePublicAddress,
  isCustomAddressNotSupportedChain,
} from 'dok-wallet-blockchain-networks/helper';
import Loading from 'components/Loading';
import ModalConfirmTransaction from 'components/ModalConfirmTransaction';
const icons = require(`assets/images/icons`).default;

const UpdateTransaction = () => {
  const currentCoin = useSelector(selectCurrentCoin);
  const transactionData = useSelector(getUpdateTransactionData);
  const dispatch = useDispatch();
  const isLoading = transactionData?.isLoading;
  const isSubmitting = transactionData?.isSubmitting;
  const success = transactionData?.success;
  // What the password window is open for: {isCancel, tx}, or null. Fixed when
  // it opens, so a second tap on the other button cannot change it.
  const [pendingAction, setPendingAction] = useState(null);
  const router = useRouter();
  // A Speed up of a payment the app has no copy of its own for: the user
  // confirms the receiver and amount first.
  const fetchedTransaction = transactionData?.transactionData;
  // The receiver is read from the fields that get signed; anything that is
  // not a plain transfer cannot be sped up.
  const check = getSpeedUpCheck(fetchedTransaction, false, currentCoin);
  // The tick belongs to one fetched transaction: fetching again clears it.
  const [checkedFor, setCheckedFor] = useState(null);
  const checked = !!fetchedTransaction && checkedFor === fetchedTransaction;
  // No Speed up fee means the payment cannot be sent again as it is. Each
  // button waits for its quote: its gas limit and fee caps are what is signed.
  const isSpeedUpDisabled =
    transactionData?.speedUpFee == null ||
    !transactionData?.speedUpQuoted ||
    (!!check && (check.blocked || !checked));
  const isCancelDisabled = !transactionData?.cancelQuoted;

  useEffect(() => {
    return () => {
      dispatch(resetUpdateTransactionData());
    };
  }, [dispatch]);

  const onSubmit = useCallback(
    values => {
      dispatch(fetchTransactionData({txHash: values?.tx?.trim()}));
    },
    [dispatch],
  );

  const onSuccess = useCallback(() => {
    setPendingAction(null);
    if (!pendingAction) {
      return;
    }
    const {tx, isCancel, quoted} = pendingAction;
    dispatch(
      sendPendingTransactions({
        from: tx?.extraPendingTransactionData?.from,
        to: tx?.extraPendingTransactionData?.to,
        value: tx?.extraPendingTransactionData?.value,
        data: tx?.extraPendingTransactionData?.data,
        nonce: tx?.extraPendingTransactionData?.nonce,
        pendingTxHash: tx?.extraPendingTransactionData?.txHash,
        isCancelTransaction: isCancel,
        // The caps of the fee shown: a replacement that now needs more is
        // not signed.
        quoted,
        router: router,
        isFromUpdateScreen: true,
      }),
    );
  }, [dispatch, router, pendingAction]);

  const askPassword = isCancel => {
    const tx = transactionData?.transactionData;
    const quoted = isCancel
      ? transactionData?.cancelQuoted
      : transactionData?.speedUpQuoted;
    setPendingAction(current => current ?? {isCancel, tx, quoted});
  };

  const renderBox = () => {
    const tx = transactionData?.transactionData;
    if (!tx) {
      return null;
    }
    const contractDetails = tx?.contractDetails;
    return (
      <div className={styles.formInput}>
        <div className={styles.box}>
          <div className={styles.itemView}>
            <p className={styles.title}>{'Chain'}</p>
            <p className={styles.boxBalance}>
              {currentCoin?.chain_display_name}
            </p>
          </div>
          <div className={styles.itemView}>
            <p className={styles.title}>{'Amount'}</p>
            <p className={styles.boxBalance}>{`${tx?.amount} ${
              contractDetails?.symbol || currentCoin?.symbol
            }`}</p>
          </div>
          <div className={styles.itemView}>
            <p className={styles.title}>{'Asset'}</p>
            <p className={styles.boxBalance}>{`${
              contractDetails?.name || currentCoin?.name
            } (${contractDetails?.symbol || currentCoin?.symbol})`}</p>
          </div>
          <div className={styles.itemView}>
            <p className={styles.title}>{'From'}</p>
            <p className={styles.boxBalance}>{`${
              isCustomAddressNotSupportedChain(currentCoin?.chain_name)
                ? tx.from
                : getCustomizePublicAddress(tx?.from)
            }`}</p>
          </div>
          <div className={styles.itemView}>
            <p className={styles.title}>{'To'}</p>
            <p className={styles.boxBalance}>{`${
              isCustomAddressNotSupportedChain(currentCoin?.chain_name)
                ? tx?.to
                : getCustomizePublicAddress(tx?.to)
            }`}</p>
          </div>
        </div>
        <div className={styles.box}>
          <div className={styles.itemView}>
            <p className={styles.title}>{'Speed up fee (max)'}</p>
            <p className={styles.boxBalance}>
              {transactionData?.speedUpFee == null
                ? 'Not available'
                : `${transactionData.speedUpFee} ${currentCoin?.chain_symbol}`}
            </p>
          </div>
          <div className={styles.itemView}>
            <p className={styles.title}>{'Cancel fee (max)'}</p>
            <p className={styles.boxBalance}>
              {`${transactionData?.cancelFee} ${currentCoin?.chain_symbol}`}
            </p>
          </div>
        </div>
        {!!check && (
          <div className={styles.box}>
            <p className={styles.title}>{check.message}</p>
            {!check.blocked && (
              <>
                <p className={styles.title}>{'Receiver'}</p>
                <p
                  className={styles.boxBalance}
                  style={{wordBreak: 'break-all'}}>
                  {check.receiver}
                </p>
                <p className={styles.title}>{'Amount'}</p>
                <p className={styles.boxBalance}>{check.amount}</p>
                {!!check.contract && (
                  <>
                    <p className={styles.title}>{'Token contract'}</p>
                    <p
                      className={styles.boxBalance}
                      style={{wordBreak: 'break-all'}}>
                      {check.contract}
                    </p>
                  </>
                )}
                <label
                  className={styles.title}
                  style={{display: 'flex', gap: 10, alignItems: 'center'}}>
                  <input
                    type='checkbox'
                    checked={checked}
                    onChange={e =>
                      setCheckedFor(
                        e.target.checked ? fetchedTransaction : null,
                      )
                    }
                  />
                  <span>{check.label}</span>
                </label>
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div>
      <PageTitle title='Update Transaction' />
      <div className={styles.formView}>
        <div className={styles.infoContainer}>
          <div className={styles.infoIcon}>{icons.exclamationcircle}</div>
          <p className={styles.info}>
            {`Please ensure that the transaction belongs to the ${currentCoin?.chain_display_name} chain and its status is pending.`}
          </p>
        </div>
        <Formik
          initialValues={{
            tx: '',
          }}
          validationSchema={updateTransactionValidation}
          onSubmit={onSubmit}>
          {({
            handleChange,
            handleBlur,
            handleSubmit,
            values,
            errors,
            touched,
            isValid,
          }) => {
            const isDisabledButton = !values.tx || !isValid || isLoading;
            return (
              <>
                <FormControl variant='outlined' fullWidth>
                  <InputLabel
                    sx={{
                      color:
                        errors.tx && touched.tx
                          ? 'red'
                          : 'var(--borderActiveColor)',
                    }}>
                    Transaction Hash
                  </InputLabel>
                  <OutlinedInput
                    fullWidth
                    id='tx'
                    type={'text'}
                    name='tx'
                    onChange={handleChange('tx')}
                    onBlur={handleBlur('tx')}
                    value={values.tx}
                    placeholder='Enter Tx hash'
                    label='Tx hash'
                    sx={{
                      '& .MuiOutlinedInput-notchedOutline': {
                        borderColor:
                          errors.tx && touched.tx
                            ? 'red'
                            : 'var(--sidebarIcon)',
                      },
                      '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                        borderColor:
                          errors.tx && touched.tx
                            ? 'red'
                            : 'var(--borderActiveColor)',
                      },
                      '& .MuiInputLabel-outlined': {
                        color:
                          errors.tx && touched.tx
                            ? 'red'
                            : 'var(--sidebarIcon)',
                      },
                      '&:hover fieldset': {
                        borderColor: 'var(--sidebarIcon) !important',
                      },
                    }}
                  />
                  <button
                    className={styles.button}
                    onClick={handleSubmit}
                    disabled={isDisabledButton}
                    style={
                      isDisabledButton ? {backgroundColor: 'var(--gray)'} : {}
                    }>
                    Fetch
                  </button>
                </FormControl>

                {errors.tx && touched.tx && (
                  <p className={styles.errorText}>{errors.tx}</p>
                )}
              </>
            );
          }}
        </Formik>
        {isLoading ? <Loading height={300} /> : renderBox()}
        {!!success && !isLoading && (
          <>
            <button
              className={styles.button}
              onClick={() => askPassword(false)}
              disabled={isSubmitting || isSpeedUpDisabled}
              style={
                isSubmitting || isSpeedUpDisabled
                  ? {backgroundColor: 'var(--gray)'}
                  : {}
              }>
              Speed up transaction
            </button>
            <button
              className={styles.button}
              onClick={() => askPassword(true)}
              disabled={isSubmitting || isCancelDisabled}
              style={
                isSubmitting || isCancelDisabled
                  ? {backgroundColor: 'var(--gray)'}
                  : {}
              }>
              Cancel transaction
            </button>
          </>
        )}
      </div>
      <ModalConfirmTransaction
        hideModal={() => {
          setPendingAction(null);
        }}
        visible={!!pendingAction}
        onSuccess={onSuccess}
        title={
          pendingAction?.isCancel
            ? 'Please enter your password to cancel this transaction'
            : 'Please enter your password to speed up this transaction'
        }
      />
    </div>
  );
};

export default UpdateTransaction;
