/**
 * Whether a tab is deleting all data now, for every tab of the wallet.
 *
 *   npx jest src/security/wipeLock.test.js
 */
import {isWipeRunning, withWipeLock} from 'security/wipeLock';

// The browser's lock list, shared by all tabs; only shared locks are asked for.
const makeLocks = () => {
  const held = [];
  return {
    request: jest.fn(async (name, options, run) => {
      expect(options).toEqual({mode: 'shared'});
      const lock = {name};
      held.push(lock);
      try {
        return await run(lock);
      } finally {
        held.splice(held.indexOf(lock), 1);
      }
    }),
    query: async () => ({held: [...held], pending: []}),
  };
};
const setLocks = locks =>
  Object.defineProperty(globalThis, 'navigator', {
    value: {locks},
    configurable: true,
  });
const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
afterEach(() => {
  delete globalThis.navigator;
  if (original) {
    Object.defineProperty(globalThis, 'navigator', original);
  }
});

it('says a wipe is running until it has ended', async () => {
  setLocks(makeLocks());
  expect(await isWipeRunning()).toBe(false);
  let finish;
  const wiping = withWipeLock(
    () =>
      new Promise(resolve => {
        finish = resolve;
      }),
  );
  expect(await isWipeRunning()).toBe(true);
  finish();
  await wiping;
  expect(await isWipeRunning()).toBe(false);
});

it('says so no longer after a wipe that failed, and passes the error on', async () => {
  setLocks(makeLocks());
  const wipe = jest.fn(async () => {
    throw new Error('blocked');
  });
  await expect(withWipeLock(wipe)).rejects.toThrow('blocked');
  expect(wipe).toHaveBeenCalledTimes(1);
  expect(await isWipeRunning()).toBe(false);
});

// Deleting must never depend on the lock.
it.each([
  ['has no locks', undefined],
  [
    'refuses the lock',
    {
      request: async () => {
        throw new Error('SecurityError');
      },
      query: async () => {
        throw new Error('SecurityError');
      },
    },
  ],
])('still deletes in a browser that %s', async (_, locks) => {
  setLocks(locks);
  const wipe = jest.fn(async () => {});
  await withWipeLock(wipe);
  expect(wipe).toHaveBeenCalledTimes(1);
  expect(await isWipeRunning()).toBe(false);
});
