import React from 'react';
import { TrendStatus } from '../types';

interface Props {
  status: TrendStatus;
}

const TrendBadge: React.FC<Props> = ({ status }) => {
  switch (status) {
    case TrendStatus.FALLING_KNIFE:
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-900/50 text-red-200 border border-red-800">
          📉 下跌趋势(接飞刀)
        </span>
      );
    case TrendStatus.BULL_PULLBACK:
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-900/50 text-emerald-200 border border-emerald-800">
          📈 上升回调(牛回头)
        </span>
      );
    case TrendStatus.OSCILLATION:
    default:
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-900/50 text-blue-200 border border-blue-800">
          〰️ 震荡支撑(机会)
        </span>
      );
  }
};

export default TrendBadge;