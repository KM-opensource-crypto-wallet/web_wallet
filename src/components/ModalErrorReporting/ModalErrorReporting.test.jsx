/**
 * @jest-environment jsdom
 *
 * One answer switches the error reports and, where the site uses it, Google
 * Analytics on. Whether it does is known only after an answer of the server,
 * so the question always names both.
 *
 *   npx jest ModalErrorReporting
 */
import React from 'react';
import {render, screen} from '@testing-library/react';
import ModalErrorReporting from '.';

jest.mock('components/ModalHideWalletConfirm', () => ({modalStyle: {}}));

it('names the reports and Google Analytics', () => {
  render(<ModalErrorReporting visible onChoose={jest.fn()} />);
  const {textContent} = screen.getByRole('dialog');
  expect(textContent).toMatch(/Send error reports and usage statistics\?/);
  expect(textContent).toMatch(/Sentry/);
  expect(textContent).toMatch(/Google Analytics/);
});
