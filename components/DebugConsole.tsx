
import React, { useEffect, useRef } from 'react';
import { Terminal, X, ChevronDown, ChevronUp, Trash2, Copy, Check } from 'lucide-react';
import { LogEntry, SimpleStock } from '../types';

interface Props {
  logs: LogEntry[];
  isOpen: boolean;
  onToggle: () => void;
  onClear: () => void;
  stockList?: SimpleStock[]; // New prop
}

const DebugConsole: React.FC<Props> = ({ logs, isOpen, onToggle, onClear, stockList }) => {
  const endRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = React.useState(false);

  useEffect(() => {
    if (isOpen) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, isOpen]);

  const handleExportConfig = () => {
      if (!stockList || stockList.length === 0) {
          alert("内存中暂无股票清单，请先点击右上角“更新清单”");
          return;
      }
      
      const header = `\n// This file contains a compressed string of A-Share stocks to save space and avoid network dependencies.\n// Format: "code,name,industry,area,marketCap,flowShares|..."\n// Codes are pre-processed to match Tencent format (sz000001, sh600519)\n\nexport const COMPRESSED_STOCK_LIST = \``;
      
      // Format: "sz000001,平安银行,银行,深圳,200000000,194000000|..."
      const content = stockList.map(s => 
          `${s.code},${s.name},${s.industry || ''},${s.area || ''},${s.marketCap || 0},${s.flowShares || 0}`
      ).join('|');
      
      const footer = `\`;`;
      
      const finalCode = header + '\n' + content + footer;
      
      navigator.clipboard.writeText(finalCode).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
      });
  };

  const getColor = (type: LogEntry['type']) => {
    switch (type) {
      case 'error': return 'text-red-400';
      case 'warning': return 'text-amber-400';
      case 'success': return 'text-emerald-400';
      default: return 'text-slate-300';
    }
  };

  return (
    <div className={`fixed bottom-0 left-0 right-0 bg-slate-900 border-t border-slate-700 shadow-2xl transition-all duration-300 z-40 ${isOpen ? 'h-64' : 'h-10'}`}>
      {/* Header / Toggle Bar */}
      <div 
        className="flex items-center justify-between px-4 h-10 bg-slate-800 cursor-pointer hover:bg-slate-750 border-b border-slate-700"
        onClick={onToggle}
      >
        <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
          <Terminal size={14} />
          <span className="font-bold">SYSTEM LOGS</span>
          {logs.length > 0 && <span className="bg-slate-700 px-1.5 rounded-full text-[10px]">{logs.length}</span>}
        </div>
        <div className="flex items-center gap-3">
          {isOpen && stockList && stockList.length > 0 && (
              <button 
                onClick={(e) => { e.stopPropagation(); handleExportConfig(); }}
                className={`flex items-center gap-1 text-[10px] px-2 py-0.5 rounded border transition-colors ${copied ? 'bg-emerald-900/50 border-emerald-600 text-emerald-400' : 'bg-slate-700 border-slate-600 text-slate-300 hover:text-white'}`}
                title="导出包含行业/市值/地域/流通股本的全量配置代码"
              >
                {copied ? <Check size={12}/> : <Copy size={12}/>}
                {copied ? '已复制代码' : '导出全量静态配置'}
              </button>
          )}
          {isOpen && (
            <button 
              onClick={(e) => { e.stopPropagation(); onClear(); }}
              className="text-slate-500 hover:text-red-400 transition-colors"
              title="Clear Logs"
            >
              <Trash2 size={14} />
            </button>
          )}
          {isOpen ? <ChevronDown size={14} className="text-slate-500" /> : <ChevronUp size={14} className="text-slate-500" />}
        </div>
      </div>

      {/* Log Content */}
      {isOpen && (
        <div className="h-[calc(100%-2.5rem)] overflow-y-auto p-4 font-mono text-xs custom-scrollbar bg-slate-950/50">
          {logs.length === 0 ? (
            <div className="text-slate-600 italic">No logs generated yet...</div>
          ) : (
            <div className="flex flex-col gap-1">
              {logs.map((log) => (
                <div key={log.id} className="flex gap-3 hover:bg-slate-800/30 p-0.5 rounded">
                  <span className="text-slate-600 shrink-0 select-none">[{log.timestamp}]</span>
                  <span className={`${getColor(log.type)} break-all`}>{log.message}</span>
                </div>
              ))}
              <div ref={endRef} />
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default DebugConsole;
