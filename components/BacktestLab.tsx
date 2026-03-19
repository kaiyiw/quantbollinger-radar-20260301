

import React, { useState } from 'react';
import { FlaskConical, Play, Loader2, X, Trophy, TrendingDown, Zap, ArrowLeft, ArrowRight, CalendarClock, Download, Code } from 'lucide-react';
import { runMatrixOptimization, ENGINE_VERSION } from '../services/realStockEngine';
import { OptimizationResult, StrategyCandidate, SimpleStock } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  stockList: SimpleStock[]; // Receive list from App
}

const BacktestLab: React.FC<Props> = ({ isOpen, onClose, stockList }) => {
  const [isRunning, setIsRunning] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [result, setResult] = useState<OptimizationResult | null>(null);

  if (!isOpen) return null;

  const runSimulation = async () => {
    setIsRunning(true);
    setLogs([`🧪 初始化 ${ENGINE_VERSION} ...`, `📥 载入全量清单 (${stockList.length}只)...`, `⚙️ 启动蒙特卡洛随机演练...`]);
    setResult(null);
    
    try {
        const finalResult = await runMatrixOptimization(stockList, (progress, msg) => {
            setLogs(prev => [...prev.slice(-99), msg]);
        });

        const MIN_TRADES = 5;
        
        const smartSort = (candidates: StrategyCandidate[]) => {
            const eligible = candidates.filter(c => c.stats.totalTrades >= MIN_TRADES);
            const others = candidates.filter(c => c.stats.totalTrades < MIN_TRADES);
            
            // Sort by WinRate first, then AvgReturn
            const sortFn = (a: StrategyCandidate, b: StrategyCandidate) => {
                if (b.stats.winRate !== a.stats.winRate) return b.stats.winRate - a.stats.winRate;
                return b.stats.avgReturn - a.stats.avgReturn;
            };
            
            return [...eligible.sort(sortFn), ...others.sort(sortFn)];
        };

        finalResult.diverCandidates = smartSort(finalResult.diverCandidates);
        finalResult.pullbackLCandidates = smartSort(finalResult.pullbackLCandidates);
        finalResult.pullbackRCandidates = smartSort(finalResult.pullbackRCandidates);
        finalResult.breakoutCandidates = smartSort(finalResult.breakoutCandidates);

        setResult(finalResult);
        setLogs(prev => [...prev, `✅ 运算完成! 共处理 ${finalResult.totalScanned} 只股票`]);

    } catch (e: any) {
        setLogs(prev => [...prev, `❌ 错误: ${e.message}`]);
    } finally {
        setIsRunning(false);
    }
  };

  const handleExportReport = () => {
      if (!result) return;
      const report = {
          meta: {
              version: ENGINE_VERSION,
              timestamp: new Date().toISOString(),
              totalScanned: result.totalScanned,
              range: "Recent 180 Days"
          },
          champions: {
              diver: result.diverCandidates[0],
              pullbackL: result.pullbackLCandidates[0],
              pullbackR: result.pullbackRCandidates[0],
              breakout: result.breakoutCandidates[0]
          },
          leaderboards: {
              diver: result.diverCandidates.slice(0, 20),
              pullbackL: result.pullbackLCandidates.slice(0, 20),
              pullbackR: result.pullbackRCandidates.slice(0, 20),
              breakout: result.breakoutCandidates.slice(0, 20)
          },
          failures: {
              diver: result.diverCandidates.slice(-5),
              pullbackL: result.pullbackLCandidates.slice(-5),
              pullbackR: result.pullbackRCandidates.slice(-5),
              breakout: result.breakoutCandidates.slice(-5)
          }
      };
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `QuantLab_${ENGINE_VERSION}_${new Date().toISOString().slice(0,10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
  };

  const handleExportBestConfig = () => {
    if (!result) return;

    const d = result.diverCandidates[0]?.params;
    const pl = result.pullbackLCandidates[0]?.params;
    const pr = result.pullbackRCandidates[0]?.params;
    const b = result.breakoutCandidates[0]?.params;

    if (!d || !pl || !pr || !b) {
        alert("无法导出: 缺少冠军数据");
        return;
    }

    // Format matches BEST_PRACTICE_CONFIG structure in realStockEngine.ts
    const config = {
        diver: {
            pierceFactor: d.pierceFactor,
            rsiMax: d.rsiThreshold,
            biasMax: d.biasThreshold,
            tpAtr: d.tpAtrMult,
            slAtr: d.slAtrMult
        },
        pullbackL: {
            impulseDays: pl.impulseDays,
            impulseMin: pl.impulseMin,
            retraceMax: pl.retracementMax,
            volMax: pl.volThreshold,
            slopeMin: pl.slopeMin,
            tpAtr: pl.tpAtrMult,
            slAtr: pl.slAtrMult
        },
        pullbackR: {
            impulseDays: pr.impulseDays,
            impulseMin: pr.impulseMin,
            retraceMax: pr.retracementMax,
            volMin: pr.volThreshold,
            slopeMin: pr.slopeMin,
            tpAtr: pr.tpAtrMult,
            slAtr: pr.slAtrMult
        },
        breakout: {
            squeezeDays: b.squeezeDays,
            squeezeTh: b.squeezeThreshold,
            expandRate: b.expandRate,
            volMin: b.volThreshold,
            rsiMin: b.rsiMin,
            tpAtr: b.tpAtrMult,
            slAtr: b.slAtrMult
        }
    };

    const blob = new Blob([JSON.stringify(config, null, 4)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `BestAlgoConfig_${ENGINE_VERSION}_${new Date().toISOString().slice(0,10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const ChampionCard = ({ title, icon: Icon, candidates, color, borderColor, bgColor }: any) => {
      const champion = candidates[0];
      const hasValidChampion = champion && champion.stats.totalTrades >= 5;
      const totalTested = candidates.length;

      if (!champion || champion.stats.totalTrades === 0) {
          return (
            <div className={`flex-1 rounded-xl border ${borderColor} ${bgColor} p-4 flex flex-col items-center justify-center opacity-50`}>
                <div className={`mb-2 ${color}`}><Icon size={32}/></div>
                <div className="font-bold text-slate-400">{title}</div>
                <div className="text-xs text-slate-200 mt-2 bg-slate-800 px-3 py-1 rounded-full border border-slate-600">共计算 {totalTested} 组参数</div>
                <div className="text-xs text-slate-500 mt-4">无有效交易 (请放宽条件)</div>
            </div>
          );
      }

      const renderParams = (c: StrategyCandidate) => {
          const params = c.params;
          const rows = [];
          
          if (c.type === 'DIVER') {
              if (params.pierceFactor) rows.push({ k: '下轨击穿', v: `< 下轨 x ${params.pierceFactor}` });
              if (params.rsiThreshold) rows.push({ k: 'RSI 阈值', v: `< ${params.rsiThreshold}` });
              if (params.biasThreshold) rows.push({ k: 'Bias 阈值', v: `< ${params.biasThreshold}%` });
              rows.push({ k: 'ATR止盈/损', v: `+${params.tpAtrMult}x / -${params.slAtrMult}x` });
          } else if (c.type === 'PULLBACK_L' || c.type === 'PULLBACK_R') {
              rows.push({ k: '主力起爆', v: `${params.impulseDays}天涨${(params.impulseMin*100).toFixed(0)}%` });
              rows.push({ k: '最大回撤', v: `< ${(params.retracementMax*100).toFixed(1)}%` });
              rows.push({ k: '趋势滤网', v: `MA60向上` });
              rows.push({ k: 'ATR止盈/损', v: `+${params.tpAtrMult}x / -${params.slAtrMult}x` });
          } else if (c.type === 'BREAKOUT') {
              rows.push({ k: '压缩阈值', v: `< ${params.squeezeThreshold}` });
              rows.push({ k: '突破量比', v: `> ${params.volThreshold}` });
              rows.push({ k: 'RSI强度', v: `> ${params.rsiMin}` });
              rows.push({ k: 'ATR止盈/损', v: `+${params.tpAtrMult}x / -${params.slAtrMult}x` });
          }
          
          return (
              <table className="w-full text-xs">
                  <tbody>
                      {rows.map((r, i) => (
                          <tr key={i} className="border-b border-slate-700/50 last:border-0">
                              <td className="py-1 text-slate-400">{r.k}</td>
                              <td className="py-1 text-right font-mono text-white font-bold">{r.v}</td>
                          </tr>
                      ))}
                  </tbody>
              </table>
          );
      };

      return (
          <div className={`flex-1 rounded-xl border ${borderColor} ${bgColor} p-0 overflow-hidden flex flex-col h-full`}>
              {/* Header */}
              <div className="p-4 border-b border-slate-700/50 bg-slate-900/20">
                  <div className="flex justify-between items-start mb-2">
                      <div className={`flex items-center gap-2 font-bold text-base ${color}`}>
                          <Icon size={20}/> {title}
                      </div>
                      <div className="flex flex-col items-end">
                        {hasValidChampion ? (
                            <div className="px-2 py-0.5 bg-yellow-500/20 text-yellow-400 border border-yellow-500/50 rounded text-[10px] font-bold flex items-center gap-1">
                                <Trophy size={10}/> NO.1
                            </div>
                        ) : (
                            <div className="px-2 py-0.5 bg-slate-700 text-slate-400 rounded text-[10px] font-bold">
                                样本不足
                            </div>
                        )}
                        <span className="text-xs text-white mt-1 bg-slate-800/80 px-2 py-0.5 rounded border border-slate-600/50">Pool: {totalTested}</span>
                      </div>
                  </div>
                  <div className="text-3xl font-black text-white font-mono mb-1 tracking-tighter">
                      {champion.stats.winRate.toFixed(1)}%
                  </div>
                  <div className="flex gap-4 text-xs text-slate-400 font-mono">
                      <span className={champion.stats.avgReturn>0?'text-rose-400':'text-emerald-400'}>
                          盈 {(champion.stats.avgReturn).toFixed(2)}%
                      </span>
                      <span>共 {champion.stats.totalTrades} 笔</span>
                  </div>
              </div>

              {/* Params Table */}
              <div className="p-4 bg-slate-800/30 flex-1">
                  <div className="text-[10px] uppercase text-slate-500 font-bold mb-2">Monte Carlo Optimal ({ENGINE_VERSION})</div>
                  {renderParams(champion)}
              </div>

              {/* Runner Ups */}
              <div className="p-3 bg-slate-900/40 border-t border-slate-700/50 h-32 overflow-y-auto custom-scrollbar">
                  <div className="text-[10px] text-slate-500 mb-2 text-center">- 次优解 (Trades ≥ 5) -</div>
                  {candidates.slice(1, 6).map((c: any) => (
                      <div key={c.id} className="flex justify-between items-center text-[10px] font-mono mb-1.5 text-slate-400">
                          <span className="truncate w-32" title={c.params.description}>{c.params.description}</span>
                          <span className={c.stats.winRate > 50 ? 'text-rose-400' : 'text-slate-500'}>{c.stats.winRate.toFixed(0)}%</span>
                      </div>
                  ))}
              </div>
          </div>
      );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-md animate-in fade-in">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden">
        
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-700 bg-slate-800">
            <div className="flex items-center gap-4">
                <div className="bg-indigo-600 p-2 rounded-lg text-white shadow-lg shadow-indigo-900/50"><FlaskConical size={24}/></div>
                <div>
                    <h2 className="text-xl font-bold text-white flex items-center gap-2">
                        Quant Lab <span className="text-xs px-2 py-0.5 rounded-full bg-slate-700 text-slate-300 font-mono">{ENGINE_VERSION}</span>
                    </h2>
                    <p className="text-xs text-slate-400 flex items-center gap-2 mt-1">
                        <CalendarClock size={12}/> 
                        范围: 近 9 个月 | 目标: {stockList.length}只 (全局缓存) | 蒙特卡洛引擎
                    </p>
                </div>
            </div>
            <div className="flex items-center gap-4">
                {result && !isRunning && (
                    <div className="flex gap-2">
                        <button 
                            onClick={handleExportReport}
                            className="flex items-center gap-2 px-3 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-xs font-bold transition-all border border-slate-600"
                        >
                            <Download size={14} /> 体检报告
                        </button>
                        <button 
                            onClick={handleExportBestConfig}
                            className="flex items-center gap-2 px-3 py-2 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg text-xs font-bold transition-all border border-emerald-600 shadow-lg"
                        >
                            <Code size={14} /> 导出最优算法
                        </button>
                    </div>
                )}
                {!isRunning && (
                    <button 
                        onClick={runSimulation}
                        className="flex items-center gap-2 px-6 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold transition-all shadow-lg hover:shadow-indigo-500/30"
                    >
                        <Play size={16} /> 随机演练 (Monte Carlo)
                    </button>
                )}
                <button onClick={onClose} className="p-2 hover:bg-slate-700 rounded-full text-slate-400 hover:text-white"><X size={24}/></button>
            </div>
        </div>

        {/* Main Body */}
        <div className="flex-1 flex flex-col overflow-hidden bg-slate-950 relative">
            
            {/* 4 Columns */}
            <div className="flex-1 p-6 grid grid-cols-4 gap-6 overflow-y-auto">
                {result ? (
                    <>
                        <ChampionCard 
                            title="左侧·超跌" 
                            icon={TrendingDown} 
                            candidates={result.diverCandidates}
                            color="text-purple-400"
                            borderColor="border-purple-500/30"
                            bgColor="bg-purple-900/10"
                        />
                        <ChampionCard 
                            title="左侧·回头" 
                            icon={ArrowLeft} 
                            candidates={result.pullbackLCandidates}
                            color="text-blue-400"
                            borderColor="border-blue-500/30"
                            bgColor="bg-blue-900/10"
                        />
                        <ChampionCard 
                            title="右侧·回头" 
                            icon={ArrowRight} 
                            candidates={result.pullbackRCandidates}
                            color="text-cyan-400"
                            borderColor="border-cyan-500/30"
                            bgColor="bg-cyan-900/10"
                        />
                        <ChampionCard 
                            title="压缩·突破" 
                            icon={Zap} 
                            candidates={result.breakoutCandidates}
                            color="text-rose-400"
                            borderColor="border-rose-500/30"
                            bgColor="bg-rose-900/10"
                        />
                    </>
                ) : (
                    <div className="col-span-4 flex flex-col items-center justify-center text-slate-600 h-full">
                        {isRunning ? (
                            <>
                                <Loader2 size={48} className="animate-spin text-indigo-500 mb-4"/>
                                <h3 className="text-xl font-bold text-white mb-2">正在进行蒙特卡洛随机演练 (v9.17)...</h3>
                                <p className="text-sm">并行模拟 6000+ 组参数组合 (ATR Exit Mode) ...</p>
                            </>
                        ) : (
                            <>
                                <FlaskConical size={64} className="mb-4 opacity-20"/>
                                <h3 className="text-lg font-bold">Quant Lab {ENGINE_VERSION} 已就绪</h3>
                                <p className="text-sm">使用当前扫描列表 ({stockList.length}只) 进行全量随机参数挖掘。</p>
                            </>
                        )}
                    </div>
                )}
            </div>

            {/* Logs Area */}
            <div className="h-32 bg-slate-900 border-t border-slate-800 p-3 font-mono text-[10px] text-slate-400 overflow-y-auto custom-scrollbar">
                {logs.map((l, i) => (
                    <div key={i} className="mb-1 pl-2 border-l-2 border-slate-700">{l}</div>
                ))}
            </div>

        </div>
      </div>
    </div>
  );
};

export default BacktestLab;
