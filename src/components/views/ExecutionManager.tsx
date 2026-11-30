'use client';
import { useState } from 'react';
import { useApi, apiFetch } from '@/lib/api';
import { Card, Badge, Button, Input, Spinner, Alert, Select, Table } from '@/components/ui';

interface Task {
  task_id: string; title: string; campaign_id?: string; owner_name: string;
  deadline: string; budget_inr: number; priority: string; status: string;
  kpi_target: string; rationale?: string; source: string; created_at: string;
}

const PRIORITY_COLORS: Record<string, string> = {
  critical: 'red', high: 'yellow', medium: 'blue', low: 'gray',
};
const STATUS_COLORS: Record<string, string> = {
  todo: 'gray', in_progress: 'blue', done: 'green', blocked: 'red',
};

const EMPTY_TASK: Partial<Task> = {
  task_id: '', title: '', owner_name: '', deadline: '', budget_inr: 0,
  priority: 'medium', status: 'todo', kpi_target: '', rationale: '', campaign_id: '',
};

export default function ExecutionManager({ workspace }: { workspace: string }) {
  const { data: tasks, loading, error, refetch } = useApi<Task[]>(`/api/tasks?workspace=${workspace}`);
  const [form, setForm] = useState<Partial<Task>>(EMPTY_TASK);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [view, setViewMode] = useState<'table' | 'kanban'>('table');
  const isReadonly = workspace === 'historical';

  async function save() {
    if (isReadonly) return;
    setSaving(true);
    try {
      const id = form.task_id || `TSK-${Date.now()}`;
      await apiFetch(`/api/tasks?workspace=${workspace}`, {
        method: 'POST',
        body: JSON.stringify({ ...form, task_id: id }),
      });
      setForm(EMPTY_TASK); setShowForm(false); refetch();
    } catch (e: any) { alert(e.message); }
    finally { setSaving(false); }
  }

  async function del(task_id: string) {
    if (isReadonly || !confirm('Delete this task?')) return;
    await apiFetch(`/api/tasks?workspace=${workspace}`, {
      method: 'DELETE', body: JSON.stringify({ task_id }),
    });
    refetch();
  }

  async function updateStatus(task: Task, status: string) {
    if (isReadonly) return;
    await apiFetch(`/api/tasks?workspace=${workspace}`, {
      method: 'POST', body: JSON.stringify({ ...task, status }),
    });
    refetch();
  }

  const kanbanCols = ['todo', 'in_progress', 'done', 'blocked'];

  if (loading) return <Spinner />;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Execution Manager</h2>
          <p className="text-sm text-gray-500">Persistent tasks with owner, deadline, budget, priority and KPIs.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => setViewMode('table')}>Table</Button>
          <Button variant="ghost" size="sm" onClick={() => setViewMode('kanban')}>Kanban</Button>
          {!isReadonly && <Button onClick={() => { setForm(EMPTY_TASK); setShowForm(true); }}>+ New Task</Button>}
        </div>
      </div>

      {error && <Alert type="error">{error}</Alert>}
      {isReadonly && <Alert type="info">Switch to Sandbox or Future workspace to manage tasks.</Alert>}

      {/* Summary stats */}
      {tasks && (
        <div className="flex gap-4 flex-wrap">
          {kanbanCols.map(s => (
            <div key={s} className="bg-gray-800 rounded-lg px-4 py-2 text-sm">
              <span className="text-gray-400">{s.replace('_', ' ')}: </span>
              <span className="font-bold text-white">{tasks.filter(t => t.status === s).length}</span>
            </div>
          ))}
          <div className="bg-gray-800 rounded-lg px-4 py-2 text-sm">
            <span className="text-gray-400">Total budget: </span>
            <span className="font-bold text-white">₹{tasks.reduce((a, t) => a + t.budget_inr, 0).toLocaleString()}</span>
          </div>
        </div>
      )}

      {/* Table view */}
      {view === 'table' && tasks && (
        <Card>
          <Table
            headers={['Title', 'Owner', 'Deadline', 'Budget', 'Priority', 'Status', 'KPI Target', '']}
            rows={tasks.map(t => [
              <div key="t">
                <p className="font-medium text-white text-sm">{t.title}</p>
                {t.rationale && <p className="text-xs text-gray-600 mt-0.5">{t.rationale.slice(0, 60)}{t.rationale.length > 60 ? '…' : ''}</p>}
                {t.source === 'ai_copilot' && <Badge color="purple">AI Created</Badge>}
              </div>,
              t.owner_name,
              t.deadline,
              `₹${t.budget_inr.toLocaleString()}`,
              <Badge key="p" color={PRIORITY_COLORS[t.priority] ?? 'gray'}>{t.priority}</Badge>,
              !isReadonly ? (
                <select
                  key="s" value={t.status}
                  onChange={e => updateStatus(t, e.target.value)}
                  className="bg-gray-700 text-white text-xs rounded px-2 py-1 border border-gray-600"
                >
                  {kanbanCols.map(s => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
                </select>
              ) : (
                <Badge key="s" color={STATUS_COLORS[t.status] ?? 'gray'}>{t.status}</Badge>
              ),
              <span key="kpi" className="text-xs text-gray-400">{t.kpi_target.slice(0, 40)}</span>,
              !isReadonly ? (
                <div key="btns" className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => { setForm(t); setShowForm(true); }}>Edit</Button>
                  <Button size="sm" variant="danger" onClick={() => del(t.task_id)}>Del</Button>
                </div>
              ) : null,
            ])}
          />
        </Card>
      )}

      {/* Kanban view */}
      {view === 'kanban' && tasks && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {kanbanCols.map(col => (
            <div key={col} className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gray-300 capitalize">{col.replace('_', ' ')}</h3>
                <Badge color={STATUS_COLORS[col] ?? 'gray'}>{tasks.filter(t => t.status === col).length}</Badge>
              </div>
              {tasks.filter(t => t.status === col).map(t => (
                <Card key={t.task_id} className="cursor-pointer hover:border-indigo-700 transition-colors">
                  <p className="text-sm font-medium text-white">{t.title}</p>
                  <p className="text-xs text-gray-500 mt-1">👤 {t.owner_name} · 📅 {t.deadline}</p>
                  <p className="text-xs text-gray-500">💰 ₹{t.budget_inr.toLocaleString()}</p>
                  <p className="text-xs text-gray-600 mt-1">{t.kpi_target.slice(0, 50)}</p>
                  <div className="flex gap-1 mt-2">
                    <Badge color={PRIORITY_COLORS[t.priority] ?? 'gray'}>{t.priority}</Badge>
                    {t.source === 'ai_copilot' && <Badge color="purple">AI</Badge>}
                  </div>
                </Card>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Task form */}
      {showForm && !isReadonly && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <Card className="w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-white">{form.task_id ? 'Edit Task' : 'New Task'}</h3>
              <Button variant="ghost" size="sm" onClick={() => setShowForm(false)}>✕</Button>
            </div>
            <div className="space-y-3">
              {[
                ['Task ID', 'task_id', 'text'],
                ['Title', 'title', 'text'],
                ['Owner', 'owner_name', 'text'],
                ['Campaign ID', 'campaign_id', 'text'],
                ['Deadline', 'deadline', 'date'],
                ['Budget (₹)', 'budget_inr', 'number'],
                ['KPI Target', 'kpi_target', 'text'],
                ['Rationale', 'rationale', 'text'],
              ].map(([label, key, type]) => (
                <div key={String(key)}>
                  <p className="text-xs text-gray-500 mb-1">{label}</p>
                  <Input
                    value={String((form as any)[String(key)] ?? '')}
                    onChange={v => setForm(f => ({ ...f, [String(key)]: type === 'number' ? parseFloat(v) || 0 : v }))}
                    type={String(type)}
                  />
                </div>
              ))}
              <div>
                <p className="text-xs text-gray-500 mb-1">Priority</p>
                <Select value={form.priority ?? 'medium'} onChange={v => setForm(f => ({ ...f, priority: v }))}
                  options={[
                    { value: 'critical', label: 'Critical' }, { value: 'high', label: 'High' },
                    { value: 'medium', label: 'Medium' }, { value: 'low', label: 'Low' },
                  ]} />
              </div>
              <div>
                <p className="text-xs text-gray-500 mb-1">Status</p>
                <Select value={form.status ?? 'todo'} onChange={v => setForm(f => ({ ...f, status: v }))}
                  options={kanbanCols.map(s => ({ value: s, label: s.replace('_', ' ') }))} />
              </div>
            </div>
            <div className="flex gap-2 mt-4">
              <Button onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save Task'}</Button>
              <Button variant="ghost" onClick={() => setShowForm(false)}>Cancel</Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
