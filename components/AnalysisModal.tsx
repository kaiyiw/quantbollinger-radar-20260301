import React from 'react';
import { X, Bot, Loader2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { AiAnalysisState } from '../types';

interface Props {
  state: AiAnalysisState;
  onClose: () => void;
}

const AnalysisModal: React.FC<Props> = ({ state, onClose }) => {
  if (!state.isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-slate-800 border border-slate-700 rounded-xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-700 bg-slate-800/50 rounded-t-xl">
          <div className="flex items-center gap-2 text-indigo-400">
            <Bot size={24} />
            <h3 className="text-lg font-semibold">AI 量化分析师</h3>
          </div>
          <button 
            onClick={onClose}
            className="text-slate-400 hover:text-white transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto custom-scrollbar">
          <div className="mb-4">
             <h4 className="text-xl font-bold text-white mb-1">
               {state.stock?.name} <span className="text-sm font-normal text-slate-400">({state.stock?.code})</span>
             </h4>
             <div className="flex gap-4 text-sm text-slate-400">
                <span>RSI: <span className="text-red-400 font-mono">{state.stock?.rsi}</span></span>
                <span>偏离度: <span className="text-emerald-400 font-mono">{state.stock?.deviationPct}%</span></span>
             </div>
          </div>

          <div className="bg-slate-900/50 p-4 rounded-lg border border-slate-700/50">
            {state.isLoading ? (
              <div className="flex flex-col items-center justify-center py-8 space-y-4">
                <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
                <p className="text-slate-400 text-sm animate-pulse">正在分析技术形态与市场情绪...</p>
              </div>
            ) : (
              <div className="prose prose-invert prose-sm max-w-none">
                <ReactMarkdown>{state.content}</ReactMarkdown>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-700 flex justify-end">
          <button 
            onClick={onClose}
            className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-sm font-medium transition-colors"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
};

export default AnalysisModal;