import {
  clearAIDFromLocalStorage,
  createAIDIfNotExists,
  getAIDFromLocalStorage,
} from './localStorageData';

const FIRST = '65a1f0c2b3d4e5f6a7b8c9d0';
const SECOND = '65a1f0c2b3d4e5f6a7b8c9d1';

describe('referral id', () => {
  beforeEach(() => {
    const store = new Map();
    global.window = {
      localStorage: {
        getItem: key => (store.has(key) ? store.get(key) : null),
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: key => store.delete(key),
      },
    };
  });
  afterEach(() => {
    delete global.window;
  });

  it('keeps the first id a link brings', () => {
    createAIDIfNotExists(FIRST);
    createAIDIfNotExists(SECOND);
    expect(getAIDFromLocalStorage()).toBe(FIRST);
  });

  it('accepts only a 24-hex id', () => {
    for (const value of ['', 'abc', `${FIRST}0`, 'z'.repeat(24), null]) {
      createAIDIfNotExists(value);
    }
    expect(getAIDFromLocalStorage()).toBeNull();
    createAIDIfNotExists(FIRST);
    expect(getAIDFromLocalStorage()).toBe(FIRST);
  });

  it('replaces and never sends a stored value that is not an id', () => {
    window.localStorage.setItem('aid', 'not-an-id');
    expect(getAIDFromLocalStorage()).toBeNull();
    createAIDIfNotExists(FIRST);
    expect(getAIDFromLocalStorage()).toBe(FIRST);
  });

  it('is removed by a wipe', () => {
    createAIDIfNotExists(FIRST);
    clearAIDFromLocalStorage();
    expect(getAIDFromLocalStorage()).toBeNull();
    createAIDIfNotExists(SECOND);
    expect(getAIDFromLocalStorage()).toBe(SECOND);
  });
});
