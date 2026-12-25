'use client';

import React from 'react';
import Image from 'next/image';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import s from './CoinSelectorTrigger.module.css';

// The clickable coin pill inside a SwapCard. The whole pill is the click
// target, replacing the old dropdown select.
const CoinSelectorTrigger = ({option, onPress}) => {
  const symbol = option?.options?.symbol?.toUpperCase();
  const icon = option?.options?.icon;
  const chainName = option?.options?.chain_display_name;
  // Set only when another coin has the same symbol and network.
  const contractLabel = option?.options?.contract_label;
  const spokenName = [symbol, contractLabel].filter(Boolean).join(', ');

  return (
    <button
      type='button'
      className={s.container}
      onClick={onPress}
      aria-label={symbol ? `Change coin, ${spokenName}` : 'Select coin'}>
      {!!icon && (
        <div className={s.iconBox}>
          <Image
            src={icon}
            alt=''
            width={30}
            height={30}
            unoptimized
            className={s.icon}
          />
        </div>
      )}
      <div className={s.labelBox}>
        <p className={s.symbol}>{symbol || 'Select coin'}</p>
        {!!chainName && <p className={s.chain}>{chainName}</p>}
        {!!contractLabel && <p className={s.chain}>{contractLabel}</p>}
      </div>
      <KeyboardArrowDownIcon sx={{fontSize: 18, color: 'var(--gray)'}} />
    </button>
  );
};

export default CoinSelectorTrigger;
