'use client';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Formik} from 'formik';
import styles from './CryptoProviders.module.css';
import {shallowEqual, useDispatch, useSelector} from 'react-redux';
import {getUserCoinsOptions} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';
import {getBuyCryptoUrl} from 'dok-wallet-blockchain-networks/service/dokApi';
import {
  BUY_LINK_MESSAGES,
  getBuyLinkProblem,
  getBuyLinkRequestError,
} from 'dok-wallet-blockchain-networks/helper/buyLink';
import GoBackButton from 'components/GoBackButton';
import Image from 'next/image';
import {
  validateNumber,
  validateNumberInInput,
} from 'dok-wallet-blockchain-networks/helper';

import {getLocalCurrency} from 'dok-wallet-blockchain-networks/redux/settings/settingsSelectors';
import SelectInputExchange from 'components/SelectInputExchange';
import {amountValidation} from 'utils/validationSchema';
import SelectInput from 'components/SelectInput';
import OutlinedInput from '@mui/material/OutlinedInput';
import {toast} from 'react-toastify';
const copyIcon = require(`assets/images/icons`).default;
import {currencySymbol} from 'data/currency';
import FormControl from '@mui/material/FormControl';
import InputLabel from '@mui/material/InputLabel';

import {
  getBuyCryptoOffers,
  getBuyCryptoOffersNote,
  getCryptoProvidersLoading,
} from 'dok-wallet-blockchain-networks/redux/cryptoProviders/cryptoProvidersSelectors';
import {
  debounceFetchBuyCryptoQuote,
  fetchBuyCryptoQuote,
  clearBuyCryptoOffers,
} from 'dok-wallet-blockchain-networks/redux/cryptoProviders/cryptoProviderSlice';
import Loading from 'components/Loading';
import ModalAddCoins from 'components/ModalAddCoins';
import {isUsdtNotSupportedWL} from 'src/whitelabel/whiteLabelInfo';
import ModalRedirect from 'components/ModalRedirect';

const currencyPicker = [
  {
    label: '$ USD',
    value: 'USD',
  },
  {
    label: '€ EURO',
    value: 'EUR',
  },
];

const CryptoProviders = () => {
  const localCurrency = useSelector(getLocalCurrency);
  const coinOptions = useSelector(getUserCoinsOptions, shallowEqual);
  const cryptoProviders = useSelector(getBuyCryptoOffers);
  const offersNote = useSelector(getBuyCryptoOffersNote);
  const isLoading = useSelector(getCryptoProvidersLoading);
  const dispatch = useDispatch();
  const formikRef = useRef();
  const [modalAddCoinsVisible, setModalAddCoinsVisible] = useState(false);
  const [modalInfoVisible, setModalInfoVisible] = useState(false);
  const [buyCryptoUrl, setBuyCryptoUrl] = useState(null);
  const [loadingIndex, setLoadingIndex] = useState(null);
  const [selectedProvider, setSelectedProvider] = useState(null);

  useEffect(() => {
    // The offers of the last visit; no coin is picked yet.
    dispatch(clearBuyCryptoOffers({isNew: true}));
  }, [dispatch]);

  const finalCoinOptions = useMemo(() => {
    if (isUsdtNotSupportedWL()) {
      return coinOptions.filter(
        item =>
          !(
            item.options?.symbol?.toUpperCase() === 'USDT' ||
            (item.options?.symbol?.toUpperCase() === 'USDC' &&
              item.options?.chain_name === 'tron')
          ),
      );
    }
    return coinOptions;
  }, [coinOptions]);

  const handleNewTabClose = useCallback(() => {
    setBuyCryptoUrl(null);
    setModalInfoVisible(false);
  }, []);

  const handleNewTabLaunch = useCallback(() => {
    if (!buyCryptoUrl) return;

    const anchor = document.createElement('a');
    anchor.href = buyCryptoUrl;
    anchor.target = '_blank';
    anchor.rel = 'noopener';
    anchor.referrerPolicy = 'origin';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);

    handleNewTabClose();
  }, [buyCryptoUrl, handleNewTabClose]);

  const onPressItem = useCallback(async (item, index) => {
    let pendingTab = null;
    try {
      const selectedCoin = formikRef.current?.values?.selectedCoin?.options;
      const amount = formikRef.current?.values?.amount;
      const fiatCurrency = formikRef.current?.values?.fiatCurrency;
      if (!selectedCoin) {
        formikRef?.current?.setFieldError(
          'selectedCoin',
          'Please select a coin',
        );
        formikRef?.current?.setFieldTouched('selectedCoin', true);
        return;
      }
      if (isNaN(Number(amount)) || !Number(amount)) {
        formikRef?.current?.setFieldError(
          'amount',
          'Please enter a valid amount',
        );
        formikRef?.current?.setFieldTouched('amount', true);
        return;
      }

      const url = item?.extraData?.url;
      setSelectedProvider(item);
      if (item.title?.toLowerCase() === 'castor24') {
        return window.open('https://www.castor24.com/login', '_blank');
      }
      if (item.title?.toLowerCase() === '51pegasi') {
        return window.open('https://www.51pegasi.com/login', '_blank');
      } else if (url) {
        // A provider link is opened only when it is https and, if it names
        // a delivery address, that address is this wallet's own.
        const problem = getBuyLinkProblem(url, selectedCoin?.walletAddress);
        if (problem) {
          toast.error(BUY_LINK_MESSAGES[problem]);
          return;
        }
        return window.open(url, '_blank', 'noopener');
      } else {
        pendingTab = window.open('about:blank', '_blank');
        if (!pendingTab) {
          toast.error('Please allow pop-ups to continue');
          return;
        }
        pendingTab.opener = null;
        setLoadingIndex(index);
        let resp;
        try {
          resp = await getBuyCryptoUrl({
            ...item,
            selectedCoin,
            fiatCurrency,
            amount,
            appVersion: 'web',
            from_device: 'web',
          });
        } catch (e) {
          pendingTab.close();
          toast.error(getBuyLinkRequestError(e));
          return;
        }
        const redirectUrl = resp?.data;
        if (!redirectUrl) {
          pendingTab.close();
          toast.error('Unable to generate provider link');
          return;
        }
        const problem = getBuyLinkProblem(
          redirectUrl,
          selectedCoin?.walletAddress,
          resp?.deliveryAddress,
        );
        if (problem) {
          pendingTab.close();
          toast.error(BUY_LINK_MESSAGES[problem]);
          return;
        }
        pendingTab.location.replace(redirectUrl);
      }
    } catch (e) {
      pendingTab?.close();
      toast.error('Something went wrong');
      console.error('Error in press item', e);
    } finally {
      setLoadingIndex(null);
    }
  }, []);

  const submitQuote = useCallback(
    async (values, {isDebounce = false} = {}) => {
      const chainDetails = values?.selectedCoin?.options;
      if (!chainDetails) {
        return;
      }
      if (!values.amount || values?.amount === '0') {
        dispatch(clearBuyCryptoOffers());
        return;
      }
      const payload = {
        fiatCurrency: values?.fiatCurrency,
        amount: validateNumber(values?.amount) || '0',
        chain_name: chainDetails?.chain_name,
        type: chainDetails?.type,
        symbol: chainDetails?.symbol,
        walletAddress: chainDetails?.walletAddress,
        from_device: 'web',
      };
      if (isDebounce) {
        dispatch(debounceFetchBuyCryptoQuote(payload));
      } else {
        dispatch(fetchBuyCryptoQuote(payload));
      }
    },
    [dispatch],
  );

  const onSubmit = useCallback(
    async values => {
      submitQuote(values, {isDebounce: false});
    },
    [submitQuote],
  );

  return (
    <>
      <div className={styles.goBack}>
        <GoBackButton />
      </div>
      {modalAddCoinsVisible && (
        <ModalAddCoins
          visible={modalAddCoinsVisible}
          hideModal={setModalAddCoinsVisible}
        />
      )}
      {modalInfoVisible && (
        <ModalRedirect
          visible={modalInfoVisible}
          handleClose={handleNewTabClose}
          title={`Redirect to the ${selectedProvider?.title || 'provider'}`}
          message={'You will be automatically redirect in'}
          onOkay={handleNewTabLaunch}
        />
      )}
      <div className={styles.container}>
        <Formik
          innerRef={formikRef}
          initialValues={{
            amount: '100',
            selectedCoin: null,
            fiatCurrency: isUsdtNotSupportedWL() ? 'EUR' : localCurrency,
          }}
          validationSchema={amountValidation}
          onSubmit={onSubmit}>
          {({
            handleChange,
            handleBlur,
            handleSubmit,
            values,
            errors,
            touched,
            setFieldValue,
          }) => (
            <div>
              <p className={styles.textStyle}>{' Select Crypto'}</p>
              <div className={styles.dropdownContainer}>
                <SelectInputExchange
                  listData={finalCoinOptions}
                  onValueChange={event => {
                    const value = event.target.value;

                    const foundItem = finalCoinOptions.find(
                      item => item.value === value,
                    );
                    if (foundItem) {
                      setFieldValue('selectedCoin', foundItem);
                      submitQuote({...values, selectedCoin: foundItem});
                    }
                  }}
                  selectedValue={values?.selectedCoin?.value}
                  placeholder={'Select Crypto'}
                />
              </div>
              {errors.selectedCoin && touched.selectedCoin && (
                <p className={styles.textConfirm}>{errors.selectedCoin}</p>
              )}
              <div className={styles.addCoinRowView}>
                <p className={styles.text} style={{fontWeight: 700}}>
                  {'Looking for more coins?'}
                </p>
                <p
                  className={styles.highlightText}
                  onClick={e => setModalAddCoinsVisible(true)}>
                  {'Click here for add coins on selected wallet'}
                </p>
              </div>
              <div className={styles.rowView}>
                {isUsdtNotSupportedWL() ? (
                  <p className={styles.eurTextStyle}>{'€'}</p>
                ) : (
                  <div className={styles.fiatCurrencyPicker}>
                    <SelectInput
                      listData={currencyPicker}
                      onValueChange={value => {
                        setFieldValue('fiatCurrency', value);
                        submitQuote({...values, fiatCurrency: value});
                      }}
                      value={values.fiatCurrency}
                      placeholder={'Select Network'}
                      renderValue={p => {
                        return p === 'USD' ? '$' : '€';
                      }}
                    />
                  </div>
                )}
                <FormControl variant='outlined' fullWidth={true}>
                  <InputLabel
                    sx={{
                      color:
                        errors.amount && touched.amount
                          ? 'red'
                          : 'var(--borderActiveColor)',
                    }}
                    focused={false}>
                    Amount
                  </InputLabel>
                  <OutlinedInput
                    fullWidth
                    id='amount'
                    type={'text'}
                    name='amount'
                    onChange={e => {
                      const tempValues = validateNumberInInput(
                        e.target.value,
                        values?.selectedCoin?.options?.decimal,
                      );
                      setFieldValue('amount', tempValues);
                      submitQuote(
                        {...values, amount: tempValues},
                        {isDebounce: true},
                      );
                    }}
                    onBlur={handleBlur('amount')}
                    value={values.amount}
                    placeholder='Enter Amount'
                    label={'Amount'}
                    sx={{
                      '& .MuiOutlinedInput-notchedOutline': {
                        borderColor:
                          errors.amount && touched.amount
                            ? 'red'
                            : 'var(--sidebarIcon)',
                      },
                      '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                        borderColor:
                          errors.amount && touched.amount
                            ? 'red'
                            : 'var(--borderActiveColor)',
                      },
                      '& .MuiInputLabel-outlined': {
                        color:
                          errors.amount && touched.amount
                            ? 'red'
                            : 'var(--font)',
                      },
                      '&:hover fieldset': {
                        borderColor: 'var(--sidebarIcon) !important',
                      },
                    }}
                  />
                </FormControl>
              </div>
              {errors.amount && touched.amount && (
                <p className={styles.textConfirm}>{errors.amount}</p>
              )}
              {!!values?.selectedCoin?.options?.walletAddress && (
                <div className={styles.addressView}>
                  <div className={styles.rowView}>
                    <p className={styles.textStyle}>{'Wallet Address'}</p>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(
                          values?.selectedCoin?.options?.walletAddress || '',
                        );
                        toast.success('address copied');
                      }}>
                      <div style={{fill: 'var(--background)'}}>
                        {copyIcon.copy}
                      </div>
                    </button>
                  </div>
                  <p className={styles.address}>
                    {values?.selectedCoin?.options?.walletAddress || '' || ''}
                  </p>
                </div>
              )}
              <button
                className={styles.button}
                type='button'
                onClick={handleSubmit}>
                {'Check Best Price'}
              </button>
              {!!offersNote && <p className={styles.text}>{offersNote}</p>}
              <div className={styles.btnList}>
                {isLoading ? (
                  <div className={styles.flex1}>
                    <Loading />
                  </div>
                ) : (
                  cryptoProviders?.map((item, index) => {
                    const isItemLoading = loadingIndex === index;
                    return (
                      <button
                        key={index}
                        className={styles.btn}
                        disabled={loadingIndex !== null}
                        onClick={() => {
                          onPressItem(item, index);
                        }}>
                        <div className={styles.imageBox}>
                          <Image
                            src={item.src}
                            alt={item.title}
                            className={styles.image}
                            height={40}
                            width={40}
                          />
                        </div>
                        <div className={styles.btnBox}>
                          <p className={styles.btnTitle}>{item.title}</p>
                          {isItemLoading ? (
                            <Loading size={18} height={'auto'} />
                          ) : (
                            <p className={styles.btnCoins}>
                              {item?.fromAmount &&
                              item?.toAmount &&
                              values.selectedCoin
                                ? `${currencySymbol[values.fiatCurrency]}${
                                    item.fromAmount
                                  } ==> ${item.toAmount} ${
                                    values.selectedCoin?.options?.symbol
                                  }`
                                : ''}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </Formik>
      </div>
    </>
  );
};

export default CryptoProviders;
