/** @jest-environment jsdom */
/**
 * The WalletConnect request window: a tick counts for the warning it was given
 * for, and closing the window is an answer to the site.
 *
 *   npx jest src/components/WalletConnectTransactionModal
 */
import React from 'react';
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {useSelector} from 'react-redux';
import {walletConnect} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {fetchEvmWalletConnectFeeEstimate} from 'dok-wallet-blockchain-networks/service/walletConnectFee';
import {fetchWalletConnectNetworkFee} from 'dok-wallet-blockchain-networks/service/walletConnectNetworkFee';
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
        session: {session: {topic: 'topic'}},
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

it('signs nothing for another session on the same pairing', async () => {
  cleanup();
  const otherSession = {
    ...state,
    walletConnect: {
      transactionRequestData: {
        ...state.walletConnect.transactionRequestData,
        topic: 'older-topic',
      },
    },
  };
  useSelector.mockImplementation(selector => selector(otherSession));
  await act(async () => {
    render(<WalletConnectTransactionModal visible={true} onClose={onClose} />);
  });
  await act(async () => answerFee({gasPrice: '20000000000'}));
  fireEvent.click(tick());
  await act(async () => mockConfirmPassword());
  expect(walletConnect).not.toHaveBeenCalled();
  expect(rejectSessionRequest).toHaveBeenCalledWith({
    id: 7,
    topic: 'older-topic',
    error: {code: 5000, message: expect.stringMatching(/different address/)},
  });
});

// Installs from before one session per pairing: an older wallet holds the
// same pairing with its own session.
describe('a pairing held by two wallets', () => {
  const OTHER = '0x3333333333333333333333333333333333333333';
  const withOlderHolder = topic => ({
    ...state,
    walletConnect: {
      transactionRequestData: {
        ...state.walletConnect.transactionRequestData,
        topic,
      },
    },
    wallets: {
      ...state.wallets,
      allWallets: [
        {
          clientId: 'c0',
          walletName: 'Old wallet',
          coins: [{...ethereum, address: OTHER, privateKey: 'key-9'}],
          session: {session: {topic: 'older-topic'}},
          walletData: {session: [{...ethereum, address: OTHER}]},
        },
        ...state.wallets.allWallets,
      ],
    },
  });
  const openAndApprove = async topic => {
    cleanup();
    const twoHolders = withOlderHolder(topic);
    useSelector.mockImplementation(selector => selector(twoHolders));
    await act(async () => {
      render(
        <WalletConnectTransactionModal visible={true} onClose={onClose} />,
      );
    });
    const shown = document.body.textContent;
    await act(async () => answerFee({gasPrice: '20000000000'}));
    fireEvent.click(tick());
    await act(async () => mockConfirmPassword());
    return shown;
  };

  it('shows and signs with one wallet', async () => {
    const shown = await openAndApprove('topic');
    expect(shown).toMatch(/Main wallet \(/);
    expect(shown).not.toMatch(/Old wallet/);
    expect(walletConnect).toHaveBeenCalledWith(
      expect.objectContaining({walletAddress: OWNER, privateKey: 'key-0'}),
    );
  });

  it("refuses a request from the other holder's session", async () => {
    await openAndApprove('older-topic');
    expect(walletConnect).not.toHaveBeenCalled();
    expect(rejectSessionRequest).toHaveBeenCalledWith(
      expect.objectContaining({topic: 'older-topic'}),
    );
  });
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

// The window for a request of another network, signed by `coin`.
const openFor = async (coin, method, params) => {
  cleanup();
  const otherState = {
    ...state,
    walletConnect: {
      transactionRequestData: {
        ...state.walletConnect.transactionRequestData,
        chainId: coin.key,
        method,
        params,
      },
    },
    wallets: {
      ...state.wallets,
      allWallets: [
        {
          ...state.wallets.allWallets[0],
          coins: [coin],
          walletData: {session: [coin]},
        },
      ],
    },
  };
  useSelector.mockImplementation(selector => selector(otherState));
  await act(async () => {
    render(<WalletConnectTransactionModal visible={true} onClose={onClose} />);
  });
};

it('shows the text a Tezos message carries', async () => {
  const tezos = {
    key: 'tezos:NetXdQprcVkpaWU',
    chain_name: 'tezos',
    chain_symbol: 'XTZ',
    symbol: 'XTZ',
    type: 'coin',
    decimal: 6,
    address: 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb',
  };
  const TEXT = 'Tezos Signed Message: sign in';
  const hex = Array.from(TEXT, char =>
    char.charCodeAt(0).toString(16).padStart(2, '0'),
  ).join('');
  const micheline = '0501' + TEXT.length.toString(16).padStart(8, '0') + hex;
  await openFor(tezos, 'tezos_sign', {
    account: tezos.address,
    payload: micheline,
  });
  expect(screen.getByText(TEXT)).toBeTruthy();
  expect(screen.queryByText(micheline)).toBeNull();
});

// The wallet signs the text as the site wrote it, so that is what is shown.
it('shows an XRP message as it is signed, also when it looks like hex', async () => {
  const xrp = {
    key: 'xrpl:0',
    chain_name: 'ripple',
    chain_symbol: 'XRP',
    symbol: 'XRP',
    type: 'coin',
    decimal: 6,
    address: 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh',
  };
  await openFor(xrp, 'xrpl_signMessage', {message: '0x4C6F6720696E'});
  expect(screen.getByText('0x4C6F6720696E')).toBeTruthy();
  expect(screen.queryByText('Log in')).toBeNull();
});

// The signer works the fee of a Bitcoin payment out again and refuses one that
// is higher.
it.each([
  ['the fee on the screen', 'ready', '100'],
  ['no fee when none is known', 'failed', undefined],
])('gives the Bitcoin signer %s', async (_name, feeState, expected) => {
  const address = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu';
  fetchWalletConnectNetworkFee.mockResolvedValue({
    requestId: 7,
    state: feeState,
    fee:
      feeState === 'ready'
        ? {
            feeSats: '100',
            amountSats: '1000',
            totalSats: '1100',
            availableSats: '1400',
            problem: null,
          }
        : null,
  });
  await openFor(
    {
      key: 'bip122:000000000019d6689c085ae165831e93',
      chain_name: 'bitcoin',
      chain_symbol: 'BTC',
      symbol: 'BTC',
      type: 'coin',
      decimal: 8,
      address,
      privateKey: 'wif-0',
    },
    'sendTransfer',
    {
      account: address,
      recipientAddress: 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4',
      amount: '1000',
    },
  );
  await act(async () => mockConfirmPassword());
  expect(walletConnect.mock.calls[0][0].shownFeeSats).toBe(expected);
});
