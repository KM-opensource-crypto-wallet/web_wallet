'use client';
import {useAppRoutes} from 'src/hooks/useAppRoutes';
import React, {useState, useMemo} from 'react';
import styles from './WithdrawStaking.module.css';
import {useSelector, useDispatch} from 'react-redux';
import {getLocalCurrency} from 'dok-wallet-blockchain-networks/redux/settings/settingsSelectors';
import {
  calculateEstimateFee,
  updateCurrentTransferData,
} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice';
import {currencySymbol} from 'data/currency';
import {selectCurrentCoin} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';
import BigNumber from 'bignumber.js';
import {
  isEVMChain,
  isHaveResourceTypeInCreateStakingScreen,
  isValidatorSupportCreateStakingScreen,
  multiplyBNWithFixed,
  resourcesData,
  validateBigNumberStr,
  validateNumber,
  validateNumberInInput,
} from 'dok-wallet-blockchain-networks/helper';
import {getCoinAmountFromFiat} from 'dok-wallet-blockchain-networks/helper/fiatAmount';
import {getUnstakingNote} from 'dok-wallet-blockchain-networks/service/coinStaking';
import StakingItem from 'components/StakingItem';
import {getRouteStateData} from 'dok-wallet-blockchain-networks/redux/extraData/extraSelectors';
import {setRouteStateData} from 'dok-wallet-blockchain-networks/redux/extraData/extraDataSlice';
import {useRouter} from 'next/navigation';
import PageTitle from 'components/PageTitle';
import InputField from './InputField';
import SelectInput from 'components/SelectInput';
import {setExchangeSuccess} from 'dok-wallet-blockchain-networks/redux/exchange/exchangeSlice';

const disableTextInputChain = ['solana'];

const isDisableTextInput = chain_name =>
  disableTextInputChain.includes(chain_name);

const WithdrawStaking = () => {
  const router = useRouter();
  const routes = useAppRoutes();
  const routeData = useSelector(getRouteStateData);
  const currentRouteData = routeData?.withdrawStaking;
  const selectedStake = currentRouteData?.selectedStake;
  const isWithdrawStaking = currentRouteData?.isWithdrawStaking;
  const isDeactivateStaking = currentRouteData?.isDeactivateStaking;
  const isStakingRewards = currentRouteData?.isStakingRewards;
  const hideResource = currentRouteData?.hideResource;
  const currentCoin = useSelector(selectCurrentCoin);
  // Rewards can be paid in another coin (COMP for staked USDC).
  const rewardSymbol = selectedStake?.rewardSymbol;
  const localCurrency = useSelector(getLocalCurrency);
  const isValidatorSupport = useMemo(() => {
    return isValidatorSupportCreateStakingScreen(currentCoin?.chain_name);
  }, [currentCoin?.chain_name]);

  const isResourceSupport = useMemo(() => {
    return isHaveResourceTypeInCreateStakingScreen(currentCoin?.chain_name);
  }, [currentCoin?.chain_name]);

  const resourceData = useMemo(() => {
    return isResourceSupport ? resourcesData[currentCoin?.chain_name] : null;
  }, [isResourceSupport, currentCoin?.chain_name]);

  const isEVMStaking =
    isDeactivateStaking && isEVMChain(currentCoin?.chain_name);

  const coinStaking = currentCoin?.staking;
  const currencyRate = currentCoin?.currencyRate;
  const stakingProviderList = useMemo(() => {
    if (!isEVMStaking) {
      return [];
    }
    const staking = Array.isArray(coinStaking) ? coinStaking : [];
    return staking.map(item => ({
      label: item?.validatorInfo?.name,
      value: item?.validatorInfo?.name,
      stakedAmount: item?.stakedAmount,
      fiatAmount: multiplyBNWithFixed(item?.stakedAmount, currencyRate, 2),
    }));
  }, [isEVMStaking, coinStaking, currencyRate]);

  const [selectedProvider] = useState(
    stakingProviderList.find(
      p =>
        p.value === selectedStake?.providerName ||
        p.value === selectedStake?.validatorInfo?.name,
    ) ||
      stakingProviderList[0] ||
      null,
  );

  const unstakingNote = isEVMStaking
    ? getUnstakingNote(selectedProvider?.value)
    : '';

  const [isMaxCheckbox, setIsMaxCheckbox] = useState(true);

  const [state, setState] = useState({
    resourceType:
      isResourceSupport && isDeactivateStaking ? resourceData?.[1] : null,
    amount: selectedStake?.stakedAmount || selectedStake?.amount || '0',
    currencyAmount: selectedStake?.fiatAmount || '0',
    errors: {},
  });
  const {amount, currencyAmount, errors, resourceType} = state;

  const availableAmount = useMemo(() => {
    if (isEVMStaking) {
      return selectedProvider?.stakedAmount || '0';
    }
    return selectedStake?.amount?.toString()
      ? selectedStake?.amount?.toString()
      : state?.resourceType?.value === 'ENERGY'
        ? currentCoin?.energyBalance
        : currentCoin?.bandwidthBalance;
  }, [
    isEVMStaking,
    selectedProvider?.stakedAmount,
    currentCoin?.bandwidthBalance,
    currentCoin?.energyBalance,
    selectedStake?.amount,
    state.resourceType?.value,
  ]);

  const availableAmountCurrency = useMemo(() => {
    if (selectedStake?.fiatAmount?.toString()) {
      return selectedStake?.fiatAmount?.toString();
    } else {
      const energyBalanceBN = new BigNumber(currentCoin?.energyBalance || 0);
      const bandwidthBalanceBN = new BigNumber(
        currentCoin?.bandwidthBalance || 0,
      );
      const currencyRateBN = new BigNumber(currentCoin?.currencyRate || 0);
      return currencyRateBN
        .multipliedBy(
          state.resourceType?.value === 'ENERGY'
            ? energyBalanceBN
            : bandwidthBalanceBN,
        )
        .toFixed(2);
    }
  }, [
    currentCoin?.bandwidthBalance,
    currentCoin?.currencyRate,
    currentCoin?.energyBalance,
    selectedStake?.fiatAmount,
    state.resourceType?.value,
  ]);
  const disableTextInput =
    isDisableTextInput(currentCoin?.chain_name) ||
    !isDeactivateStaking ||
    (isEVMStaking && isMaxCheckbox);

  const handleMaxCheckboxToggle = value => {
    setIsMaxCheckbox(value);
    if (value) {
      setState(prev => ({
        ...prev,
        amount: availableAmount,
        currencyAmount: availableAmountCurrency,
        errors: {},
      }));
    }
  };

  const dispatch = useDispatch();

  const title = isWithdrawStaking
    ? 'Withdraw Staking'
    : isDeactivateStaking
      ? 'Deactivate Staking'
      : isStakingRewards
        ? 'Claim Staking Rewards'
        : 'Withdraw Staking';

  const handleSubmitForm = async () => {
    const localErrors =
      isEVMStaking && isMaxCheckbox ? {} : checkError(amount, currencyAmount);
    if (Object.keys(localErrors).length === 0) {
      const stakingProviderName = isEVMStaking
        ? selectedProvider?.value || selectedStake?.validatorInfo?.name
        : selectedStake?.providerName || selectedStake?.validatorInfo?.name;
      dispatch(
        updateCurrentTransferData({
          validatorPubKey: selectedStake?.validator_address,
          stakingAddress: selectedStake?.staking_address,
          validatorName: selectedStake?.validatorInfo?.name,
          stakingProviderName,
          currentCoin,
          amount: validateBigNumberStr(amount),
          resourceType: resourceType?.value,
          isSendFunds: false,
          isMaxCheckbox: isEVMStaking && isMaxCheckbox,
          rewardSymbol,
        }),
      );
      dispatch(
        calculateEstimateFee({
          isFetchNonce: true,
          fromAddress: currentCoin?.address,
          contractAddress:
            selectedStake?.validator_address || currentCoin?.contractAddress,
          amount: validateBigNumberStr(amount),
          tokenDecimals: currentCoin?.decimal,
          validatorPubKey: selectedStake?.validator_address,
          stakingAddress: selectedStake?.staking_address,
          isWithdrawStaking: isWithdrawStaking,
          isDeactivateStaking: isDeactivateStaking,
          isStakingRewards: isStakingRewards,
          resourceType: resourceType?.value,
          stakingProviderName,
          isMaxCheckbox: isEVMStaking && isMaxCheckbox,
        }),
      );
      dispatch(setExchangeSuccess(false));
      dispatch(
        setRouteStateData({
          transfer: {
            fromScreen: 'Staking',
            isDeactivateStaking,
            isWithdrawStaking,
            isStakingRewards,
          },
        }),
      );
      router.push(routes.coin.confirmStaking());
    } else {
      setState({
        ...state,
        errors: localErrors,
      });
    }
  };

  const checkError = (localAmount, localCurrencyAmount) => {
    const error = {};
    const numLocalAmount = validateNumber(localAmount);
    const numLocalCurrencyAmount = validateNumber(localCurrencyAmount);

    if (
      !numLocalAmount ||
      !numLocalCurrencyAmount ||
      numLocalAmount < 0 ||
      numLocalCurrencyAmount < 0
    ) {
      if (!numLocalAmount || numLocalAmount < 0) {
        error.amount = 'Amount is required and must be a positive number';
      }
      if (numLocalCurrencyAmount < 0) {
        error.currencyAmount =
          'Currency Amount is required and must be a positive number';
      }
      return error;
    }
    const amountBN = new BigNumber(localAmount || 0);
    const currencyAmountBN = new BigNumber(localCurrencyAmount || 0);
    const availableAmountBN = new BigNumber(availableAmount || 0);
    const availableCurrencyAmountBN = new BigNumber(localCurrencyAmount || 0);
    if (amountBN.gt(availableAmountBN)) {
      error.amount = 'Amount is greater than available amount';
    }
    if (currencyAmountBN.gt(availableCurrencyAmountBN)) {
      error.currencyAmount = 'Currency Amount is greater than available amount';
    }
    return error;
  };
  const amountBN = new BigNumber(amount);
  const availableAmountBN = new BigNumber(availableAmount);
  const isValid =
    (isEVMStaking && isMaxCheckbox) ||
    (validateNumber(amount) && amountBN.lte(availableAmountBN));

  return (
    <div className={styles.contentContainerStyle}>
      <div>
        <PageTitle title={title} />
        <div style={{flex: 1}}>
          <div
            className={styles.container}
            style={{
              padding: '20px',
            }}>
            <div className={styles.formInput}>
              <div className={styles.title}>Staking Amount</div>
              <div className={styles.box}>
                <div className={styles.boxTitle}>{availableAmount}</div>
                <div className={styles.boxTitle}>
                  {rewardSymbol || currentCoin?.symbol}
                </div>
              </div>
              <div className={styles.box}>
                {!rewardSymbol && (
                  <div className={styles.boxBalance}>
                    {currencySymbol[localCurrency] || ''}
                    {availableAmountCurrency}
                  </div>
                )}
              </div>
              <div
                style={{
                  flex: 1,
                }}>
                {isEVMStaking && (
                  <div
                    className={`${styles.unstakeMaxCard} ${
                      isMaxCheckbox ? styles.unstakeMaxCardActive : ''
                    }`}
                    onClick={() => handleMaxCheckboxToggle(!isMaxCheckbox)}>
                    <div className={styles.unstakeMaxInfo}>
                      <div className={styles.unstakeMaxTitle}>
                        Unstake Entire Balance
                      </div>
                      <div className={styles.unstakeMaxSubtitle}>
                        Redeem all staked tokens at once
                      </div>
                    </div>
                    <input
                      type='checkbox'
                      className={styles.unstakeMaxSwitch}
                      checked={isMaxCheckbox}
                      onChange={e => handleMaxCheckboxToggle(e.target.checked)}
                      onClick={e => e.stopPropagation()}
                    />
                  </div>
                )}
                <div className={styles.boxInput}>
                  <div className={styles.listTitle}>Staking Amount</div>
                  <div className={styles.inputView}>
                    <InputField
                      label='Enter amount for staking'
                      name='amount'
                      inputSx={{
                        color: errors.amount
                          ? 'red'
                          : 'var(--borderActiveColor)',
                      }}
                      inputError={errors.amount}
                      onChange={event => {
                        const tempValues = validateNumberInInput(
                          event.target.value,
                          currentCoin?.decimal,
                        );
                        const tempAmount = multiplyBNWithFixed(
                          tempValues,
                          currentCoin?.currencyRate,
                          2,
                        );
                        const localErrors = checkError(tempValues, tempAmount);
                        setState({
                          ...state,
                          currencyAmount: tempAmount,
                          amount: tempValues,
                          errors: localErrors,
                        });
                      }}
                      disableTextInput={disableTextInput}
                      value={amount}
                      maxBtnClick={() => {
                        setState({
                          ...state,
                          currencyAmount: availableAmountCurrency,
                          amount: availableAmount,
                        });
                      }}
                    />
                  </div>
                  {errors.amount && (
                    <div className={styles.textConfirm}>{errors.amount}</div>
                  )}
                </div>
                {!rewardSymbol && (
                  <div className={styles.boxInput}>
                    <div className={styles.listTitle}>Fiat Staking Amount</div>
                    <div className={styles.inputView}>
                      <InputField
                        label={`Enter ${localCurrency} amount for staking`}
                        name='currencyAmount'
                        inputSx={{
                          color: errors.currencyAmount
                            ? 'red'
                            : 'var(--borderActiveColor)',
                        }}
                        inputError={errors.currencyAmount}
                        onChange={event => {
                          const tempValues = validateNumberInInput(
                            event.target.value,
                            2,
                          );
                          const tempAmount = getCoinAmountFromFiat(
                            tempValues,
                            currentCoin?.currencyRate,
                            currentCoin?.decimal,
                          );
                          const localErrors = checkError(
                            tempAmount,
                            tempValues,
                          );
                          setState({
                            ...state,
                            amount: tempAmount,
                            currencyAmount: tempValues,
                            errors: localErrors,
                          });
                        }}
                        disableTextInput={disableTextInput}
                        value={currencyAmount}
                        maxBtnClick={() => {
                          setState({
                            ...state,
                            amount: availableAmount,
                            currencyAmount: availableAmountCurrency,
                          });
                        }}
                      />
                    </div>
                    {errors.amount && (
                      <div className={styles.textConfirm}>{errors.amount}</div>
                    )}
                  </div>
                )}
                {isEVMStaking && stakingProviderList.length > 0 && (
                  <div className={styles.boxInput}>
                    <div className={styles.listTitle}>Staking Provider</div>
                    <StakingItem item={selectedStake} isWithdraw={false} />
                    {!!unstakingNote && (
                      <div className={styles.unstakeMaxSubtitle}>
                        {unstakingNote}
                      </div>
                    )}
                  </div>
                )}
                {isValidatorSupport && !isEVMStaking && (
                  <div className={styles.boxInput}>
                    <div className={styles.listTitle}>Validator</div>
                    <StakingItem
                      item={selectedStake}
                      isWithdraw={false}
                      showReward={false}
                    />
                  </div>
                )}
                {isResourceSupport &&
                  !!resourceData?.length &&
                  !hideResource && (
                    <div className={styles.boxInput}>
                      <div className={styles.listTitle}>Resource Type</div>
                      <div className={styles.addressView}>
                        <SelectInput
                          className={styles.selectInput}
                          placeholder={'Select Resource Type'}
                          listData={resourceData}
                          onValueChange={value => {
                            const selected = resourceData?.find(
                              item => item?.value === value,
                            );
                            setState({...state, resourceType: selected});
                          }}
                          value={resourceType?.value}
                          renderValue={value => {
                            const selected = resourceData?.find(
                              item => item?.value === value,
                            );
                            return selected?.label || value;
                          }}
                        />
                      </div>
                    </div>
                  )}
              </div>
            </div>
            <div className={styles.nextContainer}>
              <button
                disabled={!isValid}
                className={styles.button}
                style={{
                  backgroundColor: isValid
                    ? 'var(--background)'
                    : 'var(--gray)',
                }}
                onClick={handleSubmitForm}>
                <div className={styles.buttonTitle}>Next</div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default WithdrawStaking;
