/**
 * @jest-environment jsdom
 *
 * "No offers" is said only after offers were asked for.
 *
 *   npx jest src/components/Exchange/components/ProviderList
 */
import React from 'react';
import {render, screen} from '@testing-library/react';
import ProviderList from '.';

it.each([
  [false, /^Choose two coins and an amount/],
  [true, /^There are no offers for this pair/],
])('asked: %s', (isAsked, text) => {
  render(<ProviderList rows={[]} isAsked={isAsked} />);
  expect(screen.getByText(text)).toBeTruthy();
});
