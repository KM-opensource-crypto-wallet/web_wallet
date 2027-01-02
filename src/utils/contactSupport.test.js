import {
  getAppName,
  getContactUsEmail,
  isWhiteLabelInfoLoaded,
} from 'whitelabel/whiteLabelInfo';
import {buildSupportEmailUrl, getSupportTelegramUrl} from './contactSupport';

jest.mock('whitelabel/whiteLabelInfo', () => ({
  getAppName: jest.fn(),
  getContactUsEmail: jest.fn(),
  isWhiteLabelInfoLoaded: jest.fn(),
}));
jest.mock('utils/wlData', () => ({WL_APP_NAME: 'Dok Wallet'}));
jest.mock('react-toastify', () => ({toast: {error: jest.fn()}}));

beforeEach(() => {
  isWhiteLabelInfoLoaded.mockReturnValue(true);
  getAppName.mockReturnValue('dokwallet');
  getContactUsEmail.mockReturnValue('support@dokwallet.com');
});

describe('buildSupportEmailUrl', () => {
  it('prefills the subject only', () => {
    expect(buildSupportEmailUrl()).toBe(
      'mailto:support@dokwallet.com?subject=Dok%20Wallet%20support',
    );
  });
});

describe('Telegram', () => {
  it('links the support account of the brand', () => {
    expect(getSupportTelegramUrl()).toBe('https://t.me/dokwallet');
    getAppName.mockReturnValue('kimlwallet');
    expect(getSupportTelegramUrl()).toBe('https://t.me/kimlwallet');
  });

  it('offers no Telegram link before the brand is loaded', () => {
    isWhiteLabelInfoLoaded.mockReturnValue(false);
    expect(getSupportTelegramUrl()).toBe('');
  });

  it('offers no Telegram link for other brands', () => {
    getAppName.mockReturnValue('someotherwallet');
    expect(getSupportTelegramUrl()).toBe('');
  });
});
