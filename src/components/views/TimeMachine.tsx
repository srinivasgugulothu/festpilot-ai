'use client';
import { useState } from 'react';
import { Card, StatCard, Spinner, Alert, Input, Button } from '@/components/ui';
import { useApi } from '@/lib/api';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';

export default function TimeMachine({ workspace }: { workspace: string }) {
  const [asOf, setAsOf] = useState('2025-02-28');
  const [queried, setQueried] = useState('2025-02-28');

  const { data: funnel, loading, error, refetch } = useApi<any>(
    `/api/funnel?workspace=${workspace}&as_of=${queried}`
  );
  const { data: campaigns } = useApi<any[]>(
    `/api/campaigns?workspace=${workspace}&as_of=${queried}`
  );

  function handleQuery() { setQueried(asOf); }

  const snapshots = [
    { label: 'Week 1 (Jan 20)', date: '2025-01-20' },
    { label: 'Week 3 (Feb 02)', date: '2025-02-02' },
    { label: 'Feb 28', date: '2025-02-28' },
    { label: 'Mar 15', date: '2025-03-15' },
    { label: 'Mar 31', date: '2025-03-31' },
    { label: 'Event Day (Apr 12)', date: '2025-04-12' },
    { label: 'Post Event (Apr 20)', date: '2025-04-20' },
  ];

  return (
    <div className="p-6 space-y-6">
      <h2 className="text-xl font-bold text-white">Historical Time Machine</h2>
      <p className="text-sm text-gray-500">Select any date to see exact funnel metrics with the effective target plan at that date. Uses end-of-day IST snapshots. No future data leakage.</p>

      {/* Quick presets */}
      <div className="flex flex-wrap gap-2">
        {snapshots.map(s => (
          <Button key={s.date} variant="ghost" size="sm" onClick={() => { setAsOf(s.date); setQueried(s.date); }}>
            {s.label}
          </Button>
        ))}
      </div>

      {/* Date picker */}
      <Card className="flex items-center gap-4">
        <div className="flex-1">
          <p className="text-xs text-gray-500 mb-1">Custom Date (YYYY-MM-DD)</p>
          <Input value={asOf} onChange={setAsOf} type="date" />
        </div>
        <Button onClick={handleQuery} className="mt-5">View Snapshot</Button>
        <div className="mt-5 text-xs text-gray-600">Showing: <span className="text-indigo-400">{queried}</span></div>
      </Card>

      {loading && <Spinner />}
      {error && <Alert type="error">{error}</Alert>}

      {funnel && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard label="Plan Active" value={funnel.target_version} sub={`Budget: ₹${funnel.budget_approved_inr.toLocaleString()}`} />
            <StatCard label="Identified People" value={funnel.identified_external_people.toLocaleString()} sub={`/ ${funnel.target_identified.toLocaleString()} target`} color="text-blue-400" />
            <StatCard label="Registrations" value={funnel.registrations_total.toLocaleString()} sub={`/ ${funnel.target_registrations.toLocaleString()} target`} color="text-indigo-400" />
            <StatCard label="Verified Attendees ⭐" value={funnel.verified_unique_external_visitors.toLocaleString()} sub={`/ ${funnel.target_visitors.toLocaleString()} target`} color="text-yellow-400" />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard label="Confirmed" value={funnel.confirmed_registrations.toLocaleString()} color="text-green-400" />
            <StatCard label="Cancelled" value={funnel.cancelled_registrations.toLocaleString()} color="text-red-400" />
            <StatCard label="Net Spend to Date" value={`₹${funnel.total_net_spend_inr.toLocaleString()}`} />
            <StatCard label="CPA (to date)" value={`₹${funnel.cpa}`} />
          </div>

          {campaigns && campaigns.length > 0 && (
            <Card>
              <h3 className="text-sm font-semibold text-gray-300 mb-3">Campaign Attendees as of {queried}</h3>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={campaigns.map(c => ({ name: c.campaign_name.split(' ')[0], attendees: c.verified_attendees, cpa: c.cpa }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                  <XAxis dataKey="name" tick={{ fill: '#6b7280', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#6b7280', fontSize: 11 }} />
                  <Tooltip contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8 }} />
                  <Bar dataKey="attendees" fill="#6366f1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
