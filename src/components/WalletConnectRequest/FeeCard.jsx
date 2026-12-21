import React from 'react';
import TokenIcon from './TokenIcon';
import s from './WalletConnectRequest.module.css';

/**
 * Network fee: the chain's coin on the left; fiat and the amount on the
 * right. Without an amount (the wallet sets the fee, or the check is
 * running) `note` takes its place.
 */
const FeeCard = ({native, symbol, icon, fiat, note}) => {
  const amount = native ? `${native} ${symbol || ''}`.trim() : null;
  const top = fiat || amount || note || '—';
  const below = [fiat ? amount : null, amount ? note : null].filter(Boolean);
  return (
    <>
      <p className={s.section}>{'Network fee'}</p>
      <div className={s.card}>
        <div className={s.row}>
          <div className={s.startWrap}>
            <TokenIcon icon={icon} symbol={symbol} />
            <span className={s.strong}>{symbol || ''}</span>
          </div>
          <div className={s.endColumn}>
            <span className={s.end}>{top}</span>
            {below.map(text => (
              <span key={text} className={s.endSub}>
                {text}
              </span>
            ))}
          </div>
        </div>
      </div>
    </>
  );
};

export default FeeCard;
