/**
 * Logging out (and changing the password, which asks to log in again) locks
 * this tab, then every other open tab.
 *
 *   npx jest src/security/logOut.test.js
 */
const mockSteps = [];
jest.mock('security/unlockFlow', () => ({
  lockSession: () => async () => {
    await Promise.resolve();
    mockSteps.push('lockSession');
  },
}));
jest.mock('security/tabSync', () => ({
  TAB_MESSAGES: {LOCKED: 'locked'},
  tellOtherTabs: type => mockSteps.push(`tell:${type}`),
}));

import {logOutAllTabs} from 'security/logOut';

describe('logOutAllTabs', () => {
  beforeEach(() => {
    mockSteps.length = 0;
  });

  it('locks this tab first, then tells the other tabs to lock', async () => {
    const dispatch = action => action(dispatch);
    await logOutAllTabs()(dispatch);
    expect(mockSteps).toEqual(['lockSession', 'tell:locked']);
  });
});
