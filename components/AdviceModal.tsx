
import React from 'react';
import { X, Lightbulb } from 'lucide-react';
import { StockResult } from '../types';

interface Props {
  isOpen: boolean;
  stock: StockResult | null;
  onClose: () => void;
}

const AdviceModal: React.FC<Props> = ({ isOpen, stock, onClose }) => {
  if (!isOpen || !stock) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-slate-800 border border-slate-700 rounded-xl shadow-2xl w-full max-w-lg flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-700 bg-slate-800/50 rounded-t-xl">
          <div className="flex items-center gap-2 text-amber-400">
            <Lightbulb size={24} />
            <h3 className="text-lg font-semibold">量化策略诊断</h3>
          </div>
          <button 
            onClick={onClose}
            className="text-slate-400 hover:text-white transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6">
          <div className="mb-6">
             <h4 className="text-xl font-bold text-white mb-1">
               {stock.name} <span className="text-base font-normal text-slate-400">({stock.code})</span>
             </h4>
             <div className="flex items-center gap-2 mt-2">
                <span className="text-sm text-slate-400">当前评级:</span>
                <span className="text-lg font-bold text-white px-2 py-0.5 rounded border border-slate-600 bg-slate-700">
                    {stock.actionAdvice}
                </span>
             </div>
          </div>

          <div className="bg-slate-900/50 p-5 rounded-lg border border-slate-700/50">
             <h5 className="text-sm font-bold text-slate-300 mb-2 uppercase tracking-wider">诊断逻辑详解</h5>
             <p className="text-slate-200 leading-relaxed text-sm whitespace-pre-line">
                {stock.adviceReason}
             </p>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4 text-xs text-slate-400">
              <div className="bg-slate-800 p-2 rounded">
                  <div className="mb-1">RSI(6)</div>
                  <div className={`font-mono text-base ${stock.rsi < 20 ? 'text-red-400 font-bold' : 'text-slate-200'}`}>{stock.rsi}</div>
              </div>
              <div className="bg-slate-800 p-2 rounded">
                  <div className="mb-1">乖离率 Bias(5)</div>
                  <div className={`font-mono text-base ${stock.bias < -6 ? 'text-emerald-400 font-bold' : 'text-slate-200'}`}>{stock.bias}%</div>
              </div>
              <div className="bg-slate-800 p-2 rounded">
                  <div className="mb-1">MACD 柱状图</div>
                  <div className={`font-mono text-base ${stock.macd_hist > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                      {stock.macd_hist.toFixed(3)}
                  </div>
              </div>
              <div className="bg-slate-800 p-2 rounded">
                  <div className="mb-1">KDJ.J值</div>
                  <div className={`font-mono text-base ${stock.kdj_j < 0 ? 'text-amber-400 font-bold' : 'text-slate-200'}`}>{stock.kdj_j}</div>
              </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-700 flex justify-end">
          <button 
            onClick={onClose}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-sm font-medium transition-colors"
          >
            明白
          </button>
        </div>
      </div>
    </div>
  );
};

export default AdviceModal;
