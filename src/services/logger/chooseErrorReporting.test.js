/** @jest-environment jsdom */
import {setErrorReporting} from 'dok-wallet-blockchain-networks/redux/settings/settingsSlice';
import {tellOtherTabs} from 'security/tabSync';
import {chooseErrorReporting} from './chooseErrorReporting';

jest.mock('security/tabSync', () => ({
  ...jest.requireActual('security/tabSync'),
  tellOtherTabs: jest.fn(),
}));

it.each([
  [true, 'reports_on'],
  [false, 'reports_off'],
])('answer %s is saved and told to the other tabs', (enabled, message) => {
  const dispatch = jest.fn();
  chooseErrorReporting(enabled)(dispatch);
  expect(dispatch).toHaveBeenCalledWith(setErrorReporting(enabled));
  expect(tellOtherTabs).toHaveBeenLastCalledWith(message);
});
