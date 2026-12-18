/** @jest-environment jsdom */
/**
 * A form re-renders its dropdown on every keystroke. While typing, Formik
 * hands React one synchronous render per validation result, so the dropdown
 * must not leave an update of its own pending after each one: React counts
 * those as nested updates and stops at 50 ("Maximum update depth exceeded",
 * seen in Add Custom Token while typing an address).
 *
 *   npx jest src/components/Dropdown
 */
import React, {createRef, useImperativeHandle, useState} from 'react';
import {flushSync} from 'react-dom';
import {act, fireEvent, render, screen} from '@testing-library/react';
import Dropdown from './index';

const listData = [
  {id: 'ethereum', option: 'Ethereum'},
  {id: 'tron', option: 'Tron'},
];

const Form = ({ref}) => {
  const [, setKeystrokes] = useState(0);
  useImperativeHandle(ref, () => ({
    rerender: () => setKeystrokes(n => n + 1),
  }));
  return (
    <Dropdown
      listData={listData}
      defaultValue='ethereum'
      placeholder='Select Network'
      onValueChange={() => {}}
    />
  );
};

describe('Dropdown', () => {
  it('survives a long run of synchronous re-renders of its form', () => {
    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    try {
      const form = createRef();
      render(<Form ref={form} />);
      expect(() =>
        act(() => {
          for (let i = 0; i < 60; i++) {
            flushSync(() => form.current.rerender());
          }
        }),
      ).not.toThrow();
      const logged = consoleError.mock.calls.flat().map(String).join('\n');
      expect(logged).not.toMatch(/Maximum update depth/);
      expect(screen.getByText('Ethereum')).toBeTruthy();
    } finally {
      consoleError.mockRestore();
    }
  });

  it('lists options that share a name once each, keyed by id', () => {
    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    try {
      const coins = ['ethereum_USDT', 'arbitrum_USDT'].map(id => ({
        id,
        name: 'Tether USD',
        option: <span>{id}</span>,
      }));
      render(
        <Dropdown
          listData={coins}
          placeholder='Select Crypto'
          onValueChange={() => {}}
          searchable
        />,
      );
      fireEvent.keyDown(screen.getByRole('combobox'), {key: 'ArrowDown'});

      expect(screen.getAllByRole('option')).toHaveLength(2);
      expect(screen.getByText('arbitrum_USDT')).toBeTruthy();
      const logged = consoleError.mock.calls.flat().map(String).join('\n');
      expect(logged).not.toMatch(/same key/);
    } finally {
      consoleError.mockRestore();
    }
  });
});
