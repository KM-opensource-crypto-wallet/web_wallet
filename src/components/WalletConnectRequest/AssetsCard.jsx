import React from 'react';
import CircularProgress from '@mui/material/CircularProgress';
import TokenIcon from './TokenIcon';
import s from './WalletConnectRequest.module.css';

/**
 * What the request moves in and out of the wallet. `assets` comes from
 * buildWalletConnectRequestView: a preview's balance changes, or, while the
 * preview loads, is not available or failed, what the request itself sends,
 * drawn grey under the note that says so.
 */
const AssetsCard = ({assets, onRetry}) => {
  if (!assets || assets.state === 'none') {
    return null;
  }
  const {items = [], note, totalFiat, simulated, canRetry, state} = assets;
  const signClass = negative =>
    !simulated ? s.muted : negative ? s.negative : s.positive;
  return (
    <>
      <p className={s.section}>{'Assets'}</p>
      <div className={s.card}>
        {!!note && (
          <div className={s.noteRow}>
            {state === 'loading' && (
              <CircularProgress size={16} sx={{color: 'var(--gray)'}} />
            )}
            <p className={s.note}>{note}</p>
          </div>
        )}
        {items.map((item, index) => (
          <div key={`${item.symbol}-${index}`} className={s.row}>
            <div className={s.startWrap}>
              <TokenIcon icon={item.icon} symbol={item.symbol} />
              <div className={s.column}>
                <span className={`${s.strong} ${simulated ? '' : s.muted}`}>
                  {`${item.direction === 'out' ? '−' : '+'}${item.amount} ${
                    item.symbol
                  }`}
                </span>
                {!item.verified && !item.isNft ? (
                  <span className={s.tag}>
                    {item.listed ? 'Not in this wallet' : 'Unverified'}
                  </span>
                ) : (
                  !!item.name && <span className={s.sub}>{item.name}</span>
                )}
              </div>
            </div>
            {!!item.fiat && (
              <span
                className={`${s.end} ${signClass(item.direction === 'out')}`}>
                {`${item.direction === 'out' ? '−' : '+'}${item.fiat}`}
              </span>
            )}
          </div>
        ))}
        {canRetry && (
          <button type='button' className={s.link} onClick={onRetry}>
            {'Try again'}
          </button>
        )}
        {!!totalFiat && (
          <>
            <div className={s.divider} />
            <div className={s.row}>
              <span className={s.strong}>{'Balance change'}</span>
              <span
                className={`${s.end} ${signClass(totalFiat.startsWith('−'))}`}>
                {totalFiat}
              </span>
            </div>
          </>
        )}
      </div>
    </>
  );
};

export default AssetsCard;
