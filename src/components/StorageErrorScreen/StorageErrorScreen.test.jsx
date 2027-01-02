/**
 * @jest-environment jsdom
 *
 *   npx jest src/components/StorageErrorScreen
 */
import React from 'react';
import {cleanup, render, screen} from '@testing-library/react';
import {MIGRATION_ERROR_CODES} from 'redux/storage/migrateLegacyRoot';
import StorageErrorScreen from './index';

jest.mock('services/logger', () => ({
  addBreadcrumb: jest.fn(),
  captureError: jest.fn(),
  logger: {info: jest.fn(), warn: jest.fn()},
}));

afterEach(cleanup);

it('says that another tab is still at work', () => {
  render(
    <StorageErrorScreen
      error={{code: MIGRATION_ERROR_CODES.OTHER_TAB}}
      onRetry={() => {}}
    />,
  );
  expect(screen.getByText(/another tab\. Close all other tabs/)).toBeTruthy();
});
