/**
 * @jest-environment jsdom
 *
 * The page is loaded before the brand is known, also after a reload. Its links
 * must not lead to the terms of another brand.
 *
 *   npx jest src/app/about/page.test.jsx
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import {setWhiteLabelInfo} from 'whitelabel/whiteLabelInfo';
import About from './page';

jest.mock('next/navigation', () => ({useRouter: () => ({push: jest.fn()})}));
jest.mock('assets/images/icons', () => ({default: {}}));

it.each([
  ['Terms & Conditions', 'https://brand.example/terms'],
  ['Privacy Policy', 'https://brand.example/privacy'],
])('does not open the %s of another brand', (name, url) => {
  setWhiteLabelInfo({
    termsUrl: 'https://brand.example/terms',
    privacyPolicyUrl: 'https://brand.example/privacy',
  });
  const open = jest.spyOn(window, 'open').mockReturnValue(null);
  render(<About />);
  fireEvent.click(screen.getByText(name));
  expect(open.mock.lastCall[0]).toBe(url);
});
