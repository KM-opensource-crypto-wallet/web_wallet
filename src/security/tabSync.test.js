/**
 * Log out and "delete all data" reach the wallet's other open tabs.
 *
 *   npx jest src/security/tabSync.test.js
 */
import {BroadcastChannel as NodeBroadcastChannel} from 'worker_threads';
import {
  __resetTabSyncForTests,
  listenToOtherTabs,
  tellOtherTabs,
} from 'security/tabSync';

const settle = () => new Promise(resolve => setTimeout(resolve, 20));

describe('tabSync', () => {
  const original = globalThis.BroadcastChannel;
  let otherTab;
  let heardByOther;

  beforeEach(() => {
    globalThis.BroadcastChannel = NodeBroadcastChannel;
    heardByOther = [];
    otherTab = new NodeBroadcastChannel('dokwallet.session');
    otherTab.onmessage = event => heardByOther.push(event.data);
  });
  afterEach(() => {
    otherTab.close();
    __resetTabSyncForTests();
    globalThis.BroadcastChannel = original;
  });

  it('tells the other tabs, never itself', async () => {
    const own = jest.fn();
    const unsubscribe = listenToOtherTabs(own);
    tellOtherTabs('locked');
    await settle();
    expect(heardByOther).toEqual([{type: 'locked'}]);
    expect(own).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('hears only the messages it knows, until it unsubscribes', async () => {
    const onMessage = jest.fn();
    const unsubscribe = listenToOtherTabs(onMessage);
    otherTab.postMessage({type: 'wiping'});
    otherTab.postMessage({type: 'something else'});
    otherTab.postMessage(null);
    await settle();
    expect(onMessage.mock.calls).toEqual([['wiping']]);
    unsubscribe();
    otherTab.postMessage({type: 'locked'});
    await settle();
    expect(onMessage).toHaveBeenCalledTimes(1);
  });

  it('does nothing in a browser without BroadcastChannel', () => {
    __resetTabSyncForTests();
    globalThis.BroadcastChannel = undefined;
    expect(() => tellOtherTabs('locked')).not.toThrow();
    expect(listenToOtherTabs(jest.fn())).toBeInstanceOf(Function);
  });
});
