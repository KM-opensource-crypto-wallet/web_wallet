import {MainNavigation} from './navigation';
import {store} from 'src/redux/store';
import {
  selectAllWallets,
  selectCurrentCoin,
  selectCurrentWalletClientId,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';

jest.mock('src/redux/store', () => ({
  store: {getState: jest.fn(() => ({})), dispatch: jest.fn()},
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectCurrentCoin: jest.fn(),
    selectCurrentWalletClientId: jest.fn(),
    selectAllWallets: jest.fn(),
  }),
);

const BTC = {
  _id: 'btc',
  chain_name: 'bitcoin',
  symbol: 'BTC',
  isInWallet: true,
};
const ETH = {
  _id: 'eth',
  chain_name: 'ethereum',
  symbol: 'ETH',
  isInWallet: true,
};
const HASH = '0x' + 'ab'.repeat(32);

describe('MainNavigation.navigate: TransactionDetails', () => {
  const navigator = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    MainNavigation.setNavigator(navigator);
    selectCurrentWalletClientId.mockReturnValue('w1');
    selectCurrentCoin.mockReturnValue(BTC);
    selectAllWallets.mockReturnValue([
      {clientId: 'w1', coins: [BTC, ETH]},
      {clientId: 'w2', coins: [ETH]},
    ]);
  });

  it('opens the coin the transaction was sent from, not the selected coin', () => {
    // A batch is confirmed outside /send/[coinSlug], so BTC can still be
    // selected while the batch went out from the ETH coin.
    const transaction = {
      link: HASH,
      isBatchTransaction: true,
      currentCoin: {_id: 'eth', chain_name: 'ethereum', symbol: 'ETH'},
    };

    MainNavigation.navigate({
      name: 'TransactionDetails',
      params: {transaction},
    });

    expect(navigator).toHaveBeenCalledWith(
      `/wallet/w1/home/send/ethereum-eth/transactions/${HASH}`,
    );
    expect(store.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: {TransactionDetails: {transaction}},
      }),
    );
  });

  it('falls back to the selected coin when the transaction coin is not in the wallet', () => {
    const transaction = {
      link: HASH,
      currentCoin: {_id: 'gone', chain_name: 'base', symbol: 'ETH'},
    };

    MainNavigation.navigate({
      name: 'TransactionDetails',
      params: {transaction},
    });

    expect(navigator).toHaveBeenCalledWith(
      `/wallet/w1/home/send/bitcoin-btc/transactions/${HASH}`,
    );
  });

  it('falls back to the selected coin when the transaction has no coin', () => {
    MainNavigation.navigate({
      name: 'TransactionDetails',
      params: {transaction: {link: HASH}},
    });

    expect(navigator).toHaveBeenCalledWith(
      `/wallet/w1/home/send/bitcoin-btc/transactions/${HASH}`,
    );
  });

  // The coin's id is the same in every wallet, so the link names the wallet
  // that paid.
  it('opens a payment of another wallet in that wallet', () => {
    MainNavigation.navigate({
      name: 'TransactionDetails',
      params: {
        transaction: {link: HASH, currentCoin: ETH},
        walletClientId: 'w2',
      },
    });
    expect(navigator).toHaveBeenLastCalledWith(
      `/wallet/w2/home/send/ethereum-eth/transactions/${HASH}`,
    );
    MainNavigation.navigate({
      name: 'ExchangeTransactionDetails',
      params: {transactionId: 'x1', walletClientId: 'w2'},
    });
    expect(navigator).toHaveBeenLastCalledWith('/wallet/w2/swap/history/x1');
  });

  it('does nothing without a transaction hash', () => {
    MainNavigation.navigate({
      name: 'TransactionDetails',
      params: {transaction: {currentCoin: ETH}},
    });

    expect(navigator).not.toHaveBeenCalled();
    expect(store.dispatch).not.toHaveBeenCalled();
  });
});
