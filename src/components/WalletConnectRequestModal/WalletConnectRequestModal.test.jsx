/** @jest-environment jsdom */
/**
 * Approving a site: the connection is saved for the wallet the user approved
 * it with, also when another wallet is open by the time the site answers.
 *
 *   npx jest src/components/WalletConnectRequestModal
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {useSelector} from 'react-redux';
import {getWalletConnect} from 'dok-wallet-blockchain-networks/service/walletconnect';
import {showToast} from 'utils/toast';
import WalletConnectRequestModal from '.';

const mockDispatch = jest.fn();
jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
  useDispatch: () => mockDispatch,
  shallowEqual: (a, b) => a === b,
}));
jest.mock('utils/toast', () => ({showToast: jest.fn()}));
// Its browser build does not load here; the request below is in normal form.
jest.mock('@walletconnect/utils', () => ({
  getSdkError: jest.fn(),
  normalizeNamespaces: namespaces => namespaces,
}));
jest.mock('components/WalletConnectModalHeader', () => () => null);
jest.mock('components/WalletConnectChainRow', () => () => null);
jest.mock('components/WalletConnectVerifyBadge', () => () => null);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  removeWalletConnectSession: id => ({type: 'remove', args: [id]}),
  setWalletConnect: (...args) => ({type: 'session', args}),
  setWalletConnectWalletData: (...args) => ({type: 'walletData', args}),
}));
jest.mock('dok-wallet-blockchain-networks/service/walletconnect', () => ({
  getConnectErrorMessage: () => 'Get a new link.',
  getWalletConnect: jest.fn(),
  reconcileWalletConnectSessions: jest.fn(),
}));

const ethereum = {
  _id: 'eth',
  chain_name: 'ethereum',
  chain_display_name: 'Ethereum',
  symbol: 'ETH',
  type: 'coin',
  address: '0x2222222222222222222222222222222222222222',
};
const stateOf = open => ({
  walletConnect: {
    requestData: {
      id: 7,
      sessionId: 'pairing',
      name: 'Swap',
      url: 'https://swap.example',
      requiredNamespaces: {
        eip155: {
          chains: ['eip155:1'],
          methods: ['eth_sendTransaction'],
          events: ['chainChanged'],
        },
      },
      optionalNamespaces: {},
      relays: [{protocol: 'irn'}],
    },
  },
  wallets: {
    allWallets: [
      {clientId: 'a', walletName: 'First', coins: [ethereum]},
      {clientId: 'b', walletName: 'Second', coins: [ethereum]},
    ],
    currentWalletClientId: open,
  },
});

it('saves the connection for the wallet it was approved with', async () => {
  let answer;
  getWalletConnect.mockReturnValue({
    approveSession: jest.fn(
      () =>
        new Promise(resolve => {
          answer = resolve;
        }),
    ),
  });
  let open = 'a';
  const states = {a: stateOf('a'), b: stateOf('b')};
  useSelector.mockImplementation(selector => selector(states[open]));
  const page = render(
    <WalletConnectRequestModal visible={true} onClose={jest.fn()} />,
  );
  await act(async () => {
    fireEvent.click(screen.getByRole('button', {name: 'Accept'}));
  });
  open = 'b';
  await act(async () => {
    page.rerender(
      <WalletConnectRequestModal visible={true} onClose={jest.fn()} />,
    );
  });
  await act(async () => answer({topic: 'topic'}));
  const saved = type =>
    mockDispatch.mock.calls
      .map(([action]) => action)
      .find(action => action.type === type)?.args;
  expect(saved('session')).toEqual([{pairing: {topic: 'topic'}}, 'a']);
  expect(saved('walletData')).toEqual([
    {pairing: [expect.objectContaining({address: ethereum.address})]},
    'a',
  ]);
});

it('says so when the connection could not be made', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  getWalletConnect.mockReturnValue({
    approveSession: async () => {
      throw new Error('Proposal expired');
    },
  });
  const state = stateOf('a');
  useSelector.mockImplementation(selector => selector(state));
  render(<WalletConnectRequestModal visible onClose={jest.fn()} />);
  await act(async () => {
    fireEvent.click(screen.getByText('Accept'));
  });
  expect(showToast).toHaveBeenCalledWith({
    type: 'errorToast',
    title: 'Could not connect',
    message: 'Get a new link.',
  });
});
