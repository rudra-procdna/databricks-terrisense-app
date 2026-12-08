'use client';

import { useState, useRef, useEffect } from 'react';
import { MessageCircle, X, Send, Loader2, Bot, User, ChevronDown, Sparkles } from 'lucide-react';

interface ChangeApplied {
  type: string;
  field?: string;
  product?: string;
  decile?: number;
  old_value?: any;
  new_value?: any;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  changes?: ChangeApplied[];
  isError?: boolean;
}

interface Props {
  sessionId: string;
  onResult: (data: any) => void;
  currentAssumptions?: any;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

function FormattedMessage({ text, isError }: { text: string; isError?: boolean }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        let trimmed = line.trim();
        if (!trimmed) {
          return <div key={i} className="h-2" />;
        }

        const isBullet = trimmed.startsWith('•') || trimmed.startsWith('-') || trimmed.startsWith('*');
        if (isBullet) {
          trimmed = trimmed.replace(/^[•\-*]\s*/, '');
        }

        const parts = [];
        const boldRegex = /\*\*(.*?)\*\*/g;
        let match;
        let lastIndex = 0;

        while ((match = boldRegex.exec(trimmed)) !== null) {
          if (match.index > lastIndex) {
            parts.push(trimmed.substring(lastIndex, match.index));
          }
          parts.push(
            <strong key={match.index} className={`font-semibold ${isError ? 'text-red-950' : 'text-slate-900'}`}>
              {match[1]}
            </strong>
          );
          lastIndex = boldRegex.lastIndex;
        }

        if (lastIndex < trimmed.length) {
          parts.push(trimmed.substring(lastIndex));
        }

        const content = parts.length > 0 ? parts : trimmed;

        if (isBullet) {
          return (
            <div key={i} className="flex items-start gap-1.5 pl-1.5">
              <span className={`${isError ? 'text-red-500' : 'text-blue-500'} mt-1.5 shrink-0 text-[8px]`}>•</span>
              <span className={`text-sm ${isError ? 'text-red-700' : 'text-slate-700'} leading-relaxed`}>{content}</span>
            </div>
          );
        }

        return (
          <p key={i} className={`text-sm ${isError ? 'text-red-700' : 'text-slate-700'} leading-relaxed`}>
            {content}
          </p>
        );
      })}
    </div>
  );
}

export default function ChatPanel({ sessionId, onResult, currentAssumptions }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Reset chat history when a brand new sessionId is loaded (e.g. fresh calculation)
  useEffect(() => {
    setMessages([]);
  }, [sessionId]);

  // Focus input and scroll to bottom when panel opens
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        inputRef.current?.focus();
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
      }, 100);
    }
  }, [isOpen]);

  const formatFieldName = (field: string): string => {
    return field
      .replace(/_/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase());
  };

  const formatValue = (value: any, field?: string): string => {
    if (value === null || value === undefined) return 'None';
    if (typeof value === 'number') {
      if (field && (field.includes('roi') || field.includes('gtn') || field.includes('annual_sf'))) {
        return `${(value * 100).toFixed(0)}%`;
      }
      if (field && field.includes('cost') || field?.includes('revenue')) {
        return `$${value.toLocaleString()}`;
      }
      return value.toLocaleString();
    }
    return String(value);
  };

  const sendPrompt = async () => {
    if (!prompt.trim() || loading) return;

    const userMessage = prompt.trim();
    setPrompt('');
    if (inputRef.current) {
      inputRef.current.value = '';
    }

    setMessages(prev => [
      ...prev,
      { role: 'user', text: userMessage }
    ]);

    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: sessionId,
          prompt: userMessage,
          current_assumptions: currentAssumptions,
        }),
      });

      const data = await response.json();

      if (data.success) {
        // Update results in parent if recalculation occurred
        if (data.summary || data.kpis) {
          onResult(data);
        }

        setMessages(prev => [
          ...prev,
          {
            role: 'assistant',
            text: data.message || 'Done.',
            changes: data.changes_applied || [],
          }
        ]);
      } else {
        setMessages(prev => [
          ...prev,
          {
            role: 'assistant',
            text: data.message || data.error || 'Something went wrong.',
            isError: true,
          }
        ]);
      }
    } catch (err) {
      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          text: 'Failed to connect to the server. Please check if the backend is running.',
          isError: true,
        }
      ]);
      console.error(err);
    }

    setLoading(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendPrompt();
    }
  };

  // Floating button (closed state)
  if (!isOpen) {
    return (
      <button
        id="chat-toggle-btn"
        onClick={() => setIsOpen(true)}
        className="
          fixed bottom-6 right-6 w-14 h-14
          rounded-full shadow-xl z-50
          flex items-center justify-center
          bg-gradient-to-br from-blue-600 to-indigo-700
          text-white
          hover:from-blue-700 hover:to-indigo-800
          hover:shadow-2xl hover:scale-105
          transition-all duration-200
          animate-in fade-in zoom-in duration-300
        "
        title="Open AI Assistant"
      >
        <Sparkles size={22} />
      </button>
    );
  }

  // Chat panel (open state)
  return (
    <div
      id="chat-panel"
      className="
        fixed bottom-6 right-6 w-[420px] h-[580px]
        bg-white rounded-2xl shadow-2xl
        border border-slate-200/80
        z-50 flex flex-col overflow-hidden
        animate-in fade-in slide-in-from-bottom-4 duration-300
      "
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-gradient-to-r from-blue-600 to-indigo-700">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center backdrop-blur-sm">
            <Bot size={18} className="text-white" />
          </div>
          <div>
            <h3 className="font-semibold text-white text-sm">Terrisense Assistant</h3>
          </div>
        </div>
        <button
          id="chat-close-btn"
          onClick={() => setIsOpen(false)}
          className="w-7 h-7 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/20 transition-colors"
        >
          <X size={16} />
        </button>
      </div>

      {/* Messages Area */}
      <div className="flex-1 p-4 overflow-y-auto space-y-4 bg-slate-50/50">
        {/* Welcome message */}
        {messages.length === 0 && (
          <div className="space-y-3 animate-in fade-in duration-500">
            <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-100">
              <div className="flex items-center gap-2 mb-2">
                <Sparkles size={14} className="text-blue-600" />
                <span className="text-xs font-semibold text-blue-700 uppercase tracking-wide">AI Assistant</span>
              </div>
              <p className="text-sm text-slate-700 leading-relaxed">
                I can help you modify the sizing model calculations. Tell me what you&apos;d like to change in plain English.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-[10px] font-medium text-slate-400 uppercase tracking-wider px-1">Try these examples:</p>
              {[
                'Set ROI threshold to 150%',
                'Change working days to 230',
                'Set calls per day to 10',
                'Increase cost per rep to $300,000',
                'What are my current assumptions?',
              ].map((example, i) => (
                <button
                  key={i}
                  onClick={() => { setPrompt(example); inputRef.current?.focus(); }}
                  className="block w-full text-left px-3 py-2 rounded-lg text-xs text-slate-600 bg-white border border-slate-100 hover:border-blue-200 hover:bg-blue-50/50 hover:text-blue-700 transition-all duration-150"
                >
                  &ldquo;{example}&rdquo;
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Chat messages */}
        {messages.map((msg, index) => (
          <div
            key={index}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} animate-in fade-in slide-in-from-bottom-2 duration-200`}
          >
            {msg.role === 'assistant' && (
              <div className="w-6 h-6 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center mr-2 mt-0.5 shrink-0">
                <Bot size={12} className="text-white" />
              </div>
            )}
            <div className={`max-w-[80%] ${msg.role === 'user' ? '' : ''}`}>
              <div
                className={`px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white rounded-br-md'
                    : msg.isError
                    ? 'bg-red-50 text-red-700 border border-red-200 rounded-bl-md'
                    : 'bg-white text-slate-700 shadow-sm border border-slate-100 rounded-bl-md'
                }`}
              >
                {msg.role === 'user' ? (
                  msg.text
                ) : (
                  <FormattedMessage text={msg.text} isError={msg.isError} />
                )}
              </div>

              {/* Changes summary */}
              {msg.changes && msg.changes.length > 0 && (
                <div className="mt-2 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2.5 space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <ChevronDown size={12} className="text-emerald-600" />
                    <span className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wide">
                      {msg.changes.length} change{msg.changes.length > 1 ? 's' : ''} applied
                    </span>
                  </div>
                  {msg.changes.map((change, ci) => (
                    <div key={ci} className="flex items-center gap-1.5 text-xs text-emerald-800 bg-emerald-100/50 rounded-md px-2 py-1">
                      <span className="font-medium">
                        {change.type === 'product' ? `${change.product} → ` : ''}
                        {change.type === 'decile_mapping' ? `Decile ${change.decile} → ` : ''}
                        {formatFieldName(change.field || '')}:
                      </span>
                      <span className="text-emerald-600 line-through">
                        {formatValue(change.old_value, change.field)}
                      </span>
                      <span className="text-emerald-500">→</span>
                      <span className="font-semibold text-emerald-800">
                        {formatValue(change.new_value, change.field)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {msg.role === 'user' && (
              <div className="w-6 h-6 rounded-full bg-slate-200 flex items-center justify-center ml-2 mt-0.5 shrink-0">
                <User size={12} className="text-slate-600" />
              </div>
            )}
          </div>
        ))}

        {/* Typing indicator */}
        {loading && (
          <div className="flex items-center gap-2 animate-in fade-in duration-200">
            <div className="w-6 h-6 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shrink-0">
              <Bot size={12} className="text-white" />
            </div>
            <div className="bg-white shadow-sm border border-slate-100 rounded-2xl rounded-bl-md px-4 py-3 flex items-center gap-3">
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-bounce" style={{ animationDelay: '0ms' }} />
                <div className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-bounce" style={{ animationDelay: '150ms' }} />
                <div className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
              <span className="text-xs text-slate-500 font-medium">Processing your request and recalculating...</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input area */}
      <div className="border-t border-slate-100 p-3 bg-white">
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            id="chat-input"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask me to change assumptions..."
            disabled={loading}
            className="
              flex-1 border border-slate-200 rounded-xl
              px-4 py-2.5 text-sm
              focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400
              placeholder:text-slate-400
              disabled:opacity-50 disabled:cursor-not-allowed
              transition-all duration-150
            "
          />
          <button
            id="chat-send-btn"
            onClick={sendPrompt}
            disabled={loading || !prompt.trim()}
            className="
              w-10 h-10 rounded-xl flex items-center justify-center
              bg-gradient-to-br from-blue-600 to-indigo-700
              text-white shadow-sm
              hover:from-blue-700 hover:to-indigo-800 hover:shadow-md
              disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:shadow-sm
              transition-all duration-150
            "
          >
            {loading ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Send size={16} />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}