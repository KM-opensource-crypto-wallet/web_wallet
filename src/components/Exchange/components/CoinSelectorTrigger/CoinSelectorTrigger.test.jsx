/**
 * @jest-environment jsdom
 *
 * Two coins with the same symbol: a screen reader hears which one is picked.
 *
 *   npx jest src/components/Exchange/components/CoinSelectorTrigger
 */
import React from 'react';
import {render, screen} from '@testing-library/react';
import CoinSelectorTrigger from '.';

it.each([
  [
    {symbol: 'usdt', contract_label: '0xdAC1...1ec7'},
    'Change coin, USDT, 0xdAC1...1ec7',
  ],
  [{symbol: 'eth'}, 'Change coin, ETH'],
  [undefined, 'Select coin'],
])('reads %j as "%s"', (options, name) => {
  render(<CoinSelectorTrigger option={{options}} onPress={jest.fn()} />);
  expect(screen.getByRole('button', {name})).toBeTruthy();
});
