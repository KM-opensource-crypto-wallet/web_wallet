/**
 * @jest-environment jsdom
 *
 * The number of votes can be typed, not only changed with + and -.
 *
 *   npx jest src/components/ValidatorItem
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import ValidatorItem from '.';

jest.mock('assets/images/icons', () => ({}));
jest.mock('dok-wallet-blockchain-networks/helper', () => ({
  validateNumber: Number,
}));

it('hands over the typed votes', () => {
  const onChangeText = jest.fn();
  const row = votes => (
    <ValidatorItem
      item={{validatorAddress: 'T1', name: 'Node'}}
      selectedVotes={{T1: votes}}
      onChangeText={onChangeText}
    />
  );
  const {rerender} = render(row(5));
  const input = screen.getByRole('textbox', {name: 'Votes for Node'});
  expect(input.value).toBe('5');
  fireEvent.change(input, {target: {value: '12'}});
  expect(onChangeText).toHaveBeenCalledWith('T1', '12');
  rerender(row(12));
  expect(input.value).toBe('12');
});

it('does not keep the validator it showed before', () => {
  const onPressAdd = jest.fn();
  const row = (validatorAddress, name) => (
    <ValidatorItem
      item={{validatorAddress, name}}
      selectedVotes={{}}
      onPressAdd={onPressAdd}
    />
  );
  const {rerender} = render(row('T1', 'First'));
  rerender(row('T2', 'Second'));
  expect(screen.queryByText('First')).toBeNull();
  fireEvent.click(screen.getAllByRole('button')[1]);
  expect(onPressAdd).toHaveBeenCalledWith('T2');
});
