'use client';
import { useApi } from '@/lib/api';
import { StatCard, Card, Alert, Spinner, Badge } from '@/components/ui';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, FunnelChart, Funnel, Cell } from 'recharts';

interface FunnelData {
  identified_external_people: number; registrations_total: number;
  confirmed_registrations: number; cancelled_registrations: number;
  waitlisted_registrations: number; verified_unique_external_visitors: number;
  total_net_spend_inr: number; cpa: number; cpr: number;
  total_impressions: number; total_clicks: number; total_landing_sessions: number;
  total_reg_starts: number; ctr: number; visit_to_reg_start: number;
  reg_start_to_registration: number; confirmed_rate: number; confirmed_to_admitted: number;
  overall_conversion: number; target_visitors: number; target_registrations: number;
  target_identified: number; budget_approved_inr: number; target_version: string;
}

export default function GrowthOverview({ workspace }: { workspace: string }) {
  const { data: funnel, loading, error } = useApi<FunnelData>(`/api/funnel?workspace=${workspace}`);
  const { data: trends } = useApi<any[]>(`/api/trends?workspace=${workspace}&metric=registration_starts`);

  if (loading) return <Spinner />;
  if (error) return <div className="p-6"><Alert type="error">Failed to load: {error}. Is the Python server running? Run: python server.py</Alert></div>;
  if (!funnel) return null;

  const gap = funnel.target_visitors - funnel.verified_unique_external_visitors;
  const pctOfTarget = Math.round(funnel.verified_unique_external_visitors / funnel.target_visitors * 100);

  const funnelStages = [
    { name: 'Impressions', value: funnel.total_impressions, color: '#6366f1' },
    { name: 'Clicks', value: funnel.total_clicks, color: '#8b5cf6' },
    { name: 'Landing Sessions', value: funnel.total_landing_sessions, color: '#a78bfa' },
    { name: 'Reg Starts', value: funnel.total_reg_starts, color: '#c4b5fd' },
    { name: 'Registered', value: funnel.registrations_total, color: '#10b981' },
    { name: 'Confirmed', value: funnel.confirmed_registrations, color: '#059669' },
    { name: 'Admitted ⭐', value: funnel.verified_unique_external_visitors, color: '#f59e0b' },
  ];

  const conversionRates = [
    { stage: 'Impression→Click', rate: funnel.ctr },
    { stage: 'Session→Reg Start', rate: funnel.visit_to_reg_start },
    { stage: 'Reg Start→Reg', rate: funnel.reg_start_to_registration },
    { stage: 'Reg→Confirmed', rate: funnel.confirmed_rate },
    { stage: 'Confirmed→Admitted', rate: funnel.confirmed_to_admitted },
  ];

  return (
    <div className="p-6 space-y-6">
      {/* Target plan label */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Growth Overview</h2>
          <p className="text-sm text-gray-500 mt-0.5">Plan: {funnel.target_version} · Budget: ₹{funnel.budget_approved_inr.toLocaleString()}</p>
        </div>
        <div className="text-right">
          {gap > 0
            ? <Alert type="warn">⚠️ {gap.toLocaleString()} attendees below target ({pctOfTarget}% achieved)</Alert>
            : <Alert type="success">✅ Target achieved! {funnel.verified_unique_external_visitors.toLocaleString()} / {funnel.target_visitors.toLocaleString()}</Alert>
          }
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          label="Verified Unique Attendees ⭐"
          value={funnel.verified_unique_external_visitors.toLocaleString()}
          sub={`/ ${funnel.target_visitors.toLocaleString()} target · ${pctOfTarget}%`}
          color={gap <= 0 ? 'text-green-400' : 'text-yellow-400'}
        />
        <StatCard
          label="Confirmed Registrations"
          value={funnel.confirmed_registrations.toLocaleString()}
          sub={`/ ${funnel.target_registrations.toLocaleString()} target`}
          color="text-indigo-400"
        />
        <StatCard
          label="Identified External People"
          value={funnel.identified_external_people.toLocaleString()}
          sub={`/ ${funnel.target_identified.toLocaleString()} target`}
          color="text-blue-400"
        />
        <StatCard
          label="Net Marketing Spend"
          value={`₹${funnel.total_net_spend_inr.toLocaleString()}`}
          sub={`/ ₹${funnel.budget_approved_inr.toLocaleString()} budget`}
          color="text-gray-300"
        />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Cost per Verified Attendee" value={`₹${funnel.cpa}`} sub="Net spend / unique verified" />
        <StatCard label="Cost per Registration" value={`₹${funnel.cpr}`} sub="Net spend / total registrations" />
        <StatCard label="Show-up Rate" value={`${funnel.confirmed_to_admitted}%`} sub="Confirmed → Admitted" color={funnel.confirmed_to_admitted >= 80 ? 'text-green-400' : 'text-yellow-400'} />
        <StatCard label="Cancelled Registrations" value={funnel.cancelled_registrations.toLocaleString()} sub={`${funnel.waitlisted_registrations} waitlisted`} color="text-red-400" />
      </div>

      {/* Funnel stages + Conversion rates */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <h3 className="text-sm font-semibold text-gray-300 mb-3">Acquisition Funnel</h3>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={funnelStages} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
              <XAxis type="number" tick={{ fill: '#6b7280', fontSize: 11 }} tickFormatter={v => v >= 1000 ? `${(v/1000).toFixed(1)}k` : String(v)} />
              <YAxis type="category" dataKey="name" tick={{ fill: '#9ca3af', fontSize: 11 }} width={100} />
              <Tooltip contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8 }} formatter={(v: any) => [Number(v).toLocaleString(), '']} />
              <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                {funnelStages.map((entry, i) => <Cell key={i} fill={entry.color} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card>
          <h3 className="text-sm font-semibold text-gray-300 mb-3">Stage-to-Stage Conversion Rates</h3>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={conversionRates}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
              <XAxis dataKey="stage" tick={{ fill: '#6b7280', fontSize: 10 }} angle={-20} textAnchor="end" height={50} />
              <YAxis tick={{ fill: '#6b7280', fontSize: 11 }} tickFormatter={v => `${v}%`} domain={[0, 100]} />
              <Tooltip contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8 }} formatter={(v: any) => [`${v}%`, 'Conversion']} />
              <Bar dataKey="rate" fill="#6366f1" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      {/* Daily reg starts trend */}
      {trends && trends.length > 0 && (
        <Card>
          <h3 className="text-sm font-semibold text-gray-300 mb-3">Daily Registration Starts Trend</h3>
          <ResponsiveContainer width="100%" height={160}>
            <LineChart data={trends}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
              <XAxis dataKey="date" tick={{ fill: '#6b7280', fontSize: 10 }} tickFormatter={v => v.slice(5)} />
              <YAxis tick={{ fill: '#6b7280', fontSize: 11 }} />
              <Tooltip contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8 }} />
              <Line type="monotone" dataKey="value" stroke="#6366f1" dot={false} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      )}

      {/* Definitions */}
      <Card className="bg-gray-900/50">
        <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">Metric Definitions</h3>
        <ul className="text-xs text-gray-600 space-y-1">
          <li>⭐ <strong className="text-gray-400">Verified Unique External Attendees</strong>: COUNT(DISTINCT person_id) WHERE result=admitted AND verification=verified AND person_type=external. This is the North Star metric.</li>
          <li>📊 <strong className="text-gray-400">Net Spend</strong>: SUM(marketing_spend_inr) including negative credit adjustments (4 rows, ₹-6,500 total).</li>
          <li>🎯 <strong className="text-gray-400">Confirmed</strong>: Latest effective registration_history status per registration_id = confirmed, external persons only.</li>
          <li>📌 <strong className="text-gray-400">Cancelled</strong>: 183 external registrants whose latest status is cancelled — excluded from show-up rate denominator.</li>
        </ul>
      </Card>
    </div>
  );
}
