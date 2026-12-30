'use client';
import styles from './ReceivePaymentUrl.module.css';
import React from 'react';
import SelectInputExchange from 'components/SelectInputExchange';
import {shallowEqual, useSelector} from 'react-redux';
import {
  getPaymentLinkCoinsOptions,
  selectCurrentWalletClientId,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';
import {copyToClipboard} from 'utils/copyToClipboard';
import {Formik} from 'formik';
import {getLocalCurrency} from 'dok-wallet-blockchain-networks/redux/settings/settingsSelectors';
import {getLinkContractQuery} from 'dok-wallet-blockchain-networks/helper/paymentLinkFields';
import CopyIcon from '@mui/icons-material/FileCopyOutlined';
import {getDesktopWalletUrl} from 'whitelabel/whiteLabelInfo';
import {getCoinSlug} from 'utils/common';
import {paymentLinkPath} from 'utils/routes';
import {
  multiplyBNWithFixed,
  validateNumberInInput,
} from 'dok-wallet-blockchain-networks/helper';
import {
  getAmountsForCoin,
  getCoinAmountFromFiat,
} from 'dok-wallet-blockchain-networks/helper/fiatAmount';

const ReceivePaymentUrl = () => {
  const coinOptions = useSelector(getPaymentLinkCoinsOptions, shallowEqual);
  const walletClientId = useSelector(selectCurrentWalletClientId);
  const localCurrency = useSelector(getLocalCurrency);

  return (
    <div className={styles.container}>
      {/* Another wallet or currency starts with an empty form. */}
      <Formik
        key={`${walletClientId} ${localCurrency}`}
        initialValues={{coin: '', amount: '', currencyAmount: ''}}
        onSubmit={() => {}}>
        {({handleBlur, values, errors, setFieldValue, setValues}) => {
          const findCoin = value =>
            coinOptions.find(item => item.value === value)?.options;
          // Wallet-agnostic on purpose: the payer opens this on their own
          // wallet, and the /wallet/home forwarder resolves the coin from the
          // slug in the path.
          const selectedCoin = findCoin(values.coin);
          const url = `${getDesktopWalletUrl()}${paymentLinkPath(
            getCoinSlug(selectedCoin),
          )}?address=${encodeURIComponent(
            selectedCoin?.walletAddress ?? '',
          )}&amount=${encodeURIComponent(
            values?.amount ?? '',
          )}${getLinkContractQuery(selectedCoin)}`;
          return (
            <>
              <p className={styles.listTitle}>{'Select Crypto'}</p>
              <div className={styles.dropdownContainer}>
                <SelectInputExchange
                  listData={coinOptions}
                  onValueChange={({target: {value}}) => {
                    if (value !== values.coin) {
                      setValues({
                        coin: value,
                        ...getAmountsForCoin(
                          values.currencyAmount,
                          findCoin(value),
                          values.coin ? '' : values.amount,
                        ),
                      });
                    }
                  }}
                  selectedValue={values.coin}
                  placeholder={'Select Crypto'}
                />
              </div>
              <div className={styles.boxInput}>
                <p className={styles.listTitle}>Amount</p>
                <input
                  className={styles.input}
                  placeholder='Enter amount of Crypto to send'
                  style={{
                    borderColor: errors.amount ? 'red' : 'var(--gray)',
                  }}
                  name='amount'
                  onChange={e => {
                    const tempValues = validateNumberInInput(
                      e.target.value,
                      selectedCoin?.decimal,
                    );
                    const tempAmount = multiplyBNWithFixed(
                      tempValues,
                      selectedCoin?.currencyRate,
                      2,
                    );
                    setFieldValue('amount', tempValues);
                    setFieldValue('currencyAmount', tempAmount);
                  }}
                  onBlur={handleBlur('amount')}
                  value={values.amount}
                  type='number'
                />
                {errors.amount && (
                  <p className={styles.textConfirm}>{errors.amount}</p>
                )}
              </div>
              <div className={styles.boxInput}>
                <p className={styles.listTitle}>Currency Amount</p>
                <input
                  className={styles.input}
                  placeholder={`Enter ${localCurrency} amount of Crypto to send`}
                  style={{
                    borderColor: errors.currencyAmount ? 'red' : 'var(--gray)',
                  }}
                  name='amount'
                  onChange={e => {
                    const tempValues = validateNumberInInput(e.target.value, 2);
                    setFieldValue('currencyAmount', tempValues);
                    const tempAmount = getCoinAmountFromFiat(
                      tempValues,
                      selectedCoin?.currencyRate,
                      selectedCoin?.decimal,
                    );
                    setFieldValue('amount', tempAmount);
                  }}
                  onBlur={handleBlur('currencyAmount')}
                  value={values.currencyAmount}
                  type='number'
                />
                {errors.currencyAmount && (
                  <p className={styles.textConfirm}>{errors.currencyAmount}</p>
                )}
              </div>
              {Number(values.amount) > 0 && selectedCoin?.walletAddress && (
                <div className={styles.rowView}>
                  <div className={styles.flexView}>
                    <p className={styles.url}>{url}</p>
                  </div>
                  <button
                    // variant="contained"
                    className={styles.copyButton}
                    // color="primary"
                    // startIcon={<CopyIcon />}
                    onClick={() => copyToClipboard(url, 'Link copied')}>
                    <CopyIcon />
                    <span>Copy</span>
                  </button>
                </div>
              )}
            </>
          );
        }}
      </Formik>
    </div>
  );
};

export default ReceivePaymentUrl;
