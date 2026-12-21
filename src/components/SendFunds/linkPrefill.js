import {
  isMemoSupportChain,
  truncateToCoinDecimals,
} from 'dok-wallet-blockchain-networks/helper';

/**
 * What a payment link (?address=..&amount=..&memo=..) fills in on the send
 * form of `coin`. The amount is cut to the coin's decimals (never rounded
 * up), so the form shows what will be signed. The memo or tag is kept only
 * on chains that send one; elsewhere the form has no field for it.
 */
export const getSendLinkPrefill = ({amount, memo, coin}) => ({
  amount: truncateToCoinDecimals(amount, coin?.decimal) || '',
  memo:
    isMemoSupportChain(coin?.chain_name) && typeof memo === 'string'
      ? memo.trim()
      : '',
});
