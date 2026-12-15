import React from 'react';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import s from './WalletConnectRequest.module.css';

const SIGNATURE_NOTE =
  "The site may not accept a changed amount. If it fails, try again with the site's amount.";

const Choice = ({value, selected, title, onChoose, children}) => (
  <div className={`${s.choice} ${selected ? s.choiceSelected : ''}`}>
    <label className={s.choiceHead}>
      <input
        type='radio'
        name='approval-amount'
        value={value}
        checked={selected}
        onChange={() => onChoose(value)}
      />
      <span className={s.choiceTitle}>{title}</span>
    </label>
    {children}
  </div>
);

/**
 * The approval amount of a WalletConnect approve or permit, shown in place of
 * the request like Advanced: the amount the site asked for, or a custom one
 * in token units. Display and input only: the state, the checks and what
 * Save keeps live in useWalletConnectApprovalEdit; the walletConnect thunk
 * checks the amount again before signing. Back discards what was typed.
 */
const ApprovalAmountView = ({
  siteAmount,
  symbol,
  balance,
  choice,
  customText,
  error,
  isSignature,
  onChoose,
  onChangeCustomText,
  onSave,
  onBack,
}) => {
  const isCustom = choice === 'custom';
  return (
    <>
      <div className={s.header}>
        <button
          type='button'
          className={s.headerButton}
          onClick={onBack}
          aria-label='Back'>
          <ChevronLeftIcon />
        </button>
        <p className={s.headerTitle}>{'Approval amount'}</p>
        <span className={s.headerButton} />
      </div>
      <div className={s.advanced}>
        <p className={s.note}>
          {`The most ${
            symbol || 'of this token'
          } the spender may move from your wallet.`}
        </p>
        <Choice
          value='site'
          selected={!isCustom}
          title='Requested by site'
          onChoose={onChoose}>
          <span className={s.choiceValue}>{siteAmount}</span>
        </Choice>
        <Choice
          value='custom'
          selected={isCustom}
          title='Custom amount'
          onChoose={onChoose}>
          {isCustom && (
            <>
              <div
                className={`${s.amountInput} ${error ? s.amountInputError : ''}`}>
                <input
                  type='text'
                  inputMode='decimal'
                  autoComplete='off'
                  autoFocus
                  aria-label='Custom amount in token units'
                  placeholder='Enter amount'
                  value={customText}
                  onChange={e => onChangeCustomText(e.target.value)}
                />
                {!!symbol && <span className={s.sub}>{symbol}</span>}
              </div>
              {balance != null && (
                <span className={s.sub}>
                  {`Your balance: ${balance}${symbol ? ` ${symbol}` : ''}`}
                </span>
              )}
              {!!error && <span className={s.danger}>{error}</span>}
            </>
          )}
        </Choice>
        {isSignature && <p className={s.note}>{SIGNATURE_NOTE}</p>}
      </div>
      <button
        type='button'
        className={s.confirm}
        disabled={isCustom && !!error}
        onClick={onSave}>
        {'Save'}
      </button>
    </>
  );
};

export default ApprovalAmountView;
