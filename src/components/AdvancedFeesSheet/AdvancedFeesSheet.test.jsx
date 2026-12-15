/** @jest-environment jsdom */
/**
 * The Advanced panel: unchanged for Transfer; the WalletConnect request
 * screen adds a gas limit input and the network's next nonce as the nonce
 * placeholder.
 *
 *   npx jest src/components/AdvancedFeesSheet
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import AdvancedFeesSheet from './index';

const base = {
  feesOptions: [{title: 'Recommended', gasPrice: '3'}],
  selectedFeesType: 'recommended',
  customFees: '',
  customNonce: '',
  gasCurrency: 'Gwei',
  onSelectFeesType: jest.fn(),
  onChangeCustomFees: jest.fn(),
  onChangeCustomNonce: jest.fn(),
  chainName: 'ethereum',
};

describe('AdvancedFeesSheet', () => {
  it('is unchanged without the WalletConnect props', () => {
    render(<AdvancedFeesSheet {...base} />);
    expect(screen.queryByText('Gas Limit')).toBeNull();
    expect(screen.getByPlaceholderText('Enter custom nonce')).toBeTruthy();
  });

  it('adds the gas limit and the nonce placeholder', () => {
    const onChangeCustomGasLimit = jest.fn();
    render(
      <AdvancedFeesSheet
        {...base}
        showGasLimit
        customGasLimit=''
        onChangeCustomGasLimit={onChangeCustomGasLimit}
        gasLimitPlaceholder='21000'
        noncePlaceholder='4'
      />,
    );
    expect(screen.getByText('Gas Limit')).toBeTruthy();
    expect(screen.getByPlaceholderText('4')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('21000'), {
      target: {value: '60000'},
    });
    expect(onChangeCustomGasLimit).toHaveBeenCalledWith('60000');
  });

  it('shows the error under the gas limit when it has one', () => {
    render(
      <AdvancedFeesSheet
        {...base}
        showGasLimit
        customGasLimit='100'
        onChangeCustomGasLimit={jest.fn()}
        customFeesError='Gas limit must be between 21,000 and 30,000,000'
      />,
    );
    expect(
      screen.getByText('Gas limit must be between 21,000 and 30,000,000'),
    ).toBeTruthy();
  });
});
