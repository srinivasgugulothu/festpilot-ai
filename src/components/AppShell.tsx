'use client';
import { useState } from 'react';
import GrowthOverview from '@/components/views/GrowthOverview';
import CampaignIntelligence from '@/components/views/CampaignIntelligence';
import TimeMachine from '@/components/views/TimeMachine';
import GrowthSimulator from '@/components/views/GrowthSimulator';
import ExperimentLab from '@/components/views/ExperimentLab';
import ExecutionManager from '@/components/views/ExecutionManager';
import AICopilot from '@/components/views/AICopilot';
import { Select, Button } from '@/components/ui';
import { apiFetch } from '@/lib/api';

type View = 'overview' | 'campaigns' | 'timemachine' | 'simulator' | 'experiments' | 'execution' | 'copilot';
type Workspace = 'historical' | 'sandbox' | 'future';

const NAV: { id: View; label: string; icon: string }[] = [
  { id: 'overview', label: 'Growth Overview', icon: '📈' },
  { id: 'campaigns', label: 'Campaign Intelligence', icon: '🎯' },
  { id: 'timemachine', label: 'Historical Time Machine', icon: '🕰️' },
  { id: 'simulator', label: 'Growth Simulator', icon: '🔮' },
  { id: 'experiments', label: 'Experiment Lab', icon: '🧪' },
  { id: 'execution', label: 'Execution Manager', icon: '✅' },
  { id: 'copilot', label: 'AI Growth Copilot', icon: '🤖' },
];

const WORKSPACES = [
  { value: 'historical', label: '🔒 Historical (Immutable)' },
  { value: 'sandbox', label: '🧪 Sandbox (Editable)' },
  { value: 'future', label: '🌱 Future Festival (Bengaluru)' },
];

export default function AppShell() {
  const [view, setView] = useState<View>('overview');
  const [workspace, setWorkspace] = useState<Workspace>('historical');
  const [refreshKey, setRefreshKey] = useState(0);
  const [resetting, setResetting] = useState(false);

  async function handleResetSandbox() {
    if (!confirm('Reset Sandbox to the original Historical CampusFest 2025 baseline?')) return;
    setResetting(true);
    try {
      await apiFetch('/api/sandbox-reset', { method: 'POST' });
      setRefreshKey(k => k + 1);
    } catch (e: any) {
      alert(e.message);
    } finally {
      setResetting(false);
    }
  }

  const viewProps = { workspace };

  return (
    <div className="flex h-screen bg-gray-950 overflow-hidden">
      <aside className="w-64 flex-shrink-0 border-r border-gray-800 flex flex-col">
        <div className="p-5 border-b border-gray-800">
          <div className="flex items-center gap-2">
            <span className="text-2xl">🚀</span>
            <div>
              <h1 className="font-bold text-white text-sm leading-tight">FestPilot AI</h1>
              <p className="text-xs text-gray-500">Growth & Execution Platform</p>
            </div>
          </div>
          <div className="mt-3">
            <p className="text-xs text-gray-600 mb-1">Workspace</p>
            <Select value={workspace} onChange={v => setWorkspace(v as Workspace)} options={WORKSPACES} className="w-full text-xs" />
          </div>
          {workspace === 'sandbox' && (
            <Button variant="ghost" size="sm" onClick={handleResetSandbox} disabled={resetting} className="w-full mt-2 text-xs">
              {resetting ? 'Resetting...' : '↺ Reset Sandbox to Baseline'}
            </Button>
          )}
        </div>
        <nav className="flex-1 p-3 overflow-y-auto space-y-1">
          {NAV.map(item => (
            <button
              key={item.id}
              onClick={() => setView(item.id)}
              className={`w-full text-left px-3 py-2.5 rounded-lg text-sm transition-colors flex items-center gap-2 ${
                view === item.id
                  ? 'bg-indigo-900/60 text-indigo-200 border border-indigo-800'
                  : 'text-gray-400 hover:text-white hover:bg-gray-800'
              }`}
            >
              <span>{item.icon}</span>
              <span className="font-medium">{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="p-4 border-t border-gray-800">
          <p className="text-xs text-gray-600">RISA Labs Growth APM</p>
          <p className="text-xs text-gray-500 font-medium">Gugulothu Srinivas</p>
          <p className="text-xs text-gray-700 mt-1">CampusFest · Bengaluru</p>
        </div>
      </aside>

      <main className="flex-1 overflow-hidden flex flex-col">
        <div className="h-12 border-b border-gray-800 flex items-center justify-between px-6 flex-shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-white">
              {NAV.find(n => n.id === view)?.icon} {NAV.find(n => n.id === view)?.label}
            </span>
            <span className="text-xs text-gray-600">·</span>
            <span className="text-xs text-gray-500">
              {workspace === 'historical' ? '🔒 Read-only' : workspace === 'sandbox' ? '🧪 Editable' : '🌱 Simulation'}
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs text-gray-500">
            <span>North Star: Verified Unique External Attendees</span>
          </div>
        </div>

        <div key={`${workspace}-${refreshKey}`} className="flex-1 overflow-y-auto">
          {view === 'overview' && <GrowthOverview {...viewProps} />}
          {view === 'campaigns' && <CampaignIntelligence {...viewProps} />}
          {view === 'timemachine' && <TimeMachine {...viewProps} />}
          {view === 'simulator' && <GrowthSimulator {...viewProps} />}
          {view === 'experiments' && <ExperimentLab {...viewProps} />}
          {view === 'execution' && <ExecutionManager {...viewProps} />}
          {view === 'copilot' && <AICopilot {...viewProps} />}
        </div>
      </main>
    </div>
  );
}
