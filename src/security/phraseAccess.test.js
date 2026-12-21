/**
 * The pass between two seed phrase pages: one wallet, 30 seconds.
 *
 *   npx jest src/security/phraseAccess.test.js
 */
import {
  allowPhraseAccess,
  clearPhraseAccess,
  hasPhraseAccess,
} from 'security/phraseAccess';

describe('phraseAccess', () => {
  let now;
  beforeEach(() => {
    now = 1000;
    jest.spyOn(globalThis.performance, 'now').mockImplementation(() => now);
    clearPhraseAccess();
  });
  afterEach(() => jest.restoreAllMocks());

  it('is closed until the password was checked', () => {
    expect(hasPhraseAccess('w1')).toBe(false);
    expect(hasPhraseAccess(undefined)).toBe(false);
  });

  it('opens one wallet for 30 seconds', () => {
    allowPhraseAccess('w1');
    expect(hasPhraseAccess('w1')).toBe(true);
    expect(hasPhraseAccess('w2')).toBe(false);
    now += 30 * 1000;
    expect(hasPhraseAccess('w1')).toBe(false);
  });

  it('ends when the wallet is locked', () => {
    allowPhraseAccess('w1');
    clearPhraseAccess();
    expect(hasPhraseAccess('w1')).toBe(false);
  });
});
