/**
 * @jest-environment jsdom
 *
 * The fee choice of the confirm screen: what "Custom" starts from, and what an
 * answer that is still on its way may change.
 *
 *   npx jest src/hooks/useAdvancedFees
 */
import {act, renderHook} from '@testing-library/react';
import useAdvancedFees from 'src/hooks/useAdvancedFees';

const mockState = {};
jest.mock('react-redux', () => ({
  useSelector: selector => selector(),
  useDispatch: () => action => mockState.dispatched.push(action),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSelector',
  () => ({
    getTransferData: () => mockState.transferData,
    getTransferDataFeesOptions: () => mockState.feesOptions,
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice',
  () => ({
    keepShownFees: () => 'keepShownFees',
    updateFees: payload => payload,
  }),
);

const options = (...prices) =>
  ['Recommended', 'Fast', 'Rapid'].map((title, i) => ({
    title,
    gasPrice: prices[i],
  }));
const isPauseCalculateFees = {current: false};
let result;
let again;
const start = () => {
  const hook = renderHook(() =>
    useAdvancedFees({
      chainName: 'ethereum',
      convertedChainName: 'ethereum',
      isPauseCalculateFees,
    }),
  );
  result = hook.result;
  again = hook.rerender;
};

beforeEach(() => {
  Object.assign(mockState, {
    transferData: {maxPriorityFeePerGas: '1000000000', nonce: 7},
    feesOptions: options('10', '20', '30'),
    dispatched: [],
  });
  isPauseCalculateFees.current = false;
  start();
});
const sheet = () => result.current.sheetProps;
const choose = (...args) => act(() => sheet().onSelectFeesType(...args));

it('starts Custom from the fee that was chosen, not from the first one', () => {
  choose('fast', '20');
  expect(sheet().customFees).toBe('20');
  // A poll while Fast is chosen: Custom follows Fast.
  mockState.feesOptions = options('11', '22', '33');
  again();
  expect(sheet().customFees).toBe('22');
  choose('custom');
  expect(sheet().customFees).toBe('22');
});

it('keeps the fee on screen when Custom is chosen', () => {
  choose('fast', '20');
  mockState.dispatched = [];
  choose('custom');
  // An estimate on its way would put another fee under the field.
  expect(mockState.dispatched).toEqual(['keepShownFees']);
  expect(isPauseCalculateFees.current).toBe(true);
  mockState.feesOptions = options('11', '22', '33');
  again();
  expect(sheet().customFees).toBe('20');
});

it('asks for new fees again once a preset is chosen', () => {
  choose('custom');
  choose('recommended', '10');
  expect(isPauseCalculateFees.current).toBe(false);
  expect(mockState.dispatched.at(-1)).toEqual({
    gasPrice: '10',
    convertedChainName: 'ethereum',
  });
  expect(sheet().customFees).toBe('10');
});
