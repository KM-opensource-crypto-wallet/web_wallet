import {getSendLinkPrefill} from './linkPrefill';

const XRP = {chain_name: 'ripple', decimal: 6};
const TOKEN_0 = {chain_name: 'ethereum', decimal: 0};

describe('getSendLinkPrefill', () => {
  it('cuts the amount to the coin decimals, never rounding up', () => {
    expect(getSendLinkPrefill({amount: '0.5', coin: TOKEN_0}).amount).toBe('0');
    expect(getSendLinkPrefill({amount: '1.2345678', coin: XRP}).amount).toBe(
      '1.234567',
    );
    expect(getSendLinkPrefill({amount: '25', coin: XRP}).amount).toBe('25');
    expect(getSendLinkPrefill({amount: null, coin: XRP}).amount).toBe('');
  });

  it('fills in the memo or tag on chains that send one', () => {
    expect(getSendLinkPrefill({memo: ' 12345 ', coin: XRP}).memo).toBe('12345');
  });

  it('leaves the memo out on chains without one, or when the link has none', () => {
    expect(getSendLinkPrefill({memo: '12345', coin: TOKEN_0}).memo).toBe('');
    expect(getSendLinkPrefill({memo: null, coin: XRP}).memo).toBe('');
  });
});
