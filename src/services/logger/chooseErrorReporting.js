import {setErrorReporting} from 'dok-wallet-blockchain-networks/redux/settings/settingsSlice';
import {TAB_MESSAGES, tellOtherTabs} from 'security/tabSync';

/**
 * The user's answer about error reports, for every open tab: a tab that was not
 * told would go on sending, and would switch them on again with its next change
 * of a setting (each tab saves all settings at once).
 */
export const chooseErrorReporting = enabled => dispatch => {
  dispatch(setErrorReporting(enabled));
  tellOtherTabs(enabled ? TAB_MESSAGES.REPORTS_ON : TAB_MESSAGES.REPORTS_OFF);
};
