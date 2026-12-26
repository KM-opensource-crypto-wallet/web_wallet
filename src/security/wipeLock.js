// "Delete all data" takes a few seconds and deletes the databases last. A new
// account made in another tab meanwhile would be deleted with them. The tab
// that deletes holds a browser lock, which ends with the tab, also when it is
// closed half way.
const LOCK_NAME = 'dokwallet.wipe';

const getLocks = () =>
  typeof navigator === 'undefined' ? undefined : navigator.locks;

/**
 * Runs `wipe` while every tab can see it is running. It always runs, also
 * when the browser has no locks or refuses one. Shared, so that a tab that
 * hangs cannot hold up the deletion in another.
 */
export const withWipeLock = async wipe => {
  let hasStarted = false;
  const run = () => {
    hasStarted = true;
    return wipe();
  };
  try {
    const locks = getLocks();
    return await (locks
      ? locks.request(LOCK_NAME, {mode: 'shared'}, run)
      : run());
  } catch (e) {
    if (hasStarted) {
      throw e;
    }
    return run();
  }
};

/** Whether a tab is deleting all data now. False when it cannot be known. */
export const isWipeRunning = async () => {
  try {
    const {held} = await getLocks().query();
    return held.some(({name}) => name === LOCK_NAME);
  } catch (e) {
    return false;
  }
};
