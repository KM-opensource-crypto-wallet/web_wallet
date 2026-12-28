/**
 * @jest-environment jsdom
 *
 * The form without its list of countries could not be sent and did not say
 * why. The chosen country is sent as text: the server refuses an object.
 *
 *   npx jest src/app/contact-us/otc/page.test.jsx
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import OTCScreen from './page';

const mockDispatch = jest.fn();
const mockPush = jest.fn();
jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: selector => selector(),
}));
jest.mock('next/navigation', () => ({useRouter: () => ({push: mockPush})}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/extraData/extraDataSlice',
  () => ({setOTCData: values => values}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({selectCurrentWalletClientId: () => 'w'}),
);
jest.mock('components/GoBackButton', () => () => null);

const LIST = {countries: [{value: 'IN', label: '🇮🇳 India'}]};
const answer = body => ({json: async () => body});
const settle = action =>
  act(async () => {
    action?.();
    await new Promise(resolve => setTimeout(resolve, 20));
  });
const TRY_AGAIN = 'Try again';

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

it.each([
  ['nobody answers', () => Promise.reject(new Error('offline'))],
  ['the answer has no list', async () => answer({error: 'busy'})],
])('offers to load the countries again when %s', async (_, load) => {
  global.fetch = jest.fn(load);
  render(<OTCScreen />);
  await settle();
  global.fetch.mockResolvedValue(answer(LIST));
  await settle(() => fireEvent.click(screen.getByText(TRY_AGAIN)));
  expect(screen.queryByText(TRY_AGAIN)).toBeNull();
});

it('sends the country as text', async () => {
  global.fetch = jest.fn(async () => answer(LIST));
  render(<OTCScreen />);
  await settle();
  const fill = (placeholder, value) =>
    fireEvent.change(screen.getByPlaceholderText(placeholder), {
      target: {value},
    });
  fill('Enter full name', 'Test Person');
  fill('Enter email address', 'test@example.com');
  fill('Enter Address 1', 'Street 1');
  fill('Enter City/State', 'Town');
  fill('Enter post code', 'SW1A 1AA');
  await settle(() => fireEvent.click(screen.getByText('Next')));
  expect(screen.getByText('Country is required')).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();

  fireEvent.mouseDown(screen.getByRole('combobox'));
  await settle(() => fireEvent.click(screen.getByText('🇮🇳 India')));
  await settle(() => fireEvent.click(screen.getByText('Next')));
  expect(mockDispatch.mock.lastCall[0].country).toBe('🇮🇳 India');
  expect(mockPush).toHaveBeenCalledTimes(1);
});
