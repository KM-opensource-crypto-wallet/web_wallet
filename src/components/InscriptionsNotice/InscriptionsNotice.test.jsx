/** @jest-environment jsdom */
import {render, screen} from '@testing-library/react';
import InscriptionsNotice from 'components/InscriptionsNotice';
import {INSCRIPTIONS_NOTICE} from 'dok-wallet-blockchain-networks/helper/inscriptionsNotice';

const shows = props => {
  const {unmount} = render(<InscriptionsNotice {...props} />);
  const found = screen.queryAllByText(INSCRIPTIONS_NOTICE).length;
  unmount();
  return found;
};

describe('InscriptionsNotice', () => {
  it('shows on the Taproot receive screen and on Bitcoin send forms', () => {
    expect(shows({chainName: 'bitcoin_taproot', isReceive: true})).toBe(1);
    expect(shows({chainName: 'bitcoin'})).toBe(1);
    expect(shows({chainName: 'bitcoin_taproot'})).toBe(1);
  });

  it('is not shown elsewhere', () => {
    expect(shows({chainName: 'bitcoin', isReceive: true})).toBe(0);
    expect(shows({chainName: 'ethereum'})).toBe(0);
  });
});
