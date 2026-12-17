import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Send, Sparkles } from 'lucide-react';
import { api } from '../services/api';
import { Button, PageHeader } from '../components/ui/Primitives';

const SUGGESTED_PROMPTS = [
  'What happened in our previous audit?',
  'Which controls failed repeatedly?',
  'When was CTRL-001 last tested?',
  'What findings were identified previously?',
  'Are we repeating an earlier compliance issue?',
  'What remediation actions were recommended?',
  'Which controls need immediate attention?',
];

export const CopilotPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [activeConvId, setActiveConvId] = useState<string | undefined>(undefined);
  const [input, setInput] = useState(searchParams.get('q') || '');

  const { data: convData } = useQuery({
    queryKey: ['copilot-conversations'],
    queryFn: async () => (await api.get('/ai/copilot/conversations')).data,
  });

  const conversations = convData?.items || [];
  const activeConv =
    conversations.find((c: any) => c._id === activeConvId) || conversations[0] || null;

  useEffect(() => {
    if (!activeConvId && conversations.length > 0) {
      setActiveConvId(conversations[0]._id);
    }
  }, [conversations, activeConvId]);

  const sendMessage = useMutation({
    mutationFn: async (msgText: string) =>
      (await api.post('/ai/copilot/chat', { conversationId: activeConv?._id, message: msgText }))
        .data,
    onSuccess: (res) => {
      setActiveConvId(res.conversation._id);
      setInput('');
      queryClient.invalidateQueries({ queryKey: ['copilot-conversations'] });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sendMessage.isPending) return;
    sendMessage.mutate(input.trim());
  };

  return (
    <div>
      <PageHeader
        title="AuditIQ Copilot"
        subtitle="Context-aware, role-scoped GRC assistant grounded strictly in your organization's audit memory and database records."
        actions={
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setActiveConvId('new')}
          >
            New Session
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <div className="enterprise-card p-3 space-y-3 h-fit">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--color-secondary)]">
            Suggested Audit Prompts
          </div>
          <div className="space-y-1.5">
            {SUGGESTED_PROMPTS.map((p) => (
              <button
                key={p}
                onClick={() => sendMessage.mutate(p)}
                className="w-full text-left p-2 rounded border border-[var(--color-border)] hover:border-[#243B64] text-xs flex items-start gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#243B64] shrink-0 mt-0.5" />
                <span>{p}</span>
              </button>
            ))}
          </div>

          {conversations.length > 0 && (
            <div className="pt-3 border-t border-[var(--color-border)]">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--color-secondary)] mb-2">
                History
              </div>
              <div className="space-y-1">
                {conversations.slice(0, 6).map((c: any) => (
                  <button
                    key={c._id}
                    onClick={() => setActiveConvId(c._id)}
                    className={`w-full text-left px-2 py-1.5 rounded text-xs truncate cursor-pointer ${
                      activeConv?._id === c._id
                        ? 'bg-[#243B64] text-white'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {c.title}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="enterprise-card lg:col-span-3 flex flex-col h-[620px]">
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {!activeConv || activeConvId === 'new' || activeConv.messages?.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-[var(--color-secondary)] px-6">
                <Bot className="w-10 h-10 text-[#243B64] mb-2" />
                <div className="text-sm font-semibold text-[var(--color-text)]">
                  Ask AuditIQ Copilot Anything About Your GRC Posture
                </div>
                <p className="text-xs max-w-md mt-1">
                  Every answer enforces your RBAC role scope, cites exact database IDs, and never fabricates audit records or regulations.
                </p>
              </div>
            ) : (
              activeConv.messages.map((m: any, idx: number) => (
                <div
                  key={idx}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-lg p-3 text-sm whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-[#243B64] text-white'
                        : 'bg-slate-50 dark:bg-slate-800/80 border border-[var(--color-border)]'
                    }`}
                  >
                    <div>{m.content}</div>
                    {m.citations?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2 pt-2 border-t border-[var(--color-border)]">
                        {m.citations.map((c: any, ci: number) => (
                          <span
                            key={ci}
                            className="px-2 py-0.5 text-[11px] rounded bg-white dark:bg-slate-900 border border-[var(--color-border)] font-medium"
                          >
                            {c.recordCode} ({c.recordType})
                          </span>
                        ))}
                      </div>
                    )}
                    {m.uncertaintyNote && (
                      <div className="text-[11px] text-[var(--color-secondary)] mt-1.5 italic">
                        {m.uncertaintyNote}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className="p-3 border-t border-[var(--color-border)] flex gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about recurring findings, top risks, ISO 27001 audits, missing evidence..."
              className="flex-1 px-3 py-2 text-sm rounded-md"
            />
            <Button type="submit" disabled={sendMessage.isPending}>
              <Send className="w-4 h-4" />
              {sendMessage.isPending ? 'Thinking...' : 'Send'}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
};
