/** @jest-environment jsdom */
/**
 * The WalletConnect request window: a tick counts for the warning it was given
 * for, and closing the window is an answer to the site.
 *
 *   npx jest src/components/WalletConnectTransactionModal
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {useSelector} from 'react-redux';
import {walletConnect} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {fetchEvmWalletConnectFeeEstimate} from 'dok-wallet-blockchain-networks/service/walletConnectFee';
import {rejectSessionRequest} from 'dok-wallet-blockchain-networks/service/walletconnect';
import WalletConnectTransactionModal from '.';

// Needs TextEncoder at load, which jsdom lacks; no Bitcoin request is read here.
jest.mock('dok-wallet-blockchain-networks/service/bitcoinEcc', () => ({
  ensureEccInit: jest.fn(),
}));
// Ships untranspiled ESM; no Solana transaction is read here.
jest.mock('@solana/web3.js', () => ({
  PublicKey: class {},
  VersionedTransaction: {deserialize: jest.fn()},
}));
jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
  useDispatch: () => jest.fn(),
  shallowEqual: (a, b) => a === b,
}));
jest.mock('utils/toast', () => ({showToast: jest.fn()}));
jest.mock('utils/copyToClipboard', () => ({copyToClipboard: jest.fn()}));
// The password window: `mockConfirmPassword` is a right password.
let mockConfirmPassword;
jest.mock('components/ModalConfirmTransaction', () => ({onSuccess}) => {
  mockConfirmPassword = onSuccess;
  return null;
});
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  walletConnect: jest.fn(),
}));
jest.mock('dok-wallet-blockchain-networks/service/walletconnect', () => ({
  rejectSessionRequest: jest.fn(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/service/walletConnectSimulation',
  () => ({fetchWalletConnectSimulation: jest.fn(() => new Promise(() => {}))}),
);
jest.mock('dok-wallet-blockchain-networks/service/walletConnectDecode', () => ({
  fetchWalletConnectDecodedRequest: jest.fn(() => new Promise(() => {})),
}));
jest.mock('dok-wallet-blockchain-networks/service/walletConnectFee', () => ({
  fetchEvmWalletConnectFeeDefaults: jest.fn(() => new Promise(() => {})),
  fetchEvmWalletConnectFeeEstimate: jest.fn(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/service/walletConnectNetworkFee',
  () => ({
    fetchWalletConnectNetworkFee: jest.fn(async () => ({
      requestId: 7,
      state: 'ready',
      fee: {
        gasNeeded: '21000',
        gasPrice: '20000000000',
        maxFeePerGas: null,
        maxPriorityFeePerGas: null,
        balanceWei: '1000000000000000000',
      },
    })),
  }),
);

const OWNER = '0x2222222222222222222222222222222222222222';
const ethereum = {
  key: 'eip155:1',
  chain_name: 'ethereum',
  chain_symbol: 'ETH',
  symbol: 'ETH',
  type: 'coin',
  decimal: 18,
  address: OWNER,
  privateKey: 'key-0',
};
const state = {
  walletConnect: {
    transactionRequestData: {
      id: 7,
      topic: 'topic',
      sessionId: 'session',
      chainId: 'eip155:1',
      method: 'eth_sendTransaction',
      params: [
        {
          from: OWNER,
          to: '0x1111111111111111111111111111111111111111',
          value: '0x0',
          data: '0x12345678',
          gas: '0x5208',
          gasPrice: '0x5d21dba000', // 400 gwei
        },
      ],
      peerMeta: {name: 'Swap', url: 'https://swap.example', icons: []},
    },
  },
  settings: {localCurrency: 'USD'},
  wallets: {
    allWallets: [
      {
        clientId: 'c1',
        walletName: 'Main wallet',
        coins: [ethereum],
        walletData: {session: [ethereum]},
      },
    ],
    currentWalletClientId: 'c1',
  },
};

let answerFee;
const onClose = jest.fn();
beforeEach(async () => {
  jest.clearAllMocks();
  useSelector.mockImplementation(selector => selector(state));
  fetchEvmWalletConnectFeeEstimate.mockReturnValue(
    new Promise(resolve => {
      answerFee = resolve;
    }),
  );
  await act(async () => {
    render(<WalletConnectTransactionModal visible={true} onClose={onClose} />);
  });
});

const confirmButton = () => screen.getByRole('button', {name: 'Confirm'});
const tick = () => screen.getByRole('checkbox');

it('asks for the tick again when another warning comes', async () => {
  fireEvent.click(tick());
  expect(tick().checked).toBe(true);
  await act(async () => answerFee({gasPrice: '20000000000'}));
  expect(tick().checked).toBe(false);
  expect(confirmButton().disabled).toBe(true);
  fireEvent.click(tick());
  expect(confirmButton().disabled).toBe(false);
});

it('signs nothing when the warning comes while the password is asked', async () => {
  fireEvent.click(tick());
  await act(async () => answerFee({gasPrice: '20000000000'}));
  await act(async () => mockConfirmPassword());
  expect(walletConnect).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(tick());
  await act(async () => mockConfirmPassword());
  expect(walletConnect).toHaveBeenCalledTimes(1);
});

it.each([
  [
    'a click beside it',
    () => fireEvent.click(document.querySelector('.MuiBackdrop-root')),
  ],
  [
    'Escape',
    () => fireEvent.keyDown(screen.getByRole('presentation'), {key: 'Escape'}),
  ],
])('%s rejects the request', (_name, close) => {
  close();
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(rejectSessionRequest).toHaveBeenCalledWith({id: 7, topic: 'topic'});
});
