'use client';
import { useState } from 'react';
import { useApi, apiFetch } from '@/lib/api';
import { Card, Badge, Spinner, Alert, Select, Table, Input, Button } from '@/components/ui';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, RadarChart, PolarGrid, PolarAngleAxis, Radar } from 'recharts';

interface Campaign {
  campaign_id: string; campaign_name: string; channel: string; owner_name: string;
  allocated_budget_inr: number; impressions: number; clicks: number;
  landing_sessions: number; reg_starts: number; net_spend_inr: number;
  identified_people: number; registrations: number; confirmed: number;
  cancelled: number; waitlisted: number; verified_attendees: number;
  ctr: number; visit_to_start: number; start_to_reg: number;
  confirmed_rate: number; show_up_rate: number; cpi: number; cpr: number; cpa: number;
  ice_impact: number; ice_confidence: number; ice_ease: number; ice_score: number;
}

type SortKey = 'cpa' | 'verified_attendees' | 'ice_score' | 'net_spend_inr' | 'show_up_rate';

export default function CampaignIntelligence({ workspace }: { workspace: string }) {
  const { data: campaigns, loading, error, refetch } = useApi<Campaign[]>(`/api/campaigns?workspace=${workspace}`);
  const [sortKey, setSortKey] = useState<SortKey>('ice_score');
  const [channelFilter, setChannelFilter] = useState('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [allocInput, setAllocInput] = useState('');
  const [spendDelta, setSpendDelta] = useState('');
  const [saving, setSaving] = useState(false);

  if (loading) return <Spinner />;
  if (error) return <div className="p-6"><Alert type="error">{error}</Alert></div>;
  if (!campaigns?.length) return <div className="p-6"><Alert type="info">No campaign data for this workspace.</Alert></div>;

  const channels = ['all', ...Array.from(new Set(campaigns.map(c => c.channel)))];
  const filtered = channelFilter === 'all' ? campaigns : campaigns.filter(c => c.channel === channelFilter);
  const sorted = [...filtered].sort((a, b) =>
    sortKey === 'cpa' ? a.cpa - b.cpa : b[sortKey] - a[sortKey]
  );

  const selectedCamp = campaigns.find(c => c.campaign_id === selected);

  async function saveCampaignEdit() {
    if (!selectedCamp || workspace === 'historical') return;
    setSaving(true);
    try {
      await apiFetch(`/api/campaigns/update?workspace=${workspace}`, {
        method: 'POST',
        body: JSON.stringify({
          campaign_id: selectedCamp.campaign_id,
          allocated_budget_inr: allocInput ? parseFloat(allocInput) : undefined,
          spend_delta_inr: spendDelta ? parseFloat(spendDelta) : undefined,
        }),
      });
      setSpendDelta('');
      setAllocInput('');
      await refetch();
    } catch (e: any) {
      alert(e.message);
    } finally {
      setSaving(false);
    }
  }

  const efficiencyData = campaigns.map(c => ({
    name: c.campaign_name.replace(' Partners', '').replace(' Referrals', ' Ref.'),
    cpa: c.cpa, ice: c.ice_score, attendees: c.verified_attendees,
  }));

  const radarData = selectedCamp ? [
    { metric: 'Impact', value: selectedCamp.ice_impact * 10 },
    { metric: 'Confidence', value: selectedCamp.ice_confidence * 10 },
    { metric: 'Ease', value: selectedCamp.ice_ease * 10 },
    { metric: 'Show-up', value: selectedCamp.show_up_rate },
    { metric: 'Reg Rate', value: selectedCamp.start_to_reg },
    { metric: 'CTR', value: Math.min(100, selectedCamp.ctr * 10) },
  ] : [];

  function iceColor(score: number) {
    if (score >= 8) return 'green';
    if (score >= 6) return 'yellow';
    return 'red';
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="text-xl font-bold text-white">Campaign Intelligence</h2>
        <div className="flex gap-2">
          <Select
            value={channelFilter}
            onChange={setChannelFilter}
            options={channels.map(ch => ({ value: ch, label: ch === 'all' ? 'All Channels' : ch }))}
          />
          <Select
            value={sortKey}
            onChange={v => setSortKey(v as SortKey)}
            options={[
              { value: 'ice_score', label: 'Sort: ICE Score' },
              { value: 'verified_attendees', label: 'Sort: Verified Attendees' },
              { value: 'cpa', label: 'Sort: CPA (lowest first)' },
              { value: 'net_spend_inr', label: 'Sort: Net Spend' },
              { value: 'show_up_rate', label: 'Sort: Show-up Rate' },
            ]}
          />
        </div>
      </div>

      {/* CPA comparison */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <h3 className="text-sm font-semibold text-gray-300 mb-3">Cost per Verified Attendee by Campaign</h3>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={efficiencyData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
              <XAxis dataKey="name" tick={{ fill: '#6b7280', fontSize: 10 }} angle={-15} textAnchor="end" height={45} />
              <YAxis tick={{ fill: '#6b7280', fontSize: 11 }} tickFormatter={v => `₹${v}`} />
              <Tooltip contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8 }} formatter={(v: any) => [`₹${v}`, 'CPA']} />
              <Bar dataKey="cpa" fill="#6366f1" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card>
          <h3 className="text-sm font-semibold text-gray-300 mb-3">Verified Attendees by Campaign</h3>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={efficiencyData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
              <XAxis dataKey="name" tick={{ fill: '#6b7280', fontSize: 10 }} angle={-15} textAnchor="end" height={45} />
              <YAxis tick={{ fill: '#6b7280', fontSize: 11 }} />
              <Tooltip contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8 }} formatter={(v: any) => [v, 'Attendees']} />
              <Bar dataKey="attendees" fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      {/* Campaign table */}
      <Card>
        <h3 className="text-sm font-semibold text-gray-300 mb-3">Campaign Breakdown (click row for drill-down)</h3>
        <Table
          headers={['Campaign', 'Channel', 'Spend', 'Attendees', 'CPA', 'CPR', 'Show-up', 'Cancelled', 'ICE']}
          rows={sorted.map(c => [
            <button key={c.campaign_id} onClick={() => setSelected(selected === c.campaign_id ? null : c.campaign_id)} className="text-left font-medium text-indigo-300 hover:text-indigo-200">
              {c.campaign_name}
            </button>,
            <Badge key="ch" color="blue">{c.channel}</Badge>,
            `₹${c.net_spend_inr.toLocaleString()}`,
            <span key="att" className="font-semibold text-white">{c.verified_attendees}</span>,
            <span key="cpa" className={c.cpa > 200 ? 'text-red-400' : c.cpa < 100 ? 'text-green-400' : 'text-yellow-400'}>₹{c.cpa}</span>,
            `₹${c.cpr}`,
            <span key="sup" className={c.show_up_rate >= 85 ? 'text-green-400' : c.show_up_rate < 70 ? 'text-red-400' : 'text-yellow-400'}>{c.show_up_rate}%</span>,
            <span key="can" className="text-red-400">{c.cancelled}</span>,
            <Badge key="ice" color={iceColor(c.ice_score)}>{c.ice_score}</Badge>,
          ])}
        />
      </Card>

      {/* Drill-down */}
      {selectedCamp && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card>
            <h3 className="text-sm font-semibold text-gray-300 mb-1">{selectedCamp.campaign_name} — Funnel</h3>
            <p className="text-xs text-gray-600 mb-3">Owner: {selectedCamp.owner_name} · Allocated: ₹{selectedCamp.allocated_budget_inr.toLocaleString()}</p>
            <div className="space-y-2">
              {[
                ['Impressions', selectedCamp.impressions.toLocaleString(), ''],
                ['Clicks (CTR ' + selectedCamp.ctr + '%)', selectedCamp.clicks.toLocaleString(), ''],
                ['Landing Sessions', selectedCamp.landing_sessions.toLocaleString(), ''],
                ['Reg Starts (' + selectedCamp.visit_to_start + '% session→start)', selectedCamp.reg_starts.toLocaleString(), ''],
                ['Registrations (' + selectedCamp.start_to_reg + '% start→reg)', selectedCamp.registrations.toLocaleString(), ''],
                ['Confirmed (' + selectedCamp.confirmed_rate + '%)', String(selectedCamp.confirmed), ''],
                ['Waitlisted', String(selectedCamp.waitlisted), ''],
                ['Cancelled', String(selectedCamp.cancelled), ''],
                ['Verified Attendees (' + selectedCamp.show_up_rate + '% show-up)', String(selectedCamp.verified_attendees), ''],
              ].map(([label, val]) => (
                <div key={label} className="flex justify-between items-center py-1 border-b border-gray-800/50">
                  <span className="text-xs text-gray-400">{label}</span>
                  <span className="text-sm font-semibold text-white">{val}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 p-3 bg-gray-800/50 rounded-lg">
              <p className="text-xs text-yellow-300 font-medium">
                {selectedCamp.cpa > 200
                  ? `⚠️ High CPA (₹${selectedCamp.cpa}) — consider reallocating budget to lower-CPA campaigns.`
                  : selectedCamp.show_up_rate < 70
                  ? `⚠️ Low show-up rate (${selectedCamp.show_up_rate}%) — attendance recovery intervention recommended.`
                  : `✅ Efficient campaign — CPA ₹${selectedCamp.cpa}, ICE ${selectedCamp.ice_score}.`}
              </p>
            </div>
            {workspace !== 'historical' && (
              <div className="mt-4 pt-3 border-t border-gray-800 space-y-2">
                <p className="text-xs font-semibold text-indigo-300">Edit Sandbox Campaign Data</p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className="text-xs text-gray-500 mb-1">New Allocated Budget (₹)</p>
                    <Input value={allocInput} onChange={setAllocInput} type="number" placeholder={String(selectedCamp.allocated_budget_inr)} />
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 mb-1">Spend Adjustment Delta (₹)</p>
                    <Input value={spendDelta} onChange={setSpendDelta} type="number" placeholder="e.g. -20000 or 20000" />
                  </div>
                </div>
                <Button size="sm" onClick={saveCampaignEdit} disabled={saving || (!allocInput && !spendDelta)}>
                  {saving ? 'Updating...' : 'Apply & Recalculate'}
                </Button>
              </div>
            )}
          </Card>

          <Card>
            <h3 className="text-sm font-semibold text-gray-300 mb-3">ICE Radar</h3>
            <ResponsiveContainer width="100%" height={220}>
              <RadarChart data={radarData}>
                <PolarGrid stroke="#374151" />
                <PolarAngleAxis dataKey="metric" tick={{ fill: '#9ca3af', fontSize: 11 }} />
                <Radar dataKey="value" stroke="#6366f1" fill="#6366f1" fillOpacity={0.3} />
                <Tooltip contentStyle={{ background: '#111827', border: '1px solid #374151' }} />
              </RadarChart>
            </ResponsiveContainer>
          </Card>
        </div>
      )}
    </div>
  );
}
