import React from 'react';
import s from './WalletConnectRequest.module.css';

// A token's icon, or its first letter when the wallet has no icon for it
// ("?" for a token known only by its address).
const TokenIcon = ({icon, symbol}) => {
  if (icon) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={icon} alt='' className={s.icon} />;
  }
  const text = String(symbol || '');
  const letter = !text || /^0x|^\d/i.test(text) ? '?' : text[0].toUpperCase();
  return <span className={s.iconFallback}>{letter}</span>;
};

export default TokenIcon;
