/** @jest-environment jsdom */
/**
 * Advanced on the WalletConnect request screen (web): the settings hook,
 * seeded from the network and saved only on Save, and the view that shows
 * the panel with Save in place of the request.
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
import {fetchEvmWalletConnectFeeDefaults} from 'dok-wallet-blockchain-networks/service/walletConnectFee';
import {buildEvmWalletConnectTx} from 'dok-wallet-blockchain-networks/helper/evmTxReview';
import useWalletConnectFeeSettings from './useWalletConnectFeeSettings';
import AdvancedFeesView from './AdvancedFeesView';

jest.mock('dok-wallet-blockchain-networks/service/walletConnectFee', () => ({
  fetchEvmWalletConnectFeeDefaults: jest.fn(),
}));

const GWEI = 1000000000n;
const tx = buildEvmWalletConnectTx(
  {
    from: '0x2222222222222222222222222222222222222222',
    to: '0x1111111111111111111111111111111111111111',
    data: '0x',
    value: '0x1',
  },
  {chainId: 'eip155:1'},
);
const DEFAULTS = {
  gasLimit: '21000',
  gasPrice: (20n * GWEI).toString(),
  maxFeePerGas: (30n * GWEI).toString(),
  maxPriorityFeePerGas: (2n * GWEI).toString(),
  nonce: '4',
};

const mount = async (props = {}) => {
  const hook = renderHook(() =>
    useWalletConnectFeeSettings({
      requestId: 7,
      tx,
      chainName: 'ethereum',
      enabled: true,
      ...props,
    }),
  );
  await act(async () => {});
  return hook;
};

describe('useWalletConnectFeeSettings (web)', () => {
  beforeEach(() => {
    fetchEvmWalletConnectFeeDefaults.mockReset();
    fetchEvmWalletConnectFeeDefaults.mockResolvedValue(DEFAULTS);
  });

  it('seeds the panel from the network', async () => {
    const {result} = await mount();
    expect(fetchEvmWalletConnectFeeDefaults).toHaveBeenCalledWith({
      chain_name: 'ethereum',
      tx,
    });
    expect(result.current.sheetProps).toMatchObject({
      feesOptions: [{title: 'Recommended', gasPrice: '30'}],
      selectedFeesType: 'recommended',
      isEip1559: true,
      noncePlaceholder: '4',
      gasLimitPlaceholder: '21000',
      showGasLimit: true,
      customFeesError: null,
    });
    expect(result.current.isOpen).toBe(false);
    expect(result.current.saved).toBeNull();
  });

  it('starts Custom from Recommended and saves the overrides on Save', async () => {
    const {result} = await mount();
    act(() => result.current.open());
    expect(result.current.isOpen).toBe(true);
    act(() => result.current.sheetProps.onSelectFeesType('custom'));
    expect(result.current.sheetProps.customFees).toBe('30');
    expect(result.current.sheetProps.customPriorityFee).toBe('2');
    act(() => result.current.sheetProps.onChangeCustomFees('40'));
    act(() => result.current.sheetProps.onChangeCustomNonce('9a'));
    expect(result.current.sheetProps.customNonce).toBe('9');
    expect(result.current.saved).toBeNull();
    act(() => result.current.save());
    expect(result.current.isOpen).toBe(false);
    expect(result.current.saved).toMatchObject({
      overrides: {
        maxFeePerGas: '0x' + (40n * GWEI).toString(16),
        maxPriorityFeePerGas: '0x' + (2n * GWEI).toString(16),
        nonce: '0x9',
      },
      maxFeeWei: 21000n * 40n * GWEI,
    });
  });

  it('drops what was typed but not saved when it opens again', async () => {
    const {result} = await mount();
    act(() => result.current.open());
    act(() => result.current.sheetProps.onChangeCustomGasLimit('60000'));
    act(() => result.current.save());
    act(() => result.current.open());
    act(() => result.current.sheetProps.onChangeCustomGasLimit('70000'));
    act(() => result.current.close());
    act(() => result.current.open());
    expect(result.current.sheetProps.customGasLimit).toBe('60000');
    expect(result.current.saved.overrides).toEqual({gasLimit: '0xea60'});
  });

  it('shows the error and keeps nothing invalid', async () => {
    const {result} = await mount();
    act(() => result.current.open());
    act(() => result.current.sheetProps.onChangeCustomGasLimit('100'));
    expect(result.current.sheetProps.customFeesError).toBe(
      'Gas limit must be between 21,000 and 30,000,000',
    );
    act(() => result.current.save());
    expect(result.current.saved).toBeNull();
    expect(result.current.isOpen).toBe(true);
  });

  it('asks nothing for a request that cannot take fee settings', async () => {
    const {result} = await mount({enabled: false});
    expect(fetchEvmWalletConnectFeeDefaults).not.toHaveBeenCalled();
    expect(result.current.saved).toBeNull();
  });
});

describe('AdvancedFeesView', () => {
  const sheetProps = {
    feesOptions: [{title: 'Recommended', gasPrice: '3'}],
    selectedFeesType: 'recommended',
    customFees: '',
    customNonce: '',
    customGasLimit: '',
    gasCurrency: 'Gwei',
    onSelectFeesType: jest.fn(),
    onChangeCustomFees: jest.fn(),
    onChangeCustomNonce: jest.fn(),
    onChangeCustomGasLimit: jest.fn(),
    chainName: 'ethereum',
    showGasLimit: true,
    customFeesError: null,
  };

  it('shows the panel with Save and Back', () => {
    const onSave = jest.fn();
    const onBack = jest.fn();
    render(
      <AdvancedFeesView
        sheetProps={sheetProps}
        onSave={onSave}
        onBack={onBack}
      />,
    );
    expect(screen.getByText('Advanced')).toBeTruthy();
    expect(screen.getByText('Gas Limit')).toBeTruthy();
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText('Back'));
    expect(onBack).toHaveBeenCalled();
  });

  it('keeps Save disabled while the settings are not valid', () => {
    const onSave = jest.fn();
    render(
      <AdvancedFeesView
        sheetProps={{...sheetProps, customFeesError: 'Nonce is not valid'}}
        onSave={onSave}
        onBack={jest.fn()}
      />,
    );
    expect(screen.getByText('Save').closest('button').disabled).toBe(true);
  });
});
