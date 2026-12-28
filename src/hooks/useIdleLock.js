import {useCallback, useEffect, useRef} from 'react';
import {getLastActiveTime, setLastActiveTime} from 'utils/localStorageData';

const CHECK_INTERVAL_MS = 5000;
const ACTIVITY_THROTTLE_MS = 5000;
const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'touchstart', 'wheel'];

const isReloadShortcut = e =>
  e.type === 'keydown' &&
  (e.key === 'F5' ||
    ((e.ctrlKey || e.metaKey) && e.key?.toLowerCase() === 'r'));

/**
 * The idle lock, on every page while the vault is open: the keys are in memory
 * on the start page too. Calls `onIdle` once `lockTime` minutes passed without
 * a click, key, touch or scroll in any tab; 0 = never.
 */
export const useIdleLock = ({isUnlocked, lockTime, onIdle}) => {
  const isDone = useRef(false);
  const lastWrite = useRef(0);

  // Signing in, creating an account and restoring one all count as activity.
  useEffect(() => {
    isDone.current = false;
    if (isUnlocked) {
      lastWrite.current = Date.now();
      setLastActiveTime();
    }
  }, [isUnlocked]);

  // True when the time was over.
  const lockIfIdle = useCallback(() => {
    if (isDone.current) {
      return true;
    }
    const lastActiveTime = getLastActiveTime();
    const idleMinutes = lastActiveTime
      ? (Date.now() - lastActiveTime) / (1000 * 60)
      : Infinity;
    if (!(lockTime > 0) || idleMinutes < lockTime) {
      return false;
    }
    isDone.current = true;
    onIdle();
    return true;
  }, [lockTime, onIdle]);

  useEffect(() => {
    if (!isUnlocked) {
      // A locked tab does not keep the others open.
      return undefined;
    }
    const onActivity = e => {
      // The first click after the computer slept must not renew a time that is
      // already over.
      if (isReloadShortcut(e) || lockIfIdle()) {
        return;
      }
      const now = Date.now();
      if (now - lastWrite.current > ACTIVITY_THROTTLE_MS) {
        lastWrite.current = now;
        setLastActiveTime();
      }
    };
    const intervalId = setInterval(lockIfIdle, CHECK_INTERVAL_MS);
    ACTIVITY_EVENTS.forEach(event =>
      window.addEventListener(event, onActivity, {passive: true}),
    );
    return () => {
      clearInterval(intervalId);
      ACTIVITY_EVENTS.forEach(event =>
        window.removeEventListener(event, onActivity),
      );
    };
  }, [isUnlocked, lockIfIdle]);
};
