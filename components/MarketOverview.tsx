
import React from 'react';
import { MarketStatus, MarketWeather, IndexData } from '../types';
import { CloudRain, Sun, CloudLightning, CloudSun, ArrowRightCircle, Target, Globe } from 'lucide-react';

interface Props {
  status: MarketStatus | null;
  onOpenAnalysis: () => void; 
}

const WeatherIcon = ({ type }: { type: MarketWeather }) => {
    switch (type) {
        case 'SUNNY': return <Sun size={48} className="text-amber-400 animate-pulse-slow" />;
        case 'CLOUDY': return <CloudSun size={48} className="text-blue-300" />;
        case 'RAINY': return <CloudRain size={48} className="text-slate-400" />;
        case 'THUNDER': return <CloudLightning size={48} className="text-rose-500 animate-pulse" />;
    }
};

const IndexItem = ({ label, data, strategy, volRatio }: { label: string, data: IndexData, strategy?: string, volRatio?: number }) => (
    <div className="flex flex-col items-center">
        <span className="text-xs text-slate-400 mb-1">{label}</span>
        <span className={`font-bold font-mono text-base ${data.changePct > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
            {data.changePct > 0 ? '+' : ''}{data.changePct.toFixed(2)}%
        </span>
        {volRatio && (
             <span className="text-[10px] text-slate-400 font-mono mt-0.5">
                量比: <span className={volRatio > 1.2 ? "text-rose-300 font-bold" : (volRatio < 0.8 ? "text-emerald-300" : "text-slate-300")}>{volRatio.toFixed(2)}</span>
             </span>
        )}
        <span className="text-[10px] text-slate-500 mt-1 scale-90 origin-top">{strategy || '-'}</span>
    </div>
);

const MarketOverview: React.FC<Props> = ({ status, onOpenAnalysis }) => {
  if (!status || status.loading) return null;

  const totalStocks = status.upCount + status.downCount + (status.flatCount || 0);
  const safeTotal = totalStocks > 0 ? totalStocks : 1;
  const upWidth = (status.upCount / safeTotal) * 100;
  const downWidth = (status.downCount / safeTotal) * 100;
  const flatWidth = ((status.flatCount || 0) / safeTotal) * 100;

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        
        {/* Card 1: Market Status & Risk + Analysis Button */}
        <div className="bg-slate-800 rounded-xl p-4 border border-slate-700 shadow-lg flex items-center relative overflow-hidden group">
            <div className="absolute -right-6 -bottom-6 opacity-10 group-hover:opacity-20 transition-opacity">
                <WeatherIcon type={status.weather} />
            </div>
            <div className="mr-4">
                <WeatherIcon type={status.weather} />
            </div>
            <div className="flex-1 z-10">
                <div className="flex justify-between items-start">
                    <div>
                        <div className="text-xs text-slate-400 uppercase tracking-wider font-bold mb-1">市场环境 (Regime)</div>
                        <div className="text-xl font-bold text-white mb-1">{status.weather === 'SUNNY' ? '主升浪 / 多头' : status.weather === 'THUNDER' ? '顶背离 / 风险' : status.weather === 'RAINY' ? '弱势阴跌' : '震荡 / 黄金坑'}</div>
                    </div>
                    <button 
                        onClick={onOpenAnalysis}
                        className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-500 text-white px-2 py-1 rounded text-xs font-bold transition-all shadow-md"
                    >
                        <Globe size={12} /> 大盘深度推演
                    </button>
                </div>
                <div className="text-xs text-slate-400 line-clamp-2 leading-tight mt-1">
                    {status.suggestion.riskTip}
                </div>
            </div>
        </div>

        {/* Card 2: Indices & Breadth */}
        <div className="bg-slate-800 rounded-xl p-4 border border-slate-700 shadow-lg flex flex-col justify-between">
            <div className="flex justify-between items-center mb-2 px-2">
                <IndexItem label="上证" data={status.sh} strategy={status.shStrategy} volRatio={status.boardStatus?.shVolRatio} />
                <div className="h-8 w-px bg-slate-700 mx-1"></div>
                <IndexItem label="创业" data={status.sz} strategy={status.szStrategy} volRatio={status.boardStatus?.chiNextVolRatio} />
                <div className="h-8 w-px bg-slate-700 mx-1"></div>
                <IndexItem label="科创" data={status.kc} volRatio={status.boardStatus?.star50VolRatio} />
            </div>
            
            {/* Breadth Bar */}
            <div className="w-full mt-1">
                <div className="flex justify-between text-[10px] text-slate-500 mb-1 px-1">
                    <span>🔥 {status.upCount} 家上涨</span>
                    <span>🧊 {status.downCount} 家下跌</span>
                </div>
                <div className="w-full h-1.5 rounded-full overflow-hidden flex bg-slate-700">
                    <div className="bg-rose-500 h-full" style={{ width: `${upWidth}%` }}></div>
                    <div className="bg-slate-600 h-full" style={{ width: `${flatWidth}%` }}></div>
                    <div className="bg-emerald-500 h-full" style={{ width: `${downWidth}%` }}></div>
                </div>
            </div>
        </div>

        {/* Card 3: Actionable Strategy */}
        <div className={`rounded-xl p-4 border shadow-lg flex flex-col justify-center relative overflow-hidden ${
            status.suggestion.primaryStrategy.includes('WAIT') 
            ? 'bg-slate-800 border-rose-900/50' 
            : 'bg-gradient-to-br from-indigo-900/40 to-slate-900 border-indigo-500/50'
        }`}>
            <div className="absolute top-0 right-0 p-3 opacity-20">
                <Target size={40} className="text-white"/>
            </div>
            
            <div className="text-xs text-indigo-300 uppercase tracking-wider font-bold mb-1 flex items-center gap-1">
                <ArrowRightCircle size={12}/> AI 推荐策略 (T+1)
            </div>
            <div className="text-2xl font-black text-white tracking-wide mb-1">
                {status.suggestion.primaryStrategy}
            </div>
            <div className="flex items-center gap-2 mt-1">
                <span className="text-xs text-slate-400">建议仓位:</span>
                <div className="flex-1 h-1.5 bg-slate-700/50 rounded-full overflow-hidden max-w-[100px]">
                     <div 
                        className={`h-full ${status.suggestion.position.includes('重') ? 'bg-amber-400' : 'bg-slate-400'}`}
                        style={{width: status.suggestion.position.includes('重') ? '80%' : status.suggestion.position.includes('5') ? '50%' : '20%'}}
                     ></div>
                </div>
                <span className="text-xs font-bold text-slate-200">{status.suggestion.position}</span>
            </div>
        </div>

    </div>
  );
};

export default MarketOverview;
