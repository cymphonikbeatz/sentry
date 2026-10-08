import React from 'react';
import { CoordinatePad2D } from '../../ui/CoordinatePad2D';
import { VignetteParams } from '../../layers/types';

export interface VignetteSettingsProps {
  layer?: any;
  params: VignetteParams;
  onChange: (params: VignetteParams) => void;
}

export const VignetteSettings: React.FC<VignetteSettingsProps> = ({ params, onChange }) => {
  const cx = typeof params.centerX === 'number' ? params.centerX : 0.5;
  const cy = typeof params.centerY === 'number' ? params.centerY : 0.5;

  return (
    <CoordinatePad2D
      centerX={cx}
      centerY={cy}
      onChange={(newCx, newCy) => {
        onChange({
          ...params,
          centerX: newCx,
          centerY: newCy,
        });
      }}
    />
  );
};

export default VignetteSettings;
