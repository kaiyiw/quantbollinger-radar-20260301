
import React from 'react';
import { X, Settings, CheckSquare, Square, Sliders, PlayCircle } from 'lucide-react';
import { ScanConfig } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  config: ScanConfig;
  setConfig: (config: ScanConfig) => void;
}

const FilterSettingsModal: React.FC<Props> = ({ isOpen, onClose, config, setConfig }) => {
  if (!isOpen) return null;

  const toggle = (key: keyof ScanConfig) => {
    // @ts-ignore
    setConfig({ ...config, [key]: !config[key] });
  };
  
  const setMinPrice = (val: string) => {
      setConfig({ ...config, minPrice: Number(val) || 0 });
  };

  const CheckItem = ({ label, field, desc }: { label: string, field: keyof ScanConfig, desc?: string }) => (
    <div 
      className="flex items-start gap-3 p-3 rounded-lg hover:bg-slate-700/50 cursor-pointer transition-colors"
      onClick={() => toggle(field)}
    >
      <div className={`mt-0.5 ${config[field] ? 'text-indigo-400' : 'text-slate-500'}`}>
        {config[field] ? <CheckSquare size={18} /> : <Square size={18} />}
      </div>
      <div>
        <div className={`text-sm font-bold ${config[field] ? 'text-white' : 'text-slate-400'}`}>{label}</div>
        {desc && <div className="text-xs text-slate-500 mt-0.5">{desc}</div>}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-slate-800 border border-slate-700 rounded-xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto custom-scrollbar">
        <div className="flex items-center justify-between p-4 border-b border-slate-700 bg-slate-800/50 rounded-t-xl sticky top-0 z-10">
          <div className="flex items-center gap-2 text-indigo-400">
            <Settings size={20} />
            <h3 className="text-base font-bold">扫描过滤设置</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white"><X size={20} /></button>
        </div>

        <div className="p-6 space-y-6">
          
          <section>
            <h4 className="text-xs font-bold text-indigo-400 uppercase tracking-wider mb-3 flex items-center gap-2">
                <PlayCircle size={14}/> 核心策略开关 (v6.11)
            </h4>
            <div className="grid grid-cols-1 gap-1">
              <CheckItem label="启用: 左侧·超跌 (The Diver)" field="enableDiver" desc="捕捉极端错杀筹码 (Bias < -12, RSI < 25)" />
              <CheckItem label="启用: 左侧·回头 (Pullback L)" field="enablePullbackL" desc="支撑企稳 + 极致缩量" />
              <CheckItem label="启用: 右侧·回头 (Pullback R)" field="enablePullbackR" desc="动能向上 + 放量确认" />
              <CheckItem label="启用: 右侧·突破 (Breakout)" field="enableBreakout" desc="结构新高 + 乖离率<10% + 实体阳线" />
            </div>
          </section>

          <div className="h-px bg-slate-700 w-full" />

          <section>
            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-2">
                <Sliders size={14}/> 基础风控
            </h4>
            <div className="grid grid-cols-1 gap-1">
              <CheckItem label="严格剔除 ST 风险股" field="excludeST" desc="正则匹配 *ST, SST, S*ST 等所有风险警示" />
              <CheckItem label="剔除低波动僵尸股" field="excludeLowVol" desc="过滤ATR占比 < 2.5% 的标的 (银行/基建等)" />
            </div>
            <div className="mt-4 px-3">
                <label className="text-xs text-slate-400 block mb-1">最低股价限制 (元)</label>
                <input 
                    type="number" 
                    value={config.minPrice}
                    onChange={(e) => setMinPrice(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-600 rounded px-2 py-1.5 text-sm text-white focus:border-indigo-500 outline-none"
                    placeholder="例如: 3.0"
                />
            </div>
          </section>

           <div className="h-px bg-slate-700 w-full" />

          <section>
            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">板块范围</h4>
            <div className="grid grid-cols-1 gap-1">
              <CheckItem label="主板 (60xxxx / 00xxxx)" field="scanMainBoard" />
              <CheckItem label="创业板 (30xxxx)" field="scanChiNext" />
              <CheckItem label="科创板 (688xxx)" field="scanStar" />
            </div>
          </section>

        </div>

        <div className="p-4 border-t border-slate-700 flex justify-end bg-slate-800 sticky bottom-0">
          <button 
            onClick={onClose}
            className="px-6 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-sm font-bold transition-colors shadow-lg"
          >
            保存配置
          </button>
        </div>
      </div>
    </div>
  );
};

export default FilterSettingsModal;
