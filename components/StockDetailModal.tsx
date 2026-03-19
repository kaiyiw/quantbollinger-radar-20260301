
import React, { useState, useRef, useEffect } from 'react';
import { X, Activity, Bot, Sparkles, Loader2, Send, MessageSquare, Microscope, Trash2, Search, Globe, Zap, RotateCw, DollarSign, Download, Code, ChevronDown, Copy } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { StockResult, SectorInfo } from '../types';
import { startStockChat, chatMessageCache, clearStockChat, runDeepResearch } from '../services/geminiService';
import { getSectorPerformance } from '../services/sectorService';
import type { Chat, Content } from '@google/genai';
import { ENGINE_VERSION, fetchStockHistory, getAlgorithmConfig } from '../services/realStockEngine';
import { MarketStatus } from '../types'; // Import MarketStatus

interface Props {
  isOpen: boolean;
  stock: StockResult | null;
  onClose: () => void;
  onStockUpdate?: (newStock: StockResult) => void; // Callback for refresh
  marketStatus?: MarketStatus | null; // NEW: Receive Board Context
}

// Updated Message Interface to support 'debug' snapshots
interface Message {
    role: 'user' | 'model';
    text: string;
    type?: 'text' | 'debug'; // New: 'debug' for system snapshots
    sources?: any[]; // Grounding sources
}

const StockDetailModal: React.FC<Props> = ({ isOpen, stock, onClose, onStockUpdate, marketStatus }) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isResearching, setIsResearching] = useState(false); 
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [chatSession, setChatSession] = useState<Chat | null>(null);
  const [sectorData, setSectorData] = useState<SectorInfo | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  
  // Ref to track current stock code to prevent race conditions
  const currentStockRef = useRef<string | null>(null);

  // Initialize Chat & Fetch Sector Data
  useEffect(() => {
      if (isOpen && stock) {
          currentStockRef.current = stock.code;
          
          // 1. Restore Chat
          const cachedMsgs = chatMessageCache.get(stock.code);
          if (cachedMsgs && cachedMsgs.length > 0) {
              setMessages(cachedMsgs);
              restoreSession(stock, cachedMsgs);
          } else {
              setMessages([]);
              setChatSession(null);
              setIsTyping(false);
          }
          setInput('');

          // 2. Fetch Realtime Sector Data
          if (stock.industry) {
              getSectorPerformance(stock.industry).then(data => {
                  if (currentStockRef.current === stock.code) {
                      setSectorData(data);
                  }
              });
          } else {
              setSectorData(null);
          }
      }
  }, [isOpen, stock?.code]);

  // Save to cache
  useEffect(() => {
      if (stock && messages.length > 0) {
          chatMessageCache.set(stock.code, messages);
      }
  }, [messages, stock?.code]);

  const scrollToBottom = () => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
      scrollToBottom();
  }, [messages, isTyping, isResearching]);

  const restoreSession = async (stock: StockResult, history: Message[]) => {
      // Filter out 'debug' messages when reconstructing history for Gemini
      const geminiHistory: Content[] = history
          .filter(m => m.type !== 'debug')
          .map(m => ({
              role: m.role,
              parts: [{ text: m.text }]
          }));
          
      try {
          // Pass marketStatus to restore session context if needed (though startStockChat mainly uses it for initial Prompt)
          const { chat } = await startStockChat(stock, geminiHistory, marketStatus || undefined);
          if (currentStockRef.current === stock.code) {
              setChatSession(chat);
          }
      } catch (e) {}
  };

  const handleStartChat = async () => {
      if (!stock) return;
      setIsTyping(true);
      try {
          // Pass marketStatus here
          const { chat, context } = await startStockChat(stock, [], marketStatus || undefined);
          if (currentStockRef.current !== stock.code) return;
          setChatSession(chat);
          
          // Add Snapshot
          setMessages([{ role: 'model', text: context, type: 'debug' }]);

          const result = await chat.sendMessage({ message: "请开始你的战术分析。" });
          if (currentStockRef.current === stock.code) {
              setMessages(prev => [...prev, { role: 'model', text: result.text || "无内容" }]);
          }
      } catch (e: any) {
          if (currentStockRef.current === stock.code) {
              setMessages([{ role: 'model', text: `连接失败: ${e.message}` }]);
          }
      } finally {
          if (currentStockRef.current === stock.code) {
              setIsTyping(false);
          }
      }
  };

  // v10.2: Real-time Refresh with AI Re-eval
  const handleRefresh = async () => {
      if (!stock || isRefreshing) return;
      setIsRefreshing(true);
      try {
          // Get current active config from registry
          const currentConfig = getAlgorithmConfig(); 
          // We need ScanConfig structure, assume defaults for diagnostic refresh
          const scanConfigMock = {
              scanMainBoard: true, scanChiNext: true, scanStar: true,
              excludeST: false, excludeLowVol: false, minPrice: 0,
              enableDiver: true, enablePullbackL: true, enablePullbackR: true, enableBreakout: true
          };
          
          // Use fetchStockHistory with isDiagnostic=true to bypass filters
          const newStock = await fetchStockHistory(
              stock.code, stock.name, 
              (msg) => console.log(msg), 
              true, // isDiagnostic
              new Date().toISOString().split('T')[0], // Today
              scanConfigMock,
              'SHOCK', // Default regime
              0, // Default index change
              stock.flowShares || 0 // Pass flow shares
          );

          if (currentStockRef.current !== stock.code) return;

          if (newStock) {
              if (onStockUpdate) onStockUpdate(newStock);
              
              // Add a system message to chat indicating refresh
              const timeStr = new Date().toLocaleTimeString();
              const updateMsg = `🔄 **[系统] 数据已刷新 (${timeStr})**\n\n现价: ${newStock.price} (${newStock.changePct >= 0 ? '+' : ''}${newStock.changePct.toFixed(2)}%)\n量比: ${newStock.volumeRatio}x\n换手: ${newStock.turnoverRate}%\n\n正在请求 AI 基于最新数据重新研判...`;
              
              setMessages(prev => [...prev, { role: 'model', text: updateMsg }]);
              
              // Re-init session logic if needed, but easier to just prompt existing session with new data
              let currentSession = chatSession;
              if (!currentSession) {
                  const { chat } = await startStockChat(newStock, [], marketStatus || undefined); // Use NEW stock data for fresh session
                  currentSession = chat;
                  setChatSession(currentSession);
              }

              // Send update to AI
              setIsTyping(true);
              const reEvalPrompt = `
              **【系统数据更新】**
              最新时间: ${timeStr}
              股价最新报价: ${newStock.price} (涨跌幅: ${newStock.changePct.toFixed(2)}%)
              最新量比: ${newStock.volumeRatio} (预测全天量能)
              最新换手率: ${newStock.turnoverRate}%
              最新指标状态:
              - MACD Hist: ${newStock.macd_hist.toFixed(3)}
              - RSI(6): ${newStock.rsi.toFixed(1)}
              - Bias: ${newStock.bias.toFixed(1)}%

              请基于上述最新的盘中动态数据，修正或维持你之前的判断。
              1. 量能是否符合预期？
              2. 指标是否出现恶化或好转？
              3. 短线建议是持有还是调整？
              `;

              // Record Snapshot
              setMessages(prev => [...prev, { role: 'model', text: reEvalPrompt, type: 'debug' }]);

              try {
                  const result = await currentSession.sendMessage({ message: reEvalPrompt });
                  if (currentStockRef.current === stock.code) {
                      setMessages(prev => [...prev, { role: 'model', text: result.text || "分析中..." }]);
                  }
              } catch (e: any) {
                   if (currentStockRef.current === stock.code) {
                       setMessages(prev => [...prev, { role: 'model', text: `AI重判失败: ${e.message}` }]);
                   }
              } finally {
                  if (currentStockRef.current === stock.code) {
                      setIsTyping(false);
                  }
              }

          } else {
              setMessages(prev => [...prev, { role: 'model', text: "⚠️ 刷新失败：无法获取最新数据。" }]);
          }
      } catch (e: any) {
          if (currentStockRef.current === stock.code) {
              setMessages(prev => [...prev, { role: 'model', text: `刷新错误: ${e.message}` }]);
          }
      } finally {
          if (currentStockRef.current === stock.code) {
              setIsRefreshing(false);
          }
      }
  };

  // v10.2: Smart Exit Analysis
  const handleSellAnalysis = async () => {
      if (!stock || isTyping) return;
      setIsTyping(true);
      
      const today = new Date().toISOString().split('T')[0];
      const isHistorical = stock.scanDate !== today;
      const contextPrefix = isHistorical 
          ? `⚠️ **[回测模式]** 注意：以下分析基于历史数据 (${stock.scanDate})，仅供复盘验证。`
          : `✅ **[实时模式]** 分析基于最新行情 (${today})。`;

      let volumeDesc = `今日量比 ${stock.volumeRatio}`;
      if (stock.projectedVolume && !isHistorical) {
          volumeDesc = `当前成交量 ${(stock.volume/10000).toFixed(0)}万，**全天预测成交量约为 ${(stock.projectedVolume/10000).toFixed(0)}万**。请务必使用这个预测量来判断是放量还是缩量！`;
      }

      const prompt = `
      **【卖出/止盈专项分析】**
      **数据时间点**: ${stock.scanDate} (${isHistorical ? '历史回溯' : '实时'})
      当前股价: ${stock.price} (涨跌: ${stock.changePct.toFixed(2)}%)
      当前换手率: ${stock.turnoverRate}%
      
      请基于该时间点的各项指标（ATR=${stock.atr.toFixed(2)}, Bias=${stock.bias.toFixed(2)}%, RSI=${stock.rsi.toFixed(1)}），帮我制定一个**科学的离场计划**。
      
      **请重点分析以下几点**:
      1. **趋势状态**: 股价是否跌破了 MA5 或 MA10？上涨动能是否衰竭（如顶背离）？
      2. **ATR 吊灯止盈**: 计算一个基于 ATR 的移动止盈位（例如: 最高价 - 3xATR）。
      3. **乖离率警报**: 当前 Bias 是否处于极度超买区（>15%）？
      4. **量价配合**: ${volumeDesc}。换手率是否过高(>20%)导致筹码松动？
      
      **结论要求**: 
      请直接告诉我：在 **${stock.scanDate}** 这个时刻，是 **建议持有** 还是 **建议止盈/减仓**？并给出具体的**防守价位**。
      请不要使用模棱两可的废话，像一个果断的交易员一样回答。
      `;

      setMessages(prev => [
          ...prev, 
          { role: 'user', text: "💰 启动卖出/止盈分析..." },
          { role: 'model', text: prompt, type: 'debug' }
      ]);

      try {
          let currentSession = chatSession;
          if (!currentSession) {
             const { chat } = await startStockChat(stock, [], marketStatus || undefined);
             currentSession = chat;
             if (currentStockRef.current === stock.code) setChatSession(currentSession);
          }
          if (currentStockRef.current !== stock.code) return;
          const result = await currentSession.sendMessage({ message: prompt });
          if (currentStockRef.current === stock.code) {
              setMessages(prev => [...prev, { role: 'model', text: `${contextPrefix}\n\n${result.text}` }]);
          }
      } catch (e: any) {
          if (currentStockRef.current === stock.code) {
              setMessages(prev => [...prev, { role: 'model', text: `分析失败: ${e.message}` }]);
          }
      } finally {
          if (currentStockRef.current === stock.code) setIsTyping(false);
      }
  };

  const handleSectorLens = async () => {
      if (!stock || isResearching) return;
      setIsResearching(true);
      
      let prompt = `启动板块透视分析...`;
      if (sectorData) {
          const alpha = stock.changePct - sectorData.changePct;
          prompt = `
          **板块透视数据**:
          - 板块名称: ${sectorData.name}
          - 板块今日涨幅: ${sectorData.changePct.toFixed(2)}%
          - 领涨龙头: ${sectorData.leadStockName} (${sectorData.leadStockChange.toFixed(2)}%)
          - 当前个股涨幅: ${stock.changePct.toFixed(2)}%
          - 相对强弱 (Alpha): ${alpha.toFixed(2)}%
          
          请基于以上数据，分析该股在板块中的地位（是领涨、跟风还是掉队？）。如果我是短线交易者，应该切换到龙一还是坚守该股？请给出犀利的判断。
          `;
      } else {
          prompt = `未能获取到【${stock.industry}】板块的实时排行数据。请基于个股技术形态，推演其与行业可能的关系。`;
      }

      setMessages(prev => [
          ...prev, 
          { role: 'user', text: "🔮 启动板块透视 (Sector Lens)..." },
          { role: 'model', text: prompt, type: 'debug' }
      ]);

      try {
          let currentSession = chatSession;
          if (!currentSession) {
             const { chat } = await startStockChat(stock, [], marketStatus || undefined);
             currentSession = chat;
             if (currentStockRef.current === stock.code) setChatSession(currentSession);
          }
          if (currentStockRef.current !== stock.code) return;
          const result = await currentSession.sendMessage({ message: prompt });
          if (currentStockRef.current === stock.code) {
              setMessages(prev => [...prev, { role: 'model', text: result.text || "分析失败" }]);
          }
      } catch (e: any) {
          if (currentStockRef.current === stock.code) {
              setMessages(prev => [...prev, { role: 'model', text: `透视失败: ${e.message}` }]);
          }
      } finally {
          if (currentStockRef.current === stock.code) setIsResearching(false);
      }
  };

  const handleClearHistory = () => {
      if (stock) {
          clearStockChat(stock.code);
          setMessages([]);
          setChatSession(null);
      }
  };

  const handleExportChat = () => {
      if (!stock || messages.length === 0) return;
      const content = messages.filter(m => m.type !== 'debug').map(m => `**${m.role === 'user' ? 'Me' : 'AI'}**: ${m.text}`).join('\n\n');
      const blob = new Blob([content], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${stock.name}_${stock.code}_Dialog_${new Date().toISOString().slice(0,10)}.md`;
      a.click();
      URL.revokeObjectURL(url);
  };

  const handleSendMessage = async () => {
      if (!input.trim() || !stock) return;
      const userMsg = input.trim();
      setMessages(prev => [...prev, { role: 'user', text: userMsg }]);
      setInput('');
      setIsTyping(true);

      try {
          let currentSession = chatSession;
          if (!currentSession) {
             // Only include non-debug messages in init history
             const geminiHistory: Content[] = messages
                 .filter(m => m.type !== 'debug')
                 .map(m => ({
                     role: m.role, parts: [{ text: m.text }]
                 }));
             // Pass marketStatus
             const { chat } = await startStockChat(stock, geminiHistory, marketStatus || undefined);
             currentSession = chat;
             if (currentStockRef.current === stock.code) setChatSession(currentSession);
          }
          if (currentStockRef.current !== stock.code) return;
          const result = await currentSession.sendMessage({ message: userMsg });
          if (currentStockRef.current === stock.code) {
              setMessages(prev => [...prev, { role: 'model', text: result.text || "无内容" }]);
          }
      } catch (e: any) {
          if (currentStockRef.current === stock.code) {
              setMessages(prev => [...prev, { role: 'model', text: `发送失败: ${e.message}` }]);
          }
      } finally {
          if (currentStockRef.current === stock.code) setIsTyping(false);
      }
  };

  if (!isOpen || !stock) return null;

  const alpha = sectorData ? stock.changePct - sectorData.changePct : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-4xl flex flex-col h-[90vh] overflow-hidden">
        
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-700 bg-slate-800/80 shrink-0">
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-2xl font-bold text-white tracking-tight">{stock.name}</h2>
              <span className="font-mono text-slate-400 bg-slate-900 px-2 py-0.5 rounded text-sm">{stock.code}</span>
              <button 
                onClick={handleRefresh} 
                disabled={isRefreshing || isTyping}
                className="flex items-center gap-1 text-[10px] bg-slate-700 hover:bg-slate-600 text-white px-2 py-1 rounded transition-all disabled:opacity-50"
                title="刷新实时行情并AI重判"
              >
                <RotateCw size={12} className={isRefreshing ? "animate-spin" : ""} />
                刷新&AI研判
              </button>
              <span className={`px-2 py-0.5 text-xs font-bold rounded border ${
                 stock.strategyType === 'DIVER' ? 'text-purple-300 border-purple-800 bg-purple-900/50' : 
                 (stock.strategyType === 'PULLBACK_L' || stock.strategyType === 'PULLBACK_R') ? 'text-blue-300 border-blue-800 bg-blue-900/50' : 
                 stock.strategyType === 'BREAKOUT' ? 'text-rose-300 border-rose-800 bg-rose-900/50' :
                 'text-slate-500 border-slate-700 bg-slate-800'
              }`}>
                {stock.actionAdvice}
              </span>
            </div>
            {/* Sector & Alpha Info */}
            <div className="flex items-center gap-4 mt-2 text-xs font-mono">
                {sectorData ? (
                    <>
                        <span className="text-slate-300 flex items-center gap-1">
                            🏢 {sectorData.name}: <span className={sectorData.changePct > 0 ? "text-rose-400" : "text-emerald-400"}>{sectorData.changePct > 0 ? '+' : ''}{sectorData.changePct.toFixed(2)}%</span>
                        </span>
                        <span className="text-slate-400">|</span>
                        <span className="flex items-center gap-1">
                            ⚡ Alpha: 
                            <span className={`font-bold ${alpha > 0 ? "text-rose-400" : "text-emerald-400"}`}>
                                {alpha > 0 ? '+' : ''}{alpha.toFixed(2)}%
                            </span>
                            <span className="text-slate-500">({alpha > 0 ? '领涨' : '跟风'})</span>
                        </span>
                    </>
                ) : (
                    <span className="text-slate-500">行业: {stock.industry} (数据 N/A)</span>
                )}
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-700 rounded-full text-slate-400 hover:text-white transition-colors">
            <X size={24} />
          </button>
        </div>

        <div className="flex flex-1 overflow-hidden">
            {/* Left Column: Facts & Diagnostics */}
            <div className="w-1/3 border-r border-slate-700/50 overflow-y-auto custom-scrollbar p-5 bg-slate-900/50">
                 {/* Quant Facts */}
                <section className="mb-6">
                    <h3 className="text-xs font-bold text-indigo-400 uppercase tracking-wider mb-3 flex items-center gap-2">
                    <Activity size={14} /> 量化事实 ({ENGINE_VERSION})
                    </h3>
                    
                    {/* Tags */}
                    <div className="flex flex-wrap gap-2 mb-4">
                        {stock.tags.length > 0 ? stock.tags.map(tag => (
                            <span key={tag} className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-800 text-slate-300 border border-slate-600">
                            {tag}
                            </span>
                        )) : <span className="text-slate-500 text-xs italic">无明显K线特征</span>}
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-center mb-4">
                        <div className="bg-slate-800 p-2 rounded border border-slate-700">
                            <div className="text-[10px] text-slate-400">Vol Ratio</div>
                            <div className={`text-base font-bold font-mono ${stock.volumeRatio < 0.6 ? 'text-emerald-400' : 'text-white'}`}>{stock.volumeRatio}</div>
                        </div>
                        <div className="bg-slate-800 p-2 rounded border border-slate-700">
                            <div className="text-[10px] text-slate-400">Turnover</div>
                            <div className={`text-base font-bold font-mono ${stock.turnoverRate && stock.turnoverRate > 10 ? 'text-rose-400' : 'text-emerald-300'}`}>
                                {stock.turnoverRate ? stock.turnoverRate + '%' : '-'}
                            </div>
                        </div>
                        <div className="bg-slate-800 p-2 rounded border border-slate-700">
                            <div className="text-[10px] text-slate-400">Bias (24)</div>
                            <div className={`text-base font-bold font-mono ${stock.bias<-12?'text-emerald-400':'text-white'}`}>{stock.bias}%</div>
                        </div>
                        <div className="bg-slate-800 p-2 rounded border border-slate-700">
                            <div className="text-[10px] text-slate-400">RSI (6)</div>
                            <div className={`text-base font-bold font-mono ${stock.rsi<20?'text-rose-400':'text-white'}`}>{stock.rsi}</div>
                        </div>
                    </div>

                    <div className="bg-slate-800/50 p-3 rounded border border-slate-700/50 text-xs text-slate-300 leading-relaxed">
                        <span className="text-slate-500 font-bold mr-1">逻辑:</span>
                        {stock.adviceReason}
                    </div>
                </section>

                {/* Diagnostic Traceability */}
                {stock.diagnostic && (
                    <section className="animate-in fade-in slide-in-from-bottom-2 duration-500">
                        <div className="h-px bg-slate-700/50 w-full mb-4"></div>
                        <h3 className="text-xs font-bold text-emerald-400 uppercase tracking-wider mb-3 flex items-center gap-2">
                             <Microscope size={14} /> 计算回溯 (Traceability)
                        </h3>
                        <div className="space-y-2 text-xs font-mono">
                            {stock.diagnostic.impulseHigh && (
                                <div className="flex justify-between items-center p-2 bg-slate-800/30 rounded border border-slate-700/30">
                                    <span className="text-slate-400">波段高点</span>
                                    <div className="text-right">
                                        <div className="text-rose-300">{stock.diagnostic.impulseHigh.price.toFixed(2)}</div>
                                        <div className="text-[10px] text-slate-500">{stock.diagnostic.impulseHigh.date} (-{stock.diagnostic.impulseHigh.daysAgo}天)</div>
                                    </div>
                                </div>
                            )}
                            {stock.diagnostic.impulseLow && (
                                <div className="flex justify-between items-center p-2 bg-slate-800/30 rounded border border-slate-700/30">
                                    <span className="text-slate-400">波段起涨</span>
                                    <div className="text-right">
                                        <div className="text-emerald-300">{stock.diagnostic.impulseLow.price.toFixed(2)}</div>
                                        <div className="text-[10px] text-slate-500">{stock.diagnostic.impulseLow.date} (-{stock.diagnostic.impulseLow.daysAgo}天)</div>
                                    </div>
                                </div>
                            )}
                            {stock.diagnostic.platformHigh && (
                                <div className="flex justify-between items-center p-2 bg-slate-800/30 rounded border border-slate-700/30">
                                    <span className="text-slate-400">平台突破价</span>
                                    <div className="text-right">
                                        <div className="text-amber-300">{stock.diagnostic.platformHigh.price.toFixed(2)}</div>
                                        <div className="text-[10px] text-slate-500">前高: {stock.diagnostic.platformHigh.date}</div>
                                    </div>
                                </div>
                            )}
                            {stock.diagnostic.retraceRatio && (
                                <div className="flex justify-between items-center p-2 bg-slate-800/30 rounded border border-slate-700/30">
                                    <span className="text-slate-400">黄金分割回撤</span>
                                    <div className="text-right font-bold text-blue-300">
                                        {(stock.diagnostic.retraceRatio * 100).toFixed(1)}%
                                    </div>
                                </div>
                            )}
                            <div className="flex justify-between items-center p-2 bg-slate-800/30 rounded border border-slate-700/30">
                                <span className="text-slate-400">触发计算日</span>
                                <div className="text-slate-300">{stock.diagnostic.triggerDate}</div>
                            </div>
                        </div>
                    </section>
                )}
            </div>

            {/* Right Column: AI Chat */}
            <div className="w-2/3 flex flex-col bg-slate-900">
                 <div className="p-3 border-b border-slate-700 bg-slate-800/50 flex justify-between items-center">
                    <h3 className="text-sm font-bold text-amber-400 uppercase tracking-wider flex items-center gap-2">
                        <Bot size={16} /> 操盘手对话
                    </h3>
                    <div className="flex gap-2">
                        {messages.length > 0 && (
                            <>
                                <button onClick={handleExportChat} className="text-[10px] flex items-center gap-1 text-slate-300 hover:text-white transition-colors bg-slate-800 px-2 py-1 rounded border border-slate-700 hover:bg-slate-700" title="导出对话">
                                    <Download size={12} /> 导出
                                </button>
                                <button onClick={handleClearHistory} className="text-[10px] flex items-center gap-1 text-slate-500 hover:text-rose-400 transition-colors bg-slate-800 px-2 py-1 rounded border border-slate-700" title="清空历史">
                                    <Trash2 size={12} /> 清空
                                </button>
                            </>
                        )}
                        <button 
                            onClick={handleSellAnalysis}
                            disabled={isResearching || isTyping}
                            className={`text-[10px] flex items-center gap-1 px-3 py-1 rounded font-bold border transition-all ${
                                isResearching 
                                ? 'bg-amber-900/50 border-amber-500 text-amber-300 animate-pulse cursor-wait' 
                                : 'bg-amber-600 hover:bg-amber-500 text-white border-amber-500 shadow-md shadow-amber-900/30'
                            }`}
                        >
                            <DollarSign size={12}/> 卖出分析
                        </button>
                        <button 
                            onClick={handleSectorLens} 
                            disabled={isResearching || isTyping}
                            className={`text-[10px] flex items-center gap-1 px-3 py-1 rounded font-bold border transition-all ${
                                isResearching 
                                ? 'bg-indigo-900/50 border-indigo-500 text-indigo-300 animate-pulse cursor-wait' 
                                : 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-500 shadow-md shadow-indigo-900/30'
                            }`}
                        >
                            {isResearching ? <Loader2 size={12} className="animate-spin"/> : <Zap size={12}/>}
                            板块透视
                        </button>
                    </div>
                 </div>

                 {/* Chat Area */}
                 <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-4">
                     {messages.length === 0 && !isTyping && !isResearching ? (
                         <div className="h-full flex flex-col items-center justify-center text-slate-500 space-y-4 opacity-70">
                             <div className="bg-slate-800 p-4 rounded-full"><Sparkles size={32} className="text-indigo-500" /></div>
                             <p>点击下方按钮，开始与 AI 游资专家对话</p>
                             <div className="flex gap-4">
                                <button 
                                    onClick={handleStartChat}
                                    className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-sm font-bold border border-slate-600 transition-all flex items-center gap-2"
                                >
                                    <MessageSquare size={16} /> 战术分析
                                </button>
                                <button 
                                    onClick={handleSellAnalysis}
                                    className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-sm font-bold shadow-lg shadow-amber-900/50 transition-all flex items-center gap-2"
                                >
                                    <DollarSign size={16} /> 卖出/止盈
                                </button>
                             </div>
                         </div>
                     ) : (
                         messages.map((msg, i) => (
                             <div key={i} className={`flex flex-col gap-1 ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                                 
                                 {/* DEBUG SNAPSHOT RENDERING */}
                                 {msg.type === 'debug' ? (
                                     <div className="w-full my-2">
                                        <details className="group bg-slate-950 border border-slate-800 rounded-lg overflow-hidden">
                                            <summary className="flex items-center justify-between p-2 cursor-pointer bg-slate-900/50 hover:bg-slate-800 transition-colors text-xs text-slate-500 font-mono select-none">
                                                <div className="flex items-center gap-2">
                                                    <Code size={12} />
                                                    <span>📜 系统数据快照 (点击展开)</span>
                                                </div>
                                                <span className="group-open:rotate-180 transition-transform"><ChevronDown size={12}/></span>
                                            </summary>
                                            <div className="relative p-3 border-t border-slate-800/50">
                                                <button 
                                                    onClick={() => navigator.clipboard.writeText(msg.text)} 
                                                    className="absolute top-2 right-2 p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded transition-colors border border-slate-700"
                                                    title="复制完整快照"
                                                >
                                                    <Copy size={12} />
                                                </button>
                                                <pre className="text-[10px] leading-relaxed font-mono text-slate-400 whitespace-pre-wrap break-all custom-scrollbar max-h-96 overflow-y-auto">
                                                    {msg.text}
                                                </pre>
                                            </div>
                                        </details>
                                     </div>
                                 ) : (
                                     /* NORMAL CHAT BUBBLE */
                                     <div className={`max-w-[85%] rounded-xl p-4 text-sm leading-relaxed shadow-md ${
                                         msg.role === 'user' 
                                         ? 'bg-indigo-600 text-white rounded-tr-none' 
                                         : 'bg-slate-800 border border-slate-700 text-slate-200 rounded-tl-none'
                                     }`}>
                                         {msg.role === 'model' ? (
                                             <div className="prose prose-invert prose-sm max-w-none">
                                                <ReactMarkdown>{msg.text}</ReactMarkdown>
                                             </div>
                                         ) : (
                                             msg.text
                                         )}
                                     </div>
                                 )}
                             </div>
                         ))
                     )}
                     
                     {(isTyping || isResearching) && (
                         <div className="flex justify-start">
                             <div className="bg-slate-800 border border-slate-700 rounded-xl rounded-tl-none p-4 flex items-center gap-2 text-slate-400 text-sm">
                                 <Loader2 size={16} className="animate-spin text-indigo-500" />
                                 <span className="animate-pulse">{isResearching ? "正在穿透数据..." : "对方正在输入..."}</span>
                             </div>
                         </div>
                     )}
                     <div ref={messagesEndRef} />
                 </div>

                 {/* Input Area */}
                 <div className="p-4 bg-slate-800 border-t border-slate-700">
                    <div className="relative">
                        <input
                            type="text"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && !isTyping && !isResearching && handleSendMessage()}
                            placeholder={messages.length === 0 ? "请先选择上方功能..." : "追问专家..."}
                            disabled={messages.length === 0 || isTyping || isResearching}
                            className="w-full bg-slate-900 border border-slate-600 rounded-lg pl-4 pr-12 py-3 text-sm text-white focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                        />
                        <button 
                            onClick={handleSendMessage}
                            disabled={!input.trim() || messages.length === 0 || isTyping || isResearching}
                            className="absolute right-2 top-2 p-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-md disabled:opacity-50 disabled:bg-slate-700 transition-colors"
                        >
                            <Send size={16} />
                        </button>
                    </div>
                 </div>
            </div>
        </div>
      </div>
    </div>
  );
};

export default StockDetailModal;
