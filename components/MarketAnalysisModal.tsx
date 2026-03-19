
import React, { useState, useEffect, useRef } from 'react';
import { X, RefreshCw, Activity, Bot, Send, Sparkles, Loader2, Download, Code, ChevronDown, Copy, Play } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import type { Chat } from '@google/genai';
import { startMarketChat } from '../services/geminiService';
import { getMarketAnalysisPrompt } from '../services/marketService';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  scanDate: string; // Passed from parent
  marketCounts: { up: number, down: number, flat: number } | null; // NEW: Breadth data
}

interface Message {
    role: 'user' | 'model';
    text: string;
    type?: 'text' | 'debug'; // Added support for debug snapshots
}

const MarketAnalysisModal: React.FC<Props> = ({ isOpen, onClose, scanDate, marketCounts }) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [chatSession, setChatSession] = useState<Chat | null>(null);
  const [input, setInput] = useState('');
  const [currentAnalysisDate, setCurrentAnalysisDate] = useState<string>(scanDate);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const initAnalysis = async (date: string, isRefresh: boolean = false) => {
      setIsLoading(true);
      if (!isRefresh) setMessages([]); // Clear only on initial load
      
      try {
          const prompt = await getMarketAnalysisPrompt(date, marketCounts || undefined);
          
          let chat: Chat;
          if (isRefresh && chatSession) {
              chat = chatSession;
              // If refreshing, we keep history but inject new system context via a user message with prompt
              // A bit of a hack, but works for conversational continuity
              const updateMsg = `🔄 **系统指令**: 数据源已切换至 [${date}]。请忽略之前的历史数据，基于最新的数据（见下文）重新进行盘面推演。\n\n${prompt}`;
              
              // Record Snapshot of Refresh Data
              setMessages(prev => [...prev, { role: 'model', text: updateMsg, type: 'debug' }]);
              
              const result = await chat.sendMessage({ message: updateMsg });
              setMessages(prev => [...prev, { role: 'user', text: "🔄 刷新实时数据..." }, { role: 'model', text: result.text || "数据已更新。" }]);
          } else {
              // Initial Load
              const { chat: newChat, context } = await startMarketChat();
              chat = newChat;
              setChatSession(chat);
              
              // Record System Context Snapshot
              setMessages(prev => [...prev, { role: 'model', text: context, type: 'debug' }]);
              
              // Record Initial Data Prompt Snapshot
              setMessages(prev => [...prev, { role: 'model', text: prompt, type: 'debug' }]);

              const result = await chat.sendMessage({ message: prompt });
              setMessages(prev => [...prev, { role: 'model', text: result.text || "无法生成大盘分析报告。" }]);
          }
          
          setCurrentAnalysisDate(date);
      } catch (e: any) {
          setMessages(prev => [...prev, { role: 'model', text: `❌ 分析生成失败: ${e.message}` }]);
      } finally {
          setIsLoading(false);
      }
  };

  // Requirement: Do NOT auto-start. Only reset state if date differs.
  useEffect(() => {
      if (isOpen && scanDate !== currentAnalysisDate) {
          setMessages([]);
          setChatSession(null);
          setCurrentAnalysisDate(scanDate);
          // Removed auto-init call
      }
  }, [isOpen, scanDate, currentAnalysisDate]);

  useEffect(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const handleRefresh = () => {
      // Manual trigger for refresh
      const today = new Date().toISOString().split('T')[0];
      initAnalysis(today, true);
  };

  const handleStart = () => {
      // Manual trigger for initial analysis
      initAnalysis(currentAnalysisDate, false);
  };

  const handleExportChat = () => {
      if (messages.length === 0) return;
      const content = messages.filter(m => m.type !== 'debug').map(m => `**${m.role === 'user' ? 'Me' : 'AI'}**: ${m.text}`).join('\n\n');
      const blob = new Blob([content], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Market_Analysis_${currentAnalysisDate}.md`;
      a.click();
      URL.revokeObjectURL(url);
  };

  const handleSendMessage = async () => {
      if (!input.trim() || !chatSession) return;
      const userMsg = input.trim();
      setMessages(prev => [...prev, { role: 'user', text: userMsg }]);
      setInput('');
      setIsLoading(true);

      try {
          const result = await chatSession.sendMessage({ message: userMsg });
          setMessages(prev => [...prev, { role: 'model', text: result.text || "无内容" }]);
      } catch (e: any) {
          setMessages(prev => [...prev, { role: 'model', text: `发送失败: ${e.message}` }]);
      } finally {
          setIsLoading(false);
      }
  };

  if (!isOpen) return null;

  const isHistorical = currentAnalysisDate !== new Date().toISOString().split('T')[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-5xl flex flex-col h-[85vh] overflow-hidden">
        
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-700 bg-slate-800/80 shrink-0">
          <div className="flex items-center gap-3">
            <Activity size={24} className={isHistorical ? "text-amber-400" : "text-emerald-400"} />
            <div>
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    大盘深度推演 (AI Macro Cockpit)
                    {isHistorical && <span className="text-xs bg-amber-900/50 text-amber-300 px-2 py-0.5 rounded border border-amber-700">回溯模式: {currentAnalysisDate}</span>}
                    {!isHistorical && <span className="text-xs bg-emerald-900/50 text-emerald-300 px-2 py-0.5 rounded border border-emerald-700">实时模式</span>}
                </h2>
                <div className="text-xs text-slate-400">基于近20日K线、成交量及板块热力图的宏观量化复盘</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
              {messages.length > 0 && (
                  <button onClick={handleExportChat} className="text-[10px] flex items-center gap-1 text-slate-300 hover:text-white transition-colors bg-slate-800 px-2 py-1.5 rounded border border-slate-700 hover:bg-slate-700" title="导出对话">
                      <Download size={14} /> 导出
                  </button>
              )}
              {/* Only show refresh if chat is active */}
              {messages.length > 0 && (
                  <button 
                    onClick={handleRefresh} 
                    disabled={isLoading}
                    className="flex items-center gap-2 px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-sm font-bold transition-colors disabled:opacity-50 border border-slate-600"
                  >
                    <RefreshCw size={16} className={isLoading ? "animate-spin" : ""} />
                    实时数据刷新
                  </button>
              )}
              <button onClick={onClose} className="p-2 hover:bg-slate-700 rounded-full text-slate-400 hover:text-white transition-colors">
                <X size={24} />
              </button>
          </div>
        </div>

        {/* Chat Content */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-6 bg-slate-950">
            {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center space-y-6">
                    <div className="bg-slate-900 p-6 rounded-full border-2 border-dashed border-slate-700">
                        <Bot size={48} className="text-slate-500" />
                    </div>
                    <div className="text-center max-w-md space-y-2">
                        <h3 className="text-lg font-bold text-white">准备就绪</h3>
                        <p className="text-slate-400 text-sm">
                            点击下方按钮，AI 策略师将读取 
                            <span className="text-indigo-400 font-mono mx-1">{currentAnalysisDate}</span> 
                            的市场全景数据（K线、情绪、板块），为您进行深度复盘推演。
                        </p>
                    </div>
                    <button 
                        onClick={handleStart}
                        disabled={isLoading}
                        className="flex items-center gap-2 px-8 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-bold text-lg shadow-lg hover:shadow-indigo-500/30 transition-all transform hover:scale-105"
                    >
                        {isLoading ? <Loader2 size={20} className="animate-spin"/> : <Play size={20} fill="currentColor"/>}
                        开始推演
                    </button>
                </div>
            ) : (
                <div className="space-y-6 max-w-4xl mx-auto">
                    {messages.map((msg, i) => (
                        <div key={i} className={`flex flex-col gap-1 ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                            {msg.type === 'debug' ? (
                                /* DEBUG SNAPSHOT RENDERING */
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
                                /* NORMAL CHAT */
                                <>
                                    <div className={`flex items-center gap-2 text-xs text-slate-500 mb-1 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                                        {msg.role === 'user' ? 'Me' : 'AI 策略师'}
                                    </div>
                                    <div className={`max-w-[90%] rounded-xl p-4 text-sm leading-relaxed shadow-md ${
                                        msg.role === 'user' 
                                        ? 'bg-indigo-600 text-white rounded-tr-none' 
                                        : 'bg-slate-800 border border-slate-700 text-slate-200 rounded-tl-none'
                                    }`}>
                                        <div className="prose prose-invert prose-sm max-w-none">
                                            <ReactMarkdown>{msg.text}</ReactMarkdown>
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    ))}
                    {isLoading && (
                         <div className="flex justify-start">
                             <div className="bg-slate-800 border border-slate-700 rounded-xl rounded-tl-none p-4 flex items-center gap-2 text-slate-400 text-sm">
                                 <Loader2 size={16} className="animate-spin text-indigo-500" />
                                 <span className="animate-pulse">思考中...</span>
                             </div>
                         </div>
                    )}
                    <div ref={messagesEndRef} />
                </div>
            )}
        </div>

        {/* Input Area */}
        <div className="p-4 bg-slate-800 border-t border-slate-700">
            <div className="relative max-w-4xl mx-auto">
                <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && !isLoading && handleSendMessage()}
                    placeholder={messages.length === 0 ? "请先点击开始推演..." : "向 AI 策略师追问 (例如：明天支撑位在哪里？)..."}
                    disabled={isLoading || messages.length === 0}
                    className="w-full bg-slate-900 border border-slate-600 rounded-lg pl-4 pr-12 py-3 text-sm text-white focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                />
                <button 
                    onClick={handleSendMessage}
                    disabled={!input.trim() || isLoading || messages.length === 0}
                    className="absolute right-2 top-2 p-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-md disabled:opacity-50 disabled:bg-slate-700 transition-colors"
                >
                    <Send size={16} />
                </button>
            </div>
        </div>
      </div>
    </div>
  );
};

export default MarketAnalysisModal;
