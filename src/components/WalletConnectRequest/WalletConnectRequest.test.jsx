/** @jest-environment jsdom */
/**
 * Cards of the WalletConnect request screen: Assets (balance changes from the
 * preview, or what the request sends while the preview loads, is not
 * available or failed, with Try again after a failure) and Details (first
 * rows, the rest behind Show more, full addresses that copy on click).
 *
 *   npx jest src/components/WalletConnectRequest
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import {copyToClipboard} from 'utils/copyToClipboard';
import AssetsCard from './AssetsCard';
import DetailsCard from './DetailsCard';
import s from './WalletConnectRequest.module.css';

jest.mock('utils/copyToClipboard', () => ({copyToClipboard: jest.fn()}));
// next/jest maps a CSS module's classes to their own names.

const usdtOut = {
  direction: 'out',
  amount: '2',
  symbol: 'USDT',
  name: 'Tether USD',
  icon: null,
  fiat: '$2.00',
  verified: true,
  isNft: false,
};
const bnbIn = {
  direction: 'in',
  amount: '0.004646',
  symbol: 'BNB',
  name: 'BNB',
  icon: null,
  fiat: '$2.79',
  verified: true,
  isNft: false,
};
const assets = extra => ({
  state: 'ready',
  items: [],
  totalFiat: null,
  note: null,
  simulated: true,
  canRetry: false,
  ...extra,
});
const texts = container =>
  [...container.querySelectorAll('p, span, button')].map(node =>
    node.textContent.trim(),
  );

describe('AssetsCard', () => {
  it.each([
    ['loading', 'Checking what this transaction does…'],
    ['unavailable', 'Preview not available on this network.'],
    ['failed', 'Preview not available right now.'],
  ])('shows the note while the preview is %s', (state, note) => {
    render(<AssetsCard assets={assets({state, note, simulated: false})} />);
    expect(screen.getByText(note)).toBeTruthy();
  });

  it('shows coins out with a minus and coins in with a plus', () => {
    const {container} = render(
      <AssetsCard
        assets={assets({items: [usdtOut, bnbIn], totalFiat: '+$0.79'})}
      />,
    );
    expect(texts(container)).toEqual(
      expect.arrayContaining([
        'Assets',
        '−2 USDT',
        'Tether USD',
        '+0.004646 BNB',
        '−$2.00',
        '+$2.79',
        'Balance change',
        '+$0.79',
      ]),
    );
    expect(screen.getByText('+$2.79').className).toContain(s.positive);
    expect(screen.getByText('−$2.00').className).toContain(s.negative);
  });

  it('has no Balance change total when an item has no price', () => {
    render(<AssetsCard assets={assets({items: [usdtOut]})} />);
    expect(screen.queryByText('Balance change')).toBeNull();
  });

  it('shows what the request sends, greyed, under the note', () => {
    const note =
      'Preview not available on this network. From the request, not simulated. Other tokens may also move.';
    const {container} = render(
      <AssetsCard
        assets={assets({
          state: 'unavailable',
          items: [usdtOut],
          note,
          simulated: false,
        })}
      />,
    );
    const all = texts(container);
    expect(all.indexOf(note)).toBeGreaterThan(-1);
    expect(all.indexOf(note)).toBeLessThan(all.indexOf('−2 USDT'));
    expect(screen.getByText('−2 USDT').className).toContain(s.muted);
  });

  it('offers Try again after a failure', () => {
    const onRetry = jest.fn();
    const {rerender} = render(
      <AssetsCard assets={assets()} onRetry={onRetry} />,
    );
    expect(screen.queryByText('Try again')).toBeNull();
    rerender(
      <AssetsCard
        assets={assets({
          state: 'failed',
          note: 'Preview not available right now.',
          simulated: false,
          canRetry: true,
        })}
        onRetry={onRetry}
      />,
    );
    fireEvent.click(screen.getByText('Try again'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('marks a token the wallet does not know', () => {
    render(
      <AssetsCard
        assets={assets({items: [{...bnbIn, symbol: 'USDT', verified: false}]})}
      />,
    );
    expect(screen.getByText('Unverified')).toBeTruthy();
  });

  it('says a token from our coin list is not in this wallet', () => {
    render(
      <AssetsCard
        assets={assets({
          items: [
            {
              ...bnbIn,
              symbol: 'USDT',
              fiat: null,
              verified: false,
              listed: true,
            },
          ],
        })}
      />,
    );
    expect(screen.getByText('Not in this wallet')).toBeTruthy();
    expect(screen.queryByText('Unverified')).toBeNull();
  });

  it('draws nothing for a request with no assets', () => {
    const {container} = render(<AssetsCard assets={assets({state: 'none'})} />);
    expect(container.innerHTML).toBe('');
  });
});

const SPENDER = '0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af';
const details = {
  first: [
    {
      key: 'site',
      label: 'Site',
      kind: 'site',
      value: 'Uniswap',
      copy: 'https://app.uniswap.org',
    },
    {
      key: 'spender',
      label: 'Spender',
      kind: 'address',
      value: '0x66a9…A8Af',
      copy: SPENDER,
    },
    {
      key: 'amount',
      label: 'Amount',
      kind: 'amount',
      value: 'Unlimited',
      danger: true,
    },
  ],
  more: [
    {
      key: 'method',
      label: 'Method',
      kind: 'text',
      value: 'approve(address,uint256)',
    },
  ],
};

describe('DetailsCard', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the first rows, and the rest after Show more', () => {
    render(<DetailsCard details={details} />);
    expect(screen.getByText('Spender')).toBeTruthy();
    expect(screen.getByText('Unlimited')).toBeTruthy();
    expect(screen.queryByText('Method')).toBeNull();
    fireEvent.click(screen.getByText('Show more'));
    expect(screen.getByText('approve(address,uint256)')).toBeTruthy();
    fireEvent.click(screen.getByText('Show less'));
    expect(screen.queryByText('Method')).toBeNull();
  });

  it('has no Show more when there is nothing more', () => {
    render(<DetailsCard details={{...details, more: []}} />);
    expect(screen.queryByText('Show more')).toBeNull();
  });

  it('shows a danger amount in the error colour', () => {
    render(<DetailsCard details={details} />);
    expect(screen.getByText('Unlimited').className).toContain(s.danger);
  });

  it('shows the host the view model read, never the URL the site gave', () => {
    const site = {
      key: 'site',
      label: 'Site',
      kind: 'site',
      value: 'Uniswap',
      copy: 'https://app.uniswap.org@evil.example/x',
      host: 'evil.example',
      status: 'unknown',
    };
    const {container} = render(
      <DetailsCard details={{first: [site], more: []}} />,
    );
    expect(screen.getByText('evil.example')).toBeTruthy();
    expect(container.textContent).not.toContain('app.uniswap.org');
  });

  it('says Not verified for a site WalletConnect Verify did not confirm', () => {
    const shown = status => {
      const {container, unmount} = render(
        <DetailsCard
          details={{
            first: [
              {
                key: 'site',
                label: 'Site',
                kind: 'site',
                value: 'Uniswap',
                copy: 'https://app.uniswap.org',
                host: 'app.uniswap.org',
                status,
              },
            ],
            more: [],
          }}
        />,
      );
      const text = container.textContent;
      unmount();
      return text;
    };
    expect(shown('unknown')).toContain('Not verified');
    expect(shown('mismatch')).toContain('Not verified');
    expect(shown('scam')).toContain('Not verified');
    expect(shown('verified')).not.toContain('Not verified');
  });

  it('shows an address in full and copies it on click', () => {
    render(<DetailsCard details={details} />);
    expect(screen.queryByText('0x66a9…A8Af')).toBeNull();
    fireEvent.click(screen.getByText(SPENDER));
    expect(copyToClipboard).toHaveBeenCalledWith(
      SPENDER,
      'Copied to clipboard',
    );
  });

  it('names the card', () => {
    const {rerender} = render(<DetailsCard details={details} />);
    expect(screen.getByText('Details')).toBeTruthy();
    rerender(<DetailsCard details={details} title='Call 2' />);
    expect(screen.getByText('Call 2')).toBeTruthy();
  });
});

// The approval amount the user may change: Edit opens the editor; a saved
// amount is tagged Edited.
describe('DetailsCard approval amount', () => {
  const amount = extra => ({
    key: 'amount',
    label: 'Amount',
    kind: 'amount',
    value: 'Unlimited',
    danger: true,
    edit: 'approval',
    ...extra,
  });
  const card = (row, props) =>
    render(<DetailsCard details={{first: [row], more: []}} {...props} />);

  it('shows Edit on an amount the user may change and opens the editor', () => {
    const onEditApproval = jest.fn();
    card(amount(), {onEditApproval});
    fireEvent.click(screen.getByText('Edit'));
    expect(onEditApproval).toHaveBeenCalledTimes(1);
    expect(copyToClipboard).not.toHaveBeenCalled();
  });

  it('tags an amount the user changed', () => {
    card(amount({value: '5 USDT', danger: false, edited: true}), {
      onEditApproval: jest.fn(),
    });
    expect(screen.getByText('5 USDT')).toBeTruthy();
    expect(screen.getByText('Edited')).toBeTruthy();
    expect(screen.getByText('Edit')).toBeTruthy();
  });

  it('offers no Edit without a handler or on other rows', () => {
    const {unmount} = card(amount());
    expect(screen.queryByText('Edit')).toBeNull();
    unmount();
    card(amount({edit: undefined}), {onEditApproval: jest.fn()});
    expect(screen.queryByText('Edit')).toBeNull();
  });
});
