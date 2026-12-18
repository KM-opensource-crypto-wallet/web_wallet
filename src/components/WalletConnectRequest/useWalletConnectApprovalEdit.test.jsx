/** @jest-environment jsdom */
/**
 * The approval amount on the WalletConnect request screen (web): offered only
 * for an editable approval of a fungible token, kept only on Save, the
 * request as it will be signed, and the view that edits it in place of the
 * request.
 *
 *   npx jest src/components/WalletConnectRequest
 */
import React from 'react';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';
import {ethers} from 'ethers';
import {checkWalletConnectApprovalToken} from 'dok-wallet-blockchain-networks/service/walletConnectApprovalToken';
import {rebuildTronTransaction} from 'dok-wallet-blockchain-networks/helper/tronTxRebuild';
import useWalletConnectApprovalEdit from './useWalletConnectApprovalEdit';
import ApprovalAmountView from './ApprovalAmountView';

jest.mock(
  'dok-wallet-blockchain-networks/service/walletConnectApprovalToken',
  () => ({checkWalletConnectApprovalToken: jest.fn()}),
);
jest.mock('dok-wallet-blockchain-networks/helper/tronTxRebuild', () => ({
  rebuildTronTransaction: jest.fn(),
}));

const FROM = '0x2222222222222222222222222222222222222222';
const TOKEN = '0xdAC17F958D2ee523a2206206994597C13D831ec7';
const SPENDER = '0x000000000022D473030F116dDEE9F6B43aC78BA3';
const erc20 = new ethers.Interface([
  'function approve(address spender, uint256 amount)',
]);
const approveParams = amount => ({
  from: FROM,
  to: TOKEN,
  data: erc20.encodeFunctionData('approve', [SPENDER, amount]),
  value: '0x0',
});
const evmRequest = amount => ({
  method: 'eth_sendTransaction',
  tx: approveParams(amount),
});
const USDT = {
  fungible: true,
  known: true,
  decimals: 6,
  symbol: 'USDT',
  balance: '12.5',
};
const coins = [{type: 'token', chain_name: 'ethereum', contractAddress: TOKEN}];

let hook;
// The hook's latest return value.
const now = () => hook.result.current;
const mount = async (request, chainName = 'ethereum') => {
  hook = renderHook(() =>
    useWalletConnectApprovalEdit({requestId: 7, request, chainName, coins}),
  );
  await act(async () => {});
};
const typeCustom = text => {
  act(() => now().open());
  act(() => now().viewProps.onChoose('custom'));
  act(() => now().viewProps.onChangeCustomText(text));
};

describe('useWalletConnectApprovalEdit (web)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    checkWalletConnectApprovalToken.mockResolvedValue(USDT);
  });

  it('offers an edit for an approve of a fungible token', async () => {
    await mount(evmRequest(ethers.MaxUint256));
    expect(checkWalletConnectApprovalToken).toHaveBeenCalledWith({
      editable: expect.objectContaining({kind: 'evmApprove', token: TOKEN}),
      chainName: 'ethereum',
      coins,
    });
    expect(now().offered).toBe(true);
    expect(now().viewInput).toEqual({
      offered: true,
      edited: false,
      token: {contract: TOKEN, symbol: 'USDT', decimals: 6},
    });
    expect(now().viewProps).toMatchObject({
      siteAmount: 'Unlimited',
      symbol: 'USDT',
      balance: '12.5',
      choice: 'site',
      isSignature: false,
    });
    expect(now().edited).toBeNull();
    expect(now().approvalAmount).toBeUndefined();
  });

  it('shows a bounded site amount in token units', async () => {
    await mount(evmRequest(2500000n));
    expect(now().viewProps.siteAmount).toBe('2.5 USDT');
  });

  it('offers nothing for a request that is not an approval', async () => {
    await mount({
      method: 'eth_sendTransaction',
      tx: {...approveParams(5n), data: '0x'},
    });
    expect(now().offered).toBe(false);
    expect(now().viewInput).toBeNull();
    expect(checkWalletConnectApprovalToken).not.toHaveBeenCalled();
  });

  it('offers nothing when the token is not a fungible token', async () => {
    checkWalletConnectApprovalToken.mockResolvedValue({fungible: false});
    await mount(evmRequest(ethers.MaxUint256));
    expect(now().offered).toBe(false);
    expect(now().viewInput).toBeNull();
  });

  it('checks a custom amount as it is typed', async () => {
    await mount(evmRequest(ethers.MaxUint256));
    typeCustom('');
    expect(now().viewProps.error).toBe('Enter an amount.');
    act(() => now().viewProps.onChangeCustomText('1.1234567'));
    expect(now().viewProps.error).toBe(
      'This token has at most 6 decimal places.',
    );
    act(() => now().viewProps.onChangeCustomText('5'));
    expect(now().viewProps.error).toBeNull();
  });

  it('keeps only digits and one decimal mark in the input', async () => {
    await mount(evmRequest(ethers.MaxUint256));
    typeCustom('1,5');
    expect(now().viewProps.customText).toBe('1.5');
    act(() => now().viewProps.onChangeCustomText('a 2b'));
    expect(now().viewProps.customText).toBe('2');
  });

  it('changes the request only on Save', async () => {
    await mount(evmRequest(ethers.MaxUint256));
    typeCustom('5');
    expect(now().approvalAmount).toBeUndefined();
    act(() => now().save());
    expect(now().approvalAmount).toBe('5000000');
    expect(now().edited).toEqual(approveParams(5000000n));
    expect(now().viewInput.edited).toBe(true);
  });

  it('reopens on the saved amount, and the site amount undoes it', async () => {
    await mount(evmRequest(ethers.MaxUint256));
    typeCustom('5');
    act(() => now().save());
    act(() => now().open());
    expect(now().viewProps).toMatchObject({
      choice: 'custom',
      customText: '5',
    });
    act(() => now().viewProps.onChoose('site'));
    act(() => now().save());
    expect(now().approvalAmount).toBeUndefined();
    expect(now().edited).toBeNull();
  });

  it("does not count the site's own amount typed as custom as an edit", async () => {
    await mount(evmRequest(5000000n));
    typeCustom('5');
    act(() => now().save());
    expect(now().approvalAmount).toBeUndefined();
    expect(now().edited).toBeNull();
  });

  it('edits a Permit signature, with the note for signatures', async () => {
    const permit = {
      types: {
        EIP712Domain: [{name: 'verifyingContract', type: 'address'}],
        Permit: [
          {name: 'owner', type: 'address'},
          {name: 'spender', type: 'address'},
          {name: 'value', type: 'uint256'},
        ],
      },
      primaryType: 'Permit',
      domain: {verifyingContract: TOKEN},
      message: {owner: FROM, spender: SPENDER, value: '1000000000'},
    };
    await mount({
      method: 'eth_signTypedData_v4',
      signTypeData: JSON.stringify(permit),
    });
    expect(now().viewProps).toMatchObject({
      siteAmount: '1000 USDT',
      isSignature: true,
    });
    typeCustom('5');
    act(() => now().save());
    expect(JSON.parse(now().edited).message.value).toBe('5000000');
  });

  // TronWeb's encoder cannot run under jsdom (Node's Buffer is not jsdom's
  // Uint8Array); helper/tronTxRebuild.test.js runs it for real under node in
  // both repos. Here: the hook offers a Tron edit only when the rebuild works,
  // and signs what the rebuild returns.
  describe('Tron', () => {
    const word = amount => amount.toString(16).padStart(64, '0');
    const tronTx = amount => ({
      visible: true,
      txID: 'aa',
      raw_data_hex: 'bb',
      raw_data: {
        contract: [
          {
            type: 'TriggerSmartContract',
            parameter: {
              value: {
                owner_address: 'TJCo98saj6WND61g1uuKwJ9GMWMT9WkJFo',
                contract_address: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
                data: `095ea7b3${'0'.repeat(24)}${'ad'.repeat(20)}${word(
                  amount,
                )}`,
              },
            },
          },
        ],
      },
    });

    it('signs the rebuilt transaction', async () => {
      rebuildTronTransaction.mockImplementation((tx, rawData) => ({
        ...tx,
        raw_data: rawData,
        rebuilt: true,
      }));
      const tx = tronTx(2n ** 256n - 1n);
      await mount({method: 'tron_signTransaction', tronTx: tx}, 'tron');
      expect(rebuildTronTransaction).toHaveBeenCalledWith(tx, tx.raw_data);
      expect(now().offered).toBe(true);
      typeCustom('5');
      act(() => now().save());
      expect(now().edited).toMatchObject({
        raw_data: tronTx(5000000n).raw_data,
        rebuilt: true,
      });
      expect(now().approvalAmount).toBe('5000000');
    });

    it('offers nothing for a transaction that does not rebuild to its hex', async () => {
      rebuildTronTransaction.mockImplementation(() => {
        throw Object.assign(new Error('mismatch'), {field: 'tron_mismatch'});
      });
      await mount(
        {method: 'tron_signTransaction', tronTx: tronTx(2n ** 256n - 1n)},
        'tron',
      );
      expect(now().offered).toBe(false);
      expect(checkWalletConnectApprovalToken).not.toHaveBeenCalled();
    });
  });
});

describe('useWalletConnectApprovalEdit (web) open and close', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    checkWalletConnectApprovalToken.mockResolvedValue(USDT);
  });

  it('opens and closes the view; Back keeps nothing that was typed', async () => {
    await mount(evmRequest(ethers.MaxUint256));
    expect(now().isOpen).toBe(false);
    typeCustom('5');
    expect(now().isOpen).toBe(true);
    act(() => now().close());
    expect(now().isOpen).toBe(false);
    expect(now().approvalAmount).toBeUndefined();
  });

  it('closes the view on Save', async () => {
    await mount(evmRequest(ethers.MaxUint256));
    typeCustom('5');
    act(() => now().save());
    expect(now().isOpen).toBe(false);
    expect(now().approvalAmount).toBe('5000000');
  });

  it('keeps the view open and saves nothing while the amount is not valid', async () => {
    await mount(evmRequest(ethers.MaxUint256));
    typeCustom('0');
    expect(now().viewProps.error).toBe('Enter an amount above 0.');
    act(() => now().save());
    expect(now().isOpen).toBe(true);
    expect(now().approvalAmount).toBeUndefined();
  });

  it('never opens when no edit is offered', async () => {
    checkWalletConnectApprovalToken.mockResolvedValue({fungible: false});
    await mount(evmRequest(ethers.MaxUint256));
    act(() => now().open());
    expect(now().isOpen).toBe(false);
    expect(now().viewProps).toBeNull();
  });
});

describe('ApprovalAmountView', () => {
  const props = extra => ({
    siteAmount: 'Unlimited',
    symbol: 'USDT',
    balance: '12.5',
    choice: 'site',
    customText: '',
    error: null,
    isSignature: false,
    onChoose: jest.fn(),
    onChangeCustomText: jest.fn(),
    onSave: jest.fn(),
    onBack: jest.fn(),
    ...extra,
  });

  it("shows the site's amount and asks for no input while it is chosen", () => {
    const p = props();
    render(<ApprovalAmountView {...p} />);
    expect(screen.getByText('Approval amount')).toBeTruthy();
    expect(screen.getByText('Unlimited')).toBeTruthy();
    expect(screen.getByLabelText('Requested by site').checked).toBe(true);
    expect(screen.queryByPlaceholderText('Enter amount')).toBeNull();
    fireEvent.click(screen.getByLabelText('Custom amount'));
    expect(p.onChoose).toHaveBeenCalledWith('custom');
  });

  it('takes a custom amount, with the balance and the error', () => {
    const p = props({
      choice: 'custom',
      customText: '1.1234567',
      error: 'This token has at most 6 decimal places.',
    });
    render(<ApprovalAmountView {...p} />);
    expect(screen.getByText('Your balance: 12.5 USDT')).toBeTruthy();
    expect(
      screen.getByText('This token has at most 6 decimal places.'),
    ).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('Enter amount'), {
      target: {value: '5'},
    });
    expect(p.onChangeCustomText).toHaveBeenCalledWith('5');
    expect(screen.getByText('Save').disabled).toBe(true);
  });

  it('saves, and goes back without saving', () => {
    const p = props({choice: 'custom', customText: '5'});
    render(<ApprovalAmountView {...p} />);
    fireEvent.click(screen.getByText('Save'));
    expect(p.onSave).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText('Back'));
    expect(p.onBack).toHaveBeenCalledTimes(1);
  });

  it('warns that a site may refuse a changed signature', () => {
    render(<ApprovalAmountView {...props({isSignature: true})} />);
    expect(
      screen.getByText(
        "The site may not accept a changed amount. If it fails, try again with the site's amount.",
      ),
    ).toBeTruthy();
  });
});
