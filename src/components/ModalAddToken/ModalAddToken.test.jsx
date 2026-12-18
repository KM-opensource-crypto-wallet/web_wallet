/** @jest-environment jsdom */
/**
 * Add Custom Token: an address that is not a token shows the network's
 * message (as on mobile) and keeps what was typed; a token address fills the
 * form. The chain is a stub; the lookup is the shared helper/tokenLookup.
 *
 *   npx jest src/components/ModalAddToken
 */
import React from 'react';
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react';
import ModalAddToken from './index';

const LINK = '0x514910771AF9Ca656af840dff83E8264EcF986CA';
const mockDispatch = jest.fn();

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: selector => selector(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectCurrentWallet: () => ({clientId: 'wallet-1', phrase: 'test phrase'}),
    selectWalletChainName: () => 'ethereum',
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/customRpc/customRpcSelectors',
  () => ({
    getCustomRPCWithData: () => undefined,
    selectAllCustomRpc: () => [],
  }),
);
jest.mock('dok-wallet-blockchain-networks/helper', () => ({
  ModalAddTokenList: [{value: 'ethereum', label: 'Ethereum', isEVM: true}],
  isEVMChain: () => true,
}));
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  addToken: payload => ({type: 'wallets/addToken', payload}),
}));
jest.mock(
  'dok-wallet-blockchain-networks/cryptoChain/chains/TronChain',
  () => ({
    TronChain: () => ({isValidAddress: () => false}),
  }),
);
jest.mock('dok-wallet-blockchain-networks/cryptoChain', () => ({
  getChain: () => ({
    isValidAddress: ({address}) => /^0x[0-9a-fA-F]{40}$/.test(address),
    getContract: async ({contractAddress}) =>
      contractAddress === '0x514910771AF9Ca656af840dff83E8264EcF986CA'
        ? {name: 'ChainLink Token', symbol: 'LINK', decimals: 18}
        : null,
  }),
}));
jest.mock('assets/images/icons', () => ({
  __esModule: true,
  default: {close: 'close'},
}));

let consoleError;
beforeEach(() => {
  mockDispatch.mockClear();
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => consoleError.mockRestore());

const loggedErrors = () =>
  consoleError.mock.calls.flat().map(String).join('\n');

const openOnEthereum = () => {
  render(<ModalAddToken visible hideModal={jest.fn()} />);
  fireEvent.mouseDown(screen.getByRole('combobox'));
  fireEvent.click(screen.getByRole('option', {name: 'Ethereum'}));
  return screen.getByPlaceholderText('Address');
};

const typeAddress = (input, value) =>
  fireEvent.change(input, {target: {value}});

describe('ModalAddToken', () => {
  it('shows the network message for an address that is not a token', async () => {
    const address = openOnEthereum();
    typeAddress(address, '0x5149');

    expect(
      await screen.findByText('Invalid ETHEREUM contract address'),
    ).toBeTruthy();
    expect(screen.queryByText(/contract_address/)).toBeNull();
    expect(address.value).toBe('0x5149');
    expect(loggedErrors()).not.toMatch(/uncontrolled|controlled input/);
  });

  it('shows no message before an address is typed', async () => {
    openOnEthereum();
    // Let the form's validation of the network change finish.
    await act(() => new Promise(resolve => setTimeout(resolve, 20)));
    expect(screen.queryByText(/contract_address/)).toBeNull();
    expect(screen.queryByText(/Invalid/)).toBeNull();
  });

  it('fills the token, clears the message and adds it', async () => {
    const address = openOnEthereum();
    typeAddress(address, '0x5149');
    await screen.findByText('Invalid ETHEREUM contract address');

    typeAddress(address, LINK);
    await waitFor(() =>
      expect(screen.getByPlaceholderText('Name').value).toBe('ChainLink Token'),
    );
    expect(screen.getByPlaceholderText('Symbol').value).toBe('LINK');
    expect(screen.getByPlaceholderText('Decimal').value).toBe('18');
    expect(screen.queryByText(/Invalid/)).toBeNull();

    const add = screen.getByRole('button', {name: 'Add new Coin'});
    await waitFor(() => expect(add.disabled).toBe(false));
    fireEvent.click(add);
    await waitFor(() => expect(mockDispatch).toHaveBeenCalledTimes(1));
    expect(mockDispatch.mock.calls[0][0].payload).toMatchObject({
      chain_name: 'ethereum',
      contractAddress: LINK,
      name: 'ChainLink Token',
      symbol: 'LINK',
      decimal: '18',
    });
    expect(loggedErrors()).not.toMatch(/uncontrolled|controlled input/);
  });
});
