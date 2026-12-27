import {getPrivacyUrl, getTermsUrl} from 'whitelabel/whiteLabelInfo';

const icons = require(`assets/images/icons`).default;

export const aboutList = [
  {
    page: 'Terms & Conditions',
    icon: icons.tc,
    route: '/about/terms-conditions',
    // Asked when it is opened: this file loads before the brand is known.
    getUrl: getTermsUrl,
  },
  {
    page: 'Privacy Policy',
    icon: icons.privacyPolicy,
    route: '/about/privacy-policy',
    getUrl: getPrivacyUrl,
  },
];
