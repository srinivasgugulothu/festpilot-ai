'use client';
import { useState } from 'react';
import { Card, StatCard, Button, Input, Alert, Spinner, Badge } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, Legend } from 'recharts';

interface SimResult {
  scenario: string; projected_identified: number; projected_registrations: number;
  projected_confirmed: number; projected_attendees: number; incremental_attendees: number;
  total_spend: number; cpa_projected: number; within_capacity: boolean; capacity: number;
}

export default function GrowthSimulator({ workspace }: { workspace: string }) {
  const isReadonly = workspace === 'historical';
  const [budget, setBudget] = useState('300000');
  const [recoveryLift, setRecoveryLift] = useState('8');
  const [showUpRate, setShowUpRate] = useState('84');
  const [baseConf, setBaseConf] = useState('2500');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SimResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runSim() {
    if (isReadonly) return;
    setLoading(true); setError(null);
    try {
      const ws = workspace === 'historical' ? 'sandbox' : workspace;
      const data = await apiFetch('/api/simulate', {
        method: 'POST',
        body: JSON.stringify({
          workspace: ws,
          params: {
            budget_inr: parseFloat(budget) || 300000,
            base_confirmed: parseFloat(baseConf) || 2500,
            confirmed_to_attended: parseFloat(showUpRate) || 82,
            recovery_lift_pct: parseFloat(recoveryLift) || 0,
          },
        }),
      });
      setResults(data);
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }

  const chartData = results?.map(r => ({
    scenario: r.scenario.charAt(0).toUpperCase() + r.scenario.slice(1),
    attendees: r.projected_attendees,
    incremental: r.incremental_attendees,
    cpa: r.cpa_projected,
  }));

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Growth Simulator</h2>
          <p className="text-sm text-gray-500 mt-0.5">Model downside / base / stretch scenarios. Runs against live {workspace} workspace data.</p>
        </div>
        {isReadonly && <Alert type="warn">Switch to Sandbox or Future workspace to run simulations.</Alert>}
      </div>

      {/* Controls */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <p className="text-xs text-gray-500 mb-1">Total Budget (₹)</p>
          <Input value={budget} onChange={setBudget} type="number" disabled={isReadonly} />
        </Card>
        <Card>
          <p className="text-xs text-gray-500 mb-1">Base Confirmed Registrations</p>
          <Input value={baseConf} onChange={setBaseConf} type="number" disabled={isReadonly} />
        </Card>
        <Card>
          <p className="text-xs text-gray-500 mb-1">Show-up Rate Target (%)</p>
          <Input value={showUpRate} onChange={setShowUpRate} type="number" disabled={isReadonly} />
        </Card>
        <Card>
          <p className="text-xs text-gray-500 mb-1">Recovery Lift (%)</p>
          <Input value={recoveryLift} onChange={setRecoveryLift} type="number" disabled={isReadonly} />
          <p className="text-xs text-gray-600 mt-1">e.g. 8 = 8% more confirmed show up from reconfirmation campaign</p>
        </Card>
      </div>

      {/* Growth Bets reference */}
      <Card className="bg-indigo-950/30 border-indigo-900">
        <h3 className="text-xs font-semibold text-indigo-300 uppercase mb-2">Bengaluru Growth Plan — Budget Bets</h3>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
          {[
            { name: 'College Partnerships + Ambassadors', budget: '₹90k', ice: 9.7 },
            { name: 'Student Referrals (Squad Pass)', budget: '₹65k', ice: 8.7 },
            { name: 'Community-Led Distribution', budget: '₹55k', ice: 7.7 },
            { name: 'High-Intent Digital Acquisition', budget: '₹45k', ice: 6.0 },
            { name: 'Attendance Recovery & Reconfirmation', budget: '₹25k', ice: 8.0 },
          ].map(b => (
            <div key={b.name} className="bg-indigo-900/20 rounded-lg p-2 border border-indigo-900/50">
              <p className="text-indigo-200 font-medium">{b.budget}</p>
              <p className="text-gray-400 mt-0.5">{b.name}</p>
              <Badge color="blue">ICE {b.ice}</Badge>
            </div>
          ))}
        </div>
        <p className="text-xs text-gray-600 mt-2">Contingency: ₹20k · Total: ₹300k · Capacity: 4,500</p>
      </Card>

      <Button onClick={runSim} disabled={loading || isReadonly} size="lg">
        {loading ? '⏳ Running Simulation...' : '▶ Run Scenario Simulation'}
      </Button>
      {error && <Alert type="error">{error}</Alert>}

      {results && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {results.map(r => (
              <Card key={r.scenario} className={r.scenario === 'base' ? 'border-indigo-700' : ''}>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-semibold text-white capitalize">{r.scenario}</h3>
                  <div className="flex gap-1">
                    {r.scenario === 'base' && <Badge color="blue">Base Case</Badge>}
                    {!r.within_capacity && <Badge color="red">Over Capacity</Badge>}
                    {r.within_capacity && <Badge color="green">Within Cap</Badge>}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-500">Projected Attendees</span>
                    <span className="font-bold text-white">{r.projected_attendees.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-500">Incremental vs Actual</span>
                    <span className="font-bold text-green-400">+{r.incremental_attendees.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-500">Projected CPA</span>
                    <span className="font-bold">₹{r.cpa_projected}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-500">Confirmed Registrations</span>
                    <span>{r.projected_confirmed.toLocaleString()}</span>
                  </div>
                </div>
                <div className="mt-3 h-2 bg-gray-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-indigo-500 rounded-full"
                    style={{ width: `${Math.min(100, (r.projected_attendees / r.capacity) * 100)}%` }}
                  />
                </div>
                <p className="text-xs text-gray-600 mt-1">{Math.round(r.projected_attendees / r.capacity * 100)}% of {r.capacity.toLocaleString()} capacity</p>
              </Card>
            ))}
          </div>

          <Card>
            <h3 className="text-sm font-semibold text-gray-300 mb-3">Scenario Comparison</h3>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                <XAxis dataKey="scenario" tick={{ fill: '#9ca3af', fontSize: 12 }} />
                <YAxis yAxisId="left" tick={{ fill: '#6b7280', fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" tick={{ fill: '#6b7280', fontSize: 11 }} tickFormatter={v => `₹${v}`} />
                <Tooltip contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8 }} />
                <Legend />
                <Bar yAxisId="left" dataKey="attendees" name="Projected Attendees" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="left" dataKey="incremental" name="Incremental" fill="#10b981" radius={[4, 4, 0, 0]} />
                <ReferenceLine yAxisId="left" y={4500} stroke="#ef4444" strokeDasharray="4 4" label={{ value: 'Capacity', fill: '#ef4444', fontSize: 11 }} />
              </BarChart>
            </ResponsiveContainer>
          </Card>

          <Card className="bg-gray-900/50">
            <p className="text-xs text-gray-500">
              <strong className="text-gray-400">Simulation method:</strong> Downside = 0.80×, Base = 1.00×, Stretch = 1.18× multipliers applied to base_confirmed + recovery_lift. Show-up rate applied to confirmed. Result capped at 4,500 capacity.
              <br/><strong className="text-gray-400">Uncertainty:</strong> These are scenarios, not forecasts. Actual results depend on campaign execution, demand elasticity and unobserved demand.
            </p>
          </Card>
        </>
      )}
    </div>
  );
}
