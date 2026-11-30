'use client';
import { useState, useRef, useEffect } from 'react';
import { apiFetch } from '@/lib/api';
import { Card, Button, Badge } from '@/components/ui';

interface TaskPreview {
  task_id: string; title: string; campaign_id?: string; owner_name: string;
  deadline: string; budget_inr: number; priority: string; status: string;
  kpi_target: string; rationale?: string; confirmation_token: string;
}

interface Message {
  role: 'user' | 'assistant';
  content: string;
  using_gemini?: boolean;
  task_preview?: TaskPreview | null;
  confirmed?: boolean;
}

const SUGGESTIONS = [
  'Which campaign is least efficient and how does it compare to stronger campaigns?',
  'Diagnose the biggest bottleneck in our funnel',
  'Simulate ₹20k reallocation from Creator Partners to Student Referrals and recommend a pilot',
  'What are the data quality anomalies and how were walk-ins handled?',
  'What were our metrics as of 2025-02-28?',
  'Which college had the highest attendees and what was the weather on April 12?',
];

function formatMarkdown(text: string) {
  return text
    .replace(/\*\*(.*?)\*\*/g, '<strong class="text-white">$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/`(.*?)`/g, '<code class="bg-gray-800 px-1 rounded text-xs text-indigo-300">$1</code>')
    .replace(/^### (.*)/gm, '<h4 class="text-sm font-semibold text-white mt-2 mb-1">$1</h4>')
    .replace(/^- (.*)/gm, '<li class="ml-4 text-sm">• $1</li>')
    .replace(/\n/g, '<br/>');
}

export default function AICopilot({ workspace }: { workspace: string }) {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      content: `👋 **FestPilot AI Growth Copilot** ready.\n\n**Workspace**: \`${workspace}\` · **North Star**: Verified Unique External Attendees\n\nI compute all numbers live from SQLite, diagnose bottlenecks, simulate reallocations, and propose tasks with explicit confirmation before persisting.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [confirmingIdx, setConfirmingIdx] = useState<number | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    setMessages([{
      role: 'assistant',
      content: `🔄 Switched to **${workspace}** workspace. All analytics now query \`${workspace}\` live.`,
    }]);
  }, [workspace]);

  async function send(text?: string) {
    const q = (text ?? input).trim();
    if (!q || loading) return;
    setInput('');
    const userMsg: Message = { role: 'user', content: q };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setLoading(true);
    try {
      const data = await apiFetch('/api/copilot', {
        method: 'POST',
        body: JSON.stringify({ messages: nextHistory.slice(-12), workspace }),
      });
      setMessages(m => [...m, {
        role: 'assistant',
        content: data.reply,
        using_gemini: data.using_gemini,
        task_preview: data.task_preview ?? null,
      }]);
    } catch (e: any) {
      setMessages(m => [...m, { role: 'assistant', content: `❌ Error: ${e.message}` }]);
    } finally {
      setLoading(false);
    }
  }

  async function confirmTask(idx: number, preview: TaskPreview) {
    if (workspace === 'historical') {
      alert('Historical workspace is read-only. Switch to Sandbox or Future to create tasks.');
      return;
    }
    setConfirmingIdx(idx);
    try {
      await apiFetch(`/api/tasks?workspace=${workspace}`, {
        method: 'POST',
        body: JSON.stringify({ ...preview, source: 'ai_copilot' }),
      });
      setMessages(m => m.map((msg, i) => i === idx ? { ...msg, confirmed: true } : msg));
    } catch (e: any) {
      alert(e.message);
    } finally {
      setConfirmingIdx(null);
    }
  }

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-gray-800 flex-shrink-0 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-white">🤖 AI Growth Copilot</h2>
          <p className="text-xs text-gray-500">Gemini function calling + deterministic analytical fallback · Explicit task confirmation</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge color="blue">{workspace}</Badge>
          <Button variant="ghost" size="sm" onClick={() => setMessages([{ role: 'assistant', content: 'Chat cleared. Ask me anything.' }])}>Clear</Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-3xl rounded-xl px-4 py-3 text-sm ${m.role === 'user' ? 'bg-indigo-700 text-white' : 'bg-gray-800 text-gray-200 border border-gray-700'}`}>
              {m.role === 'assistant'
                ? <div dangerouslySetInnerHTML={{ __html: formatMarkdown(m.content) }} className="leading-relaxed" />
                : <p>{m.content}</p>}

              {m.task_preview && (
                <Card className="mt-3 bg-gray-900 border-indigo-700 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-indigo-300">TASK PREVIEW</span>
                    <Badge color="yellow">{m.task_preview.priority}</Badge>
                  </div>
                  <p className="text-sm font-semibold text-white">{m.task_preview.title}</p>
                  <p className="text-xs text-gray-400">Owner: {m.task_preview.owner_name} · Budget: ₹{m.task_preview.budget_inr.toLocaleString()} · Deadline: {m.task_preview.deadline}</p>
                  <p className="text-xs text-gray-400">KPI: {m.task_preview.kpi_target}</p>
                  {m.confirmed ? (
                    <Badge color="green">✅ Confirmed & Saved to Execution Manager</Badge>
                  ) : (
                    <Button size="sm" onClick={() => confirmTask(i, m.task_preview!)} disabled={confirmingIdx === i}>
                      {confirmingIdx === i ? 'Saving...' : '✓ Confirm & Create Task'}
                    </Button>
                  )}
                </Card>
              )}

              {m.role === 'assistant' && (
                <p className="text-xs text-gray-600 mt-2">{m.using_gemini ? '✨ Gemini AI' : '🔧 Deterministic Engine'} · {workspace}</p>
              )}
            </div>
          </div>
        ))}
        {loading && <div className="text-xs text-gray-500">Computing live analytics...</div>}
        <div ref={bottomRef} />
      </div>

      {messages.length <= 2 && (
        <div className="px-4 pb-2 flex gap-2 flex-wrap flex-shrink-0">
          {SUGGESTIONS.map(s => (
            <button key={s} onClick={() => send(s)} className="text-xs bg-gray-800 hover:bg-gray-700 text-gray-300 border border-gray-700 rounded-lg px-3 py-1.5 transition-colors">
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="p-4 border-t border-gray-800 flex-shrink-0">
        <div className="flex gap-2">
          <textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder="Ask about funnel, bottlenecks, simulations, dates, or unsupported metrics..."
            rows={2}
            className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-sm text-white resize-none focus:outline-none focus:ring-1 focus:ring-indigo-500 placeholder-gray-600"
          />
          <Button onClick={() => send()} disabled={loading || !input.trim()} className="self-end">→ Send</Button>
        </div>
      </div>
    </div>
  );
}
