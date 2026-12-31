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
import {checkWalletConnectApprovalToken} from 'dok-wallet-blockchain-networks/service/walletConnectApprovalToken';
import {fetchEvmWalletConnectFeeEstimate} from 'dok-wallet-blockchain-networks/service/walletConnectFee';
import {fetchWalletConnectNetworkFee} from 'dok-wallet-blockchain-networks/service/walletConnectNetworkFee';
import {fetchWalletConnectSimulation} from 'dok-wallet-blockchain-networks/service/walletConnectSimulation';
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
// Asks a node about a token the wallet does not hold.
jest.mock(
  'dok-wallet-blockchain-networks/service/walletConnectApprovalToken',
  () => {
    const actual = jest.requireActual(
      'dok-wallet-blockchain-networks/service/walletConnectApprovalToken',
    );
    return {
      ...actual,
      checkWalletConnectApprovalToken: jest.fn(
        actual.checkWalletConnectApprovalToken,
      ),
    };
  },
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
  // The signer works the fee out again and refuses one that is higher.
  expect(walletConnect.mock.calls[0][0].shownEvmFee).toEqual({
    gasLimit: '21000',
    maxPriceWei: '400000000000',
    tipWei: null,
    l1FeeWei: null,
  });
});

// The signer works the fee out again and refuses one that is higher.
it.each([
  ['the fee on the screen', {state: 'ready', fee: {feeUnits: '1420'}}, '1420'],
  ['no fee when none is known', {state: 'failed', fee: null}, undefined],
])('gives the signer of Tezos %s', async (_name, networkFee, expected) => {
  cleanup();
  const account = 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb';
  const tezos = {
    ...ethereum,
    key: 'tezos:mainnet',
    chain_name: 'tezos',
    chain_symbol: 'XTZ',
    symbol: 'XTZ',
    decimal: 6,
    address: account,
  };
  const [wallet] = state.wallets.allWallets;
  const request = {
    ...state,
    walletConnect: {
      transactionRequestData: {
        ...state.walletConnect.transactionRequestData,
        chainId: 'tezos:mainnet',
        method: 'tezos_send',
        params: {
          account,
          operations: [
            {
              kind: 'transaction',
              amount: '1000000',
              destination: 'tz1aSkwEot3L2kmUvcoxzjMomb9mvBNuzFK6',
            },
          ],
        },
      },
    },
    wallets: {
      ...state.wallets,
      allWallets: [{...wallet, coins: [tezos], walletData: {session: [tezos]}}],
    },
  };
  useSelector.mockImplementation(selector => selector(request));
  fetchWalletConnectNetworkFee.mockResolvedValueOnce({
    requestId: 7,
    ...networkFee,
  });
  await act(async () => {
    render(<WalletConnectTransactionModal visible={true} onClose={onClose} />);
  });
  await act(async () => mockConfirmPassword());
  expect(walletConnect.mock.calls[0][0].shownFeeUnits).toBe(expected);
});

it.each(['data', 'input', 'both'])(
  'keeps an approval with a changed amount readable with the call in %s',
  async place => {
    cleanup();
    const token = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
    const call = `0x095ea7b3${'11'
      .repeat(20)
      .padStart(64, '0')}${(5000000).toString(16).padStart(64, '0')}`;
    const [wallet] = state.wallets.allWallets;
    const approval = {
      ...state,
      walletConnect: {
        transactionRequestData: {
          ...state.walletConnect.transactionRequestData,
          params: [
            {
              from: OWNER,
              to: token,
              ...(place !== 'input' && {data: call}),
              ...(place !== 'data' && {input: call}),
            },
          ],
        },
      },
      wallets: {
        ...state.wallets,
        allWallets: [
          {
            ...wallet,
            coins: [
              ethereum,
              {
                ...ethereum,
                type: 'token',
                symbol: 'USDC',
                contractAddress: token,
                decimal: 6,
                totalAmount: '50',
              },
            ],
          },
        ],
      },
    };
    useSelector.mockImplementation(selector => selector(approval));
    await act(async () => {
      render(
        <WalletConnectTransactionModal visible={true} onClose={onClose} />,
      );
    });
    expect(document.body.textContent).toMatch(/5 USDC/);
    fireEvent.click(screen.getByRole('button', {name: /edit/i}));
    fireEvent.click(screen.getByText('Custom amount'));
    fireEvent.change(screen.getByPlaceholderText('Enter amount'), {
      target: {value: '1'},
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', {name: 'Save'}));
    });
    const shown = document.body.textContent;
    expect(shown).toMatch(/1 USDC/);
    expect(shown).toMatch(/0x1111/);
    expect(shown).not.toMatch(/Invalid data|5 USDC/);
  },
);

describe('the wallet the session belongs to', () => {
  const url = 'https://my-node.test';
  const showWith = async coins => {
    cleanup();
    jest.clearAllMocks();
    const [wallet] = state.wallets.allWallets;
    const other = {
      ...state,
      customRpc: {
        customRpcList: {
          ethereum_c1: {customRpcUrl: url},
          ethereum_c2: {customRpcUrl: 'https://other-node.test'},
        },
      },
      wallets: {
        allWallets: [
          {
            ...wallet,
            coins,
            // Saved with the session: the rate of the day it was made.
            walletData: {session: [{...ethereum, currencyRate: '1000'}]},
          },
          {clientId: 'c2', walletName: 'Open wallet', coins: []},
        ],
        currentWalletClientId: 'c2',
      },
    };
    useSelector.mockImplementation(selector => selector(other));
    await act(async () => {
      render(
        <WalletConnectTransactionModal visible={true} onClose={onClose} />,
      );
    });
    return document.body.textContent;
  };

  it("shows the fee with today's price, not the one of the session", async () => {
    // 21000 x 400 gwei = 0.0084 ETH
    expect(await showWith([{...ethereum, currencyRate: '3000'}])).toMatch(
      /\$25\.20/,
    );
    const without = await showWith([]);
    expect(without).toMatch(/0\.0084/);
    expect(without).not.toMatch(/\$8\.40/);
  });

  it('asks its own node every question about the request', async () => {
    await showWith([ethereum]);
    for (const question of [
      fetchWalletConnectNetworkFee,
      fetchWalletConnectSimulation,
      fetchEvmWalletConnectFeeEstimate,
    ]) {
      expect(question).toHaveBeenCalledWith(
        expect.objectContaining({customRpcUrl: url}),
      );
    }
  });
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
const openFor = async (coin, method, params, peerMeta) => {
  cleanup();
  const otherState = {
    ...state,
    walletConnect: {
      transactionRequestData: {
        ...state.walletConnect.transactionRequestData,
        chainId: coin.key,
        method,
        params,
        ...(peerMeta && {peerMeta}),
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

it('shows the bytes of a message that is not text, and does not sign it', async () => {
  const tron = {
    key: 'tron:0x2b6653dc',
    chain_name: 'tron',
    chain_symbol: 'TRX',
    symbol: 'TRX',
    type: 'coin',
    decimal: 6,
    address: 'TPMg1b8FY4gcSKmJjt5wfZj33xU6kJE76n',
  };
  await openFor(tron, 'tron_signMessage', {message: [72, 105]});
  expect(document.body.textContent).toMatch(/72/);
  expect(screen.getByRole('button', {name: 'Confirm'}).disabled).toBe(true);
});

it('names the characters of a message that nobody can see', async () => {
  const tron = {
    key: 'tron:0x2b6653dc',
    chain_name: 'tron',
    chain_symbol: 'TRX',
    symbol: 'TRX',
    type: 'coin',
    decimal: 6,
    address: 'TPMg1b8FY4gcSKmJjt5wfZj33xU6kJE76n',
  };
  await openFor(tron, 'tron_signMessage', {
    message: 'pay 12\u200b34 \u202eyes',
  });
  expect(document.body.textContent).toContain('pay 12[U+200B]34 [U+202E]yes');
});

// A site decides what is in a request, so a field can be anything.
const permitFor = (owner, type, verifyingContract) =>
  JSON.stringify({
    types: {
      EIP712Domain: [
        {name: 'chainId', type: 'uint256'},
        {name: 'verifyingContract', type},
      ],
      Any: [{name: 'x', type: 'uint256'}],
      Permit: [
        {name: 'owner', type: 'address'},
        {name: 'spender', type: 'address'},
        {name: 'value', type: 'uint256'},
        {name: 'nonce', type: 'uint256'},
        {name: 'deadline', type: 'uint256'},
      ],
    },
    primaryType: 'Permit',
    domain: {chainId: 1, verifyingContract},
    message: {
      owner,
      spender: owner,
      value: '1000',
      nonce: 0,
      deadline: 1798761600,
    },
  });

describe('a request the wallet cannot read', () => {
  it('asks for the tick when the token is not an address', async () => {
    await openFor(ethereum, 'eth_signTypedData_v4', [
      ethereum.address,
      permitFor(ethereum.address, 'Any', {x: 1}),
    ]);
    expect(tick()).toBeTruthy();
    expect(confirmButton().disabled).toBe(true);
  });

  it('can only be rejected when it cannot be shown', async () => {
    checkWalletConnectApprovalToken.mockReturnValueOnce(new Promise(() => {}));
    await openFor(
      ethereum,
      'eth_signTypedData_v4',
      [
        ethereum.address,
        permitFor(ethereum.address, 'address', ethereum.address),
      ],
      // Has no form as a text.
      {name: 'Swap', url: {toString: 1, valueOf: 1}, icons: []},
    );
    expect(document.body.textContent).toContain(
      'This request could not be read',
    );
    expect(confirmButton().disabled).toBe(true);
    fireEvent.keyDown(screen.getByRole('presentation'), {key: 'Escape'});
    expect(rejectSessionRequest).toHaveBeenCalled();
  });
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
