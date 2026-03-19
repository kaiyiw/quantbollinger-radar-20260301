import React from 'react';
import { VolumeStatus } from '../types';

interface Props {
  status: VolumeStatus;
}

const VolumeBadge: React.FC<Props> = ({ status }) => {
  if (status === VolumeStatus.PANIC) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-amber-500 text-amber-950 animate-pulse">
        🔥 恐慌放量
      </span>
    );
  }
  return (
    <span className="text-slate-400 text-xs">
      量能正常
    </span>
  );
};

export default VolumeBadge;