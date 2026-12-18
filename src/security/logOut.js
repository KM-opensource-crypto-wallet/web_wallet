// What Log out does (components/ModalReset), for the other places that end
// the session: the keys leave memory in this tab (lockSession), then every
// other open tab locks too. The caller routes to /auth/login afterwards.
import {lockSession} from 'security/unlockFlow';
import {TAB_MESSAGES, tellOtherTabs} from 'security/tabSync';

export const logOutAllTabs = () => async dispatch => {
  await dispatch(lockSession());
  tellOtherTabs(TAB_MESSAGES.LOCKED);
};
