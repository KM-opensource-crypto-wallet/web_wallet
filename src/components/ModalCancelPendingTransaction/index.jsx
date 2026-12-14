import React, {useState} from 'react';
import styles from './ModalConfirmEnableChatModal.module.css';
import Modal from '@mui/material/Modal';
import Box from '@mui/material/Box';
import Loading from 'components/Loading';
import {currencySymbol} from 'data/currency';
import Spinner from 'components/Spinner';
import {
  needsSpeedUpCheck,
  SPEED_UP_CHECK_LABEL,
  SPEED_UP_CHECK_NOTICE,
} from 'dok-wallet-blockchain-networks/helper/pendingPayment';

const style = {
  position: 'absolute',
  top: '50%',
  left: '50%',
  transform: 'translate(-50%, -50%)',
  width: '80%',
  bgcolor: 'var(--secondaryBackgroundColor)',
  borderRadius: '10px',
  overflow: 'hidden',
  '@media (min-width: 500px)': {
    width: '60%',
  },
  '@media (min-width: 768px)': {
    width: '40%',
  },
};

// The dialog body. It is mounted only while the dialog is open, so the tick
// below starts cleared every time.
const PendingTransactionDialog = ({
  onPressYes,
  onPressNo,
  pendingTransferData,
  currentCoin,
  localCurrency,
  isCancelTransaction,
  transaction,
}) => {
  const {isLoading, fiatEstimateFee, transactionFee, success} =
    pendingTransferData;
  // A Speed up of a payment the app has no copy of its own for: the user
  // confirms the receiver first.
  const needsCheck = needsSpeedUpCheck(transaction, isCancelTransaction);
  const [checked, setChecked] = useState(false);
  const isYesDisabled = needsCheck && !checked;
  return (
    <div className={styles.container}>
      <div className={styles.infoList}>
        <p className={styles.titleInfo}>{`${
          isCancelTransaction ? 'Cancel' : 'Speed Up'
        } Transaction?`}</p>
        <p className={styles.info}>
          {`Are you sure you want to ${
            isCancelTransaction ? 'cancel' : 'speed up'
          } the pending transaction? Please note that a fee may apply.`}
        </p>
        <div>
          {isLoading ? (
            <div className={styles.paddingView}>
              <Loading size={40} height={'84px'} />
            </div>
          ) : success ? (
            <div>
              <div className={styles.feeTitle}>{'Estimate Fees:'}</div>
              <div
                className={
                  styles.feeDescription
                }>{`${transactionFee} ${currentCoin?.chain_symbol}`}</div>
              <div className={styles.feeDescription}>
                {currencySymbol[localCurrency] + fiatEstimateFee}
              </div>
            </div>
          ) : null}
        </div>
        {needsCheck && (
          <div className={styles.checkView}>
            <p className={styles.checkNotice}>{SPEED_UP_CHECK_NOTICE}</p>
            <div className={styles.feeTitle}>{'Receiver:'}</div>
            <div className={styles.checkAddress}>{transaction?.to}</div>
            <label className={styles.checkRow}>
              <input
                type='checkbox'
                checked={checked}
                onChange={e => setChecked(e.target.checked)}
              />
              <span>{SPEED_UP_CHECK_LABEL}</span>
            </label>
          </div>
        )}
      </div>
      <div className={styles.btnList}>
        <button className={styles.learnBox} onClick={onPressNo}>
          No
        </button>

        <button
          className={styles.learnBox}
          disabled={isYesDisabled}
          style={isYesDisabled ? {opacity: 0.4} : undefined}
          onClick={onPressYes}>
          Yes
        </button>
      </div>
    </div>
  );
};

const ModalCancelPendingTransaction = ({visible, ...props}) => (
  <Modal
    open={visible}
    aria-labelledby='modal-modal-title'
    aria-describedby='modal-modal-description'>
    <Box sx={style}>
      <PendingTransactionDialog {...props} />
    </Box>
  </Modal>
);

export default ModalCancelPendingTransaction;
