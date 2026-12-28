/**
 * @jest-environment jsdom
 *
 * The idle lock runs on every page while the vault is open.
 *
 *   npx jest src/hooks/useIdleLock.test.js
 */
import {act, fireEvent, renderHook} from '@testing-library/react';
import {useIdleLock} from './useIdleLock';

const MINUTE = 60 * 1000;
const START = 1_800_000_000_000;
const lastActive = () => Number(localStorage.getItem('last_active_time'));
const use = props => {
  const onIdle = jest.fn();
  const hook = renderHook(useIdleLock, {
    initialProps: {isUnlocked: true, lockTime: 5, onIdle, ...props},
  });
  return {
    onIdle,
    unmount: hook.unmount,
    set: next =>
      hook.rerender({isUnlocked: true, lockTime: 5, onIdle, ...props, ...next}),
  };
};
const wait = ms => act(() => jest.advanceTimersByTime(ms));

beforeEach(() => {
  jest.useFakeTimers({now: START});
  localStorage.clear();
});
afterEach(() => jest.useRealTimers());

describe('useIdleLock', () => {
  it('locks once after the chosen time without activity', () => {
    const {onIdle} = use();
    wait(5 * MINUTE - 6000);
    expect(onIdle).not.toHaveBeenCalled();
    wait(12000);
    expect(onIdle).toHaveBeenCalledTimes(1);
    wait(MINUTE);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('activity, also in another tab, starts the time again', () => {
    const {onIdle} = use();
    wait(4 * MINUTE);
    fireEvent.mouseDown(window);
    expect(lastActive()).toBe(Date.now());
    wait(4 * MINUTE);
    localStorage.setItem('last_active_time', String(Date.now()));
    wait(4 * MINUTE);
    expect(onIdle).not.toHaveBeenCalled();
  });

  it('the first click after the computer slept locks, it does not renew', () => {
    const {onIdle} = use();
    // Timers do not run while it sleeps.
    jest.setSystemTime(START + 60 * MINUTE);
    fireEvent.mouseDown(window);
    expect(onIdle).toHaveBeenCalledTimes(1);
    expect(lastActive()).toBe(START);
  });

  it('a reload by key does not count as activity', () => {
    use();
    wait(MINUTE);
    fireEvent.keyDown(window, {key: 'F5'});
    fireEvent.keyDown(window, {key: 'r', metaKey: true});
    expect(lastActive()).toBe(START);
    fireEvent.keyDown(window, {key: 'a'});
    expect(lastActive()).toBe(START + MINUTE);
  });

  it('never locks with the time set to 0, and does nothing while locked', () => {
    const never = use({lockTime: 0});
    wait(600 * MINUTE);
    expect(never.onIdle).not.toHaveBeenCalled();
    never.unmount();
    localStorage.clear();
    const locked = use({isUnlocked: false});
    fireEvent.mouseDown(window);
    wait(60 * MINUTE);
    expect(locked.onIdle).not.toHaveBeenCalled();
    // A locked tab does not keep the others open.
    expect(localStorage.getItem('last_active_time')).toBeNull();
  });

  it('signing in counts as activity and arms it again', () => {
    const {onIdle, set} = use();
    wait(6 * MINUTE);
    expect(onIdle).toHaveBeenCalledTimes(1);
    set({isUnlocked: false});
    wait(60 * MINUTE);
    set({isUnlocked: true});
    expect(lastActive()).toBe(Date.now());
    wait(4 * MINUTE);
    expect(onIdle).toHaveBeenCalledTimes(1);
    wait(2 * MINUTE);
    expect(onIdle).toHaveBeenCalledTimes(2);
  });
});
