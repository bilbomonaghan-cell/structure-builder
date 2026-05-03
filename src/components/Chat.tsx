/**
 * Chat.tsx
 * AI agent sidebar — accepts text + images, sends to Claude,
 * applies config patches returned by the model.
 */
import { useRef, useState } from 'react';
import { useStore } from '../store';
import { applyAiResponse } from '../ai/agent';
import type { ChatMessage } from '../types';

function msgId() {
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function Chat() {
  const { chat, addMessage, config, setConfig, chatOpen, setChatOpen } = useStore();
  const [input, setInput] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const send = async () => {
    const text = input.trim();
    if (!text && images.length === 0) return;
    setInput('');
    setImages([]);
    setLoading(true);

    const userMsg: ChatMessage = {
      id: msgId(),
      role: 'user',
      content: text,
      images: images.length ? images : undefined,
      timestamp: Date.now(),
    };
    addMessage(userMsg);

    try {
      const { reply, newConfig } = await applyAiResponse([...chat, userMsg], config);
      addMessage({ id: msgId(), role: 'assistant', content: reply, timestamp: Date.now() });
      if (newConfig) setConfig(newConfig);
    } catch (err) {
      addMessage({
        id: msgId(),
        role: 'assistant',
        content: `Error: ${err instanceof Error ? err.message : String(err)}`,
        timestamp: Date.now(),
      });
    } finally {
      setLoading(false);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    }
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach((f) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        if (ev.target?.result) {
          setImages((prev) => [...prev, ev.target!.result as string]);
        }
      };
      reader.readAsDataURL(f);
    });
    e.target.value = '';
  };

  if (!chatOpen) {
    return (
      <button
        onClick={() => setChatOpen(true)}
        className="fixed bottom-6 right-6 w-12 h-12 rounded-full bg-accent text-white flex items-center justify-center shadow-lg text-xl hover:opacity-90 transition-opacity z-20"
        title="Open AI chat"
      >
        ✦
      </button>
    );
  }

  return (
    <div className="fixed bottom-0 right-0 top-0 w-96 bg-panel border-l border-border flex flex-col z-20">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <span className="text-sm font-medium text-white">Structure AI</span>
        <button
          onClick={() => setChatOpen(false)}
          className="text-gray-400 hover:text-white transition-colors text-lg leading-none"
        >
          ×
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {chat.length === 0 && (
          <p className="text-gray-500 text-sm leading-relaxed">
            Describe what you want to build — or modify the current structure.
            <br /><br />
            <span className="text-gray-600 italic">
              "She shed 12×8, red tin roof, high pitch"<br />
              "Raise the wall height to 10ft"<br />
              "Add a 36×48 window centered on the south wall"
            </span>
          </p>
        )}
        {chat.map((m) => (
          <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[85%] rounded-xl px-3 py-2 text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'bg-accent text-white'
                  : 'bg-[#2d2d2d] text-gray-200'
              }`}
            >
              {m.images?.map((img, i) => (
                <img key={i} src={img} alt="attachment" className="w-full rounded mb-2 max-h-40 object-cover" />
              ))}
              <span className="whitespace-pre-wrap">{m.content}</span>
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="bg-[#2d2d2d] text-gray-400 rounded-xl px-3 py-2 text-sm animate-pulse">
              Thinking…
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Image previews */}
      {images.length > 0 && (
        <div className="flex gap-2 px-4 py-2 border-t border-border overflow-x-auto">
          {images.map((img, i) => (
            <div key={i} className="relative flex-shrink-0">
              <img src={img} alt="" className="w-14 h-14 object-cover rounded" />
              <button
                onClick={() => setImages((prev) => prev.filter((_, j) => j !== i))}
                className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white text-xs rounded-full flex items-center justify-center"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Input */}
      <div className="border-t border-border p-3 flex gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={handleFile}
        />
        <button
          onClick={() => fileRef.current?.click()}
          className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-white transition-colors text-base flex-shrink-0"
          title="Attach image"
        >
          📎
        </button>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          placeholder="Describe your structure or ask for changes…"
          className="flex-1 bg-[#2d2d2d] text-white text-sm rounded-lg px-3 py-2 resize-none outline-none border border-border focus:border-accent transition-colors placeholder-gray-600"
          rows={2}
        />
        <button
          onClick={send}
          disabled={loading || (!input.trim() && images.length === 0)}
          className="w-8 h-8 flex items-center justify-center bg-accent text-white rounded-lg disabled:opacity-40 transition-opacity flex-shrink-0 hover:opacity-90"
        >
          ↑
        </button>
      </div>
    </div>
  );
}
