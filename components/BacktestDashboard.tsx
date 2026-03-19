import React, { useMemo } from 'react';
import { StockResult } from '../types';
import { Target } from 'lucide-react';

interface Props {
  results: StockResult[];
  isOpen: boolean;
  onClose: () => void;
}

const BacktestDashboard: React.FC<Props> = ({ results, isOpen, onClose }) => {
  // Calculate stats based on results passed from parent (which handles filtering)
  const stats = useMemo(() => {
    // Only process valid backtest results
    const valid = results.filter(r => r.backtest);
    const total = valid.length;
    
    if (total === 0) return null;

    const wins = valid.filter(r => r.backtest?.outcome === 'WIN').length;
    const losses = valid.filter(r => r.backtest?.outcome === 'LOSS').length;
    const ties = valid.filter(r => r.backtest?.outcome === 'TIE' || r.backtest?.outcome === 'PENDING').length;
    
    const winRate = (wins / total) * 100;
    const lossRate = (losses / total) * 100;
    const tieRate = (ties / total) * 100;
    
    const avgMFE = valid.reduce((sum, r) => sum + (r.backtest?.max_return || 0), 0) / total;
    const avgMAE = valid.reduce((sum, r) => sum + (r.backtest?.min_return || 0), 0) / total;
    
    const diverResults = valid.filter(r => r.strategyType === 'DIVER');
    const pullbackLResults = valid.filter(r => r.strategyType === 'PULLBACK_L');
    const pullbackRResults = valid.filter(r => r.strategyType === 'PULLBACK_R');
    const breakoutResults = valid.filter(r => r.strategyType === 'BREAKOUT');
    
    const calcStats = (arr: StockResult[]) => {
        const c = arr.length;
        if (c === 0) return { win: 0, loss: 0, tie: 0, winCount: 0, lossCount: 0, tieCount: 0 };
        
        const winCount = arr.filter(r => r.backtest?.outcome === 'WIN').length;
        const lossCount = arr.filter(r => r.backtest?.outcome === 'LOSS').length;
        const tieCount = arr.filter(r => r.backtest?.outcome === 'TIE' || r.backtest?.outcome === 'PENDING').length;
        
        const w = (winCount / c) * 100;
        const l = (lossCount / c) * 100;
        const t = (tieCount / c) * 100;
        
        return { win: w, loss: l, tie: t, winCount, lossCount, tieCount };
    };

    // Calculate S-Tier Stats
    const calcSTierStats = (arr: StockResult[]) => {
        const sTier = arr.filter(r => r.actionAdvice.includes('S级'));
        const count = sTier.length;
        if (count === 0) return { count: 0, win: 0, tie: 0, loss: 0, winPct: 0, tiePct: 0, lossPct: 0 };
        
        const winCount = sTier.filter(r => r.backtest?.outcome === 'WIN').length;
        const lossCount = sTier.filter(r => r.backtest?.outcome === 'LOSS').length;
        const tieCount = sTier.filter(r => r.backtest?.outcome === 'TIE' || r.backtest?.outcome === 'PENDING').length;
        
        return {
            count,
            win: winCount, tie: tieCount, loss: lossCount,
            winPct: (winCount / count) * 100,
            tiePct: (tieCount / count) * 100,
            lossPct: (lossCount / count) * 100
        };
    };

    return { 
        total, wins, losses, ties, winRate, lossRate, tieRate, avgMFE, avgMAE, 
        diverStats: { count: diverResults.length, ...calcStats(diverResults) },
        pullbackLStats: { count: pullbackLResults.length, ...calcStats(pullbackLResults) },
        pullbackRStats: { count: pullbackRResults.length, ...calcStats(pullbackRResults) },
        breakoutStats: { count: breakoutResults.length, ...calcStats(breakoutResults) },
        sTierDiver: calcSTierStats(diverResults),
        sTierPullbackL: calcSTierStats(pullbackLResults),
        sTierPullbackR: calcSTierStats(pullbackRResults),
        sTierBreakout: calcSTierStats(breakoutResults)
    };
  }, [results]);

  if (!isOpen) return null;

  const StrategyBar = ({ label, count, win, loss, tie, winCount, tieCount, lossCount, color }: any) => (
      <div className="flex items-center gap-3 mb-3">
        <span className={`text-xs w-24 ${color}`}>{label} ({count})</span>
        <div className="flex-1 bg-slate-900 h-2.5 rounded-full overflow-hidden flex">
            <div className="bg-rose-500 h-full" style={{width: `${win}%`}} title={`胜 ${win.toFixed(0)}%`}></div>
            <div className="bg-slate-500 h-full" style={{width: `${tie}%`}} title={`持 ${tie.toFixed(0)}%`}></div>
            <div className="bg-emerald-500 h-full" style={{width: `${loss}%`}} title={`负 ${loss.toFixed(0)}%`}></div>
        </div>
        <div className="w-32 text-[10px] font-mono text-slate-400 flex justify-end gap-2">
            <span className="text-rose-400">{winCount}/{win.toFixed(0)}%</span>
            <span className="text-slate-500">{tieCount}/{tie.toFixed(0)}%</span>
            <span className="text-emerald-400">{lossCount}/{loss.toFixed(0)}%</span>
        </div>
      </div>
  );

  const STierRow = ({ label, data, color }: { label: string, data: any, color: string }) => (
      <div className="flex items-center justify-between py-1.5 border-b border-slate-600/30 last:border-0">
          <span className={`text-xs font-bold ${color}`}>{label} ({data.count})</span>
          <div className="flex gap-3 font-mono text-[11px]">
               <span className="text-rose-400 font-bold" title="胜">{data.win}/{data.winPct.toFixed(0)}%</span>
               <span className="text-slate-500" title="持">{data.tie}/{data.tiePct.toFixed(0)}%</span>
               <span className="text-emerald-400" title="负">{data.loss}/{data.lossPct.toFixed(0)}%</span>
          </div>
      </div>
  );

  return (
    <div className="bg-slate-800 border-b border-slate-700 p-4 animate-in slide-in-from-top duration-300">
      <div className="max-w-7xl mx-auto">
        <div className="flex justify-between items-center mb-4">
           <h3 className="text-white font-bold text-lg flex items-center gap-2">
             <Target className="text-rose-500" /> 策略回测报告 (T+5)
           </h3>
           <div className="flex gap-4 text-xs text-slate-400">
               <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-rose-500"></div>胜(止盈)</span>
               <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-slate-500"></div>持(平局)</span>
               <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-emerald-500"></div>负(止损)</span>
               <button onClick={onClose} className="ml-2 text-white underline">关闭</button>
           </div>
        </div>

        {stats ? (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {/* Card 1: Overall Combined */}
            <div className="bg-slate-700/50 p-4 rounded-xl border border-slate-600">
                <div className="text-slate-400 text-xs uppercase mb-1">综合胜率 & 盈亏比</div>
                <div className="flex items-end gap-2 mb-2">
                    <span className="text-2xl font-bold text-white">{stats.total}只</span>
                    <span className={`text-xl font-bold ${stats.winRate>50?'text-rose-400':'text-emerald-400'}`}>
                        {stats.winRate.toFixed(1)}%
                    </span>
                </div>
                <div className="w-full flex h-1.5 mb-3 rounded-full overflow-hidden">
                    <div className="bg-rose-500" style={{width: `${stats.winRate}%`}}></div>
                    <div className="bg-slate-500" style={{width: `${stats.tieRate}%`}}></div>
                    <div className="bg-emerald-500" style={{width: `${stats.lossRate}%`}}></div>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-slate-600/50">
                    <div className="text-center">
                        <div className="text-rose-400 font-bold text-sm">+{stats.avgMFE.toFixed(1)}%</div>
                        <div className="text-[10px] text-slate-500">Avg MFE</div>
                    </div>
                    <div className="h-6 w-px bg-slate-600"></div>
                    <div className="text-center">
                        <div className="text-emerald-400 font-bold text-sm">{stats.avgMAE.toFixed(1)}%</div>
                        <div className="text-[10px] text-slate-500">Avg MAE</div>
                    </div>
                </div>
            </div>

            {/* Card 2: S-Tier Stats */}
            <div className="bg-slate-700/50 p-4 rounded-xl border border-slate-600">
                <div className="text-amber-400 text-xs uppercase mb-3 font-bold">💎 S级股票效能 (胜/持/负)</div>
                <div className="flex flex-col gap-1">
                    <STierRow label="左侧·超跌" data={stats.sTierDiver} color="text-purple-300" />
                    <STierRow label="左侧·回头" data={stats.sTierPullbackL} color="text-blue-300" />
                    <STierRow label="右侧·回头" data={stats.sTierPullbackR} color="text-cyan-300" />
                    <STierRow label="右侧·突破" data={stats.sTierBreakout} color="text-rose-300" />
                </div>
            </div>

            {/* Card 3: Strategy Comparison */}
            <div className="bg-slate-700/50 p-4 rounded-xl border border-slate-600 md:col-span-2">
                <div className="text-slate-400 text-xs uppercase mb-2">分策略整体效能 (胜 / 持 /负)</div>
                <div className="flex flex-col justify-center h-full pb-2">
                    <StrategyBar 
                        label="左侧·超跌" count={stats.diverStats.count} color="text-purple-300"
                        win={stats.diverStats.win} tie={stats.diverStats.tie} loss={stats.diverStats.loss} 
                        winCount={stats.diverStats.winCount} tieCount={stats.diverStats.tieCount} lossCount={stats.diverStats.lossCount}
                    />
                    <StrategyBar 
                        label="左侧·回头" count={stats.pullbackLStats.count} color="text-blue-300"
                        win={stats.pullbackLStats.win} tie={stats.pullbackLStats.tie} loss={stats.pullbackLStats.loss} 
                        winCount={stats.pullbackLStats.winCount} tieCount={stats.pullbackLStats.tieCount} lossCount={stats.pullbackLStats.lossCount}
                    />
                    <StrategyBar 
                        label="右侧·回头" count={stats.pullbackRStats.count} color="text-cyan-300"
                        win={stats.pullbackRStats.win} tie={stats.pullbackRStats.tie} loss={stats.pullbackRStats.loss} 
                        winCount={stats.pullbackRStats.winCount} tieCount={stats.pullbackRStats.tieCount} lossCount={stats.pullbackRStats.lossCount}
                    />
                    <StrategyBar 
                        label="右侧·突破" count={stats.breakoutStats.count} color="text-rose-300"
                        win={stats.breakoutStats.win} tie={stats.breakoutStats.tie} loss={stats.breakoutStats.loss} 
                        winCount={stats.breakoutStats.winCount} tieCount={stats.breakoutStats.tieCount} lossCount={stats.breakoutStats.lossCount}
                    />
                </div>
            </div>
            </div>
        ) : (
            <div className="text-center py-8 text-slate-500">
                暂无数据符合筛选条件
            </div>
        )}
      </div>
    </div>
  );
};

export default BacktestDashboard;