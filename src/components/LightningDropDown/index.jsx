import * as React from 'react';
import DokDropdown from '../DokDropdown';
import styles from './LightningDropDown.module.css';
const data = [
  {label: 'Receive via Lightning Address', value: 'lightning_address'},
  {label: 'Receive via BTC mainnet', value: 'btc_mainnet'},
  {label: 'Receive via Invoice', value: 'invoice'},
];
const LightningDropDown = ({
  isLightning,
  value,
  handleLightningDropDownChange,
}) => {
  const handleOnChangeValue = React.useCallback(
    event => {
      handleLightningDropDownChange(event.target.value);
    },
    [handleLightningDropDownChange],
  );

  if (!isLightning) return null;

  return (
    <div className={styles.dropdownContainer}>
      <DokDropdown
        listData={data}
        value={value}
        onValueChange={handleOnChangeValue}
        placeholder='Select Invoice Type'
      />
    </div>
  );
};

export default LightningDropDown;
