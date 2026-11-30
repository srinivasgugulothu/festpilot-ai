'use client';
import { useState } from 'react';
import { useApi, apiFetch } from '@/lib/api';
import { Card, Badge, Button, Input, Spinner, Alert, Select, Table } from '@/components/ui';

interface Experiment {
  experiment_id: string; title: string; campaign_id?: string;
  hypothesis: string; control_group: string; treatment_group: string;
  sample_size_control: number; sample_size_treatment: number;
  control_conversion_pct: number; treatment_conversion_pct: number;
  leading_indicator: string; guardrail_metric: string;
  decision: string; notes?: string; uplift_pct: number; updated_at: string;
}

const EMPTY: Partial<Experiment> = {
  experiment_id: '', title: '', hypothesis: '', control_group: '', treatment_group: '',
  sample_size_control: 100, sample_size_treatment: 100,
  control_conversion_pct: 0, treatment_conversion_pct: 0,
  leading_indicator: '', guardrail_metric: '', decision: 'running', notes: '',
};

function decisionColor(d: string) {
  if (d === 'scale') return 'green';
  if (d === 'stop') return 'red';
  if (d === 'running') return 'blue';
  return 'gray';
}

export default function ExperimentLab({ workspace }: { workspace: string }) {
  const { data: experiments, loading, error, refetch } = useApi<Experiment[]>(`/api/experiments?workspace=${workspace}`);
  const [form, setForm] = useState<Partial<Experiment>>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const isReadonly = workspace === 'historical';

  async function save() {
    if (isReadonly) return;
    setSaving(true);
    try {
      const id = form.experiment_id || `EXP-${Date.now()}`;
      await apiFetch(`/api/experiments?workspace=${workspace}`, {
        method: 'POST',
        body: JSON.stringify({ ...form, experiment_id: id }),
      });
      setForm(EMPTY); setShowForm(false); refetch();
    } catch (e: any) { alert(e.message); }
    finally { setSaving(false); }
  }

  function editExp(e: Experiment) { setForm(e); setShowForm(true); }

  if (loading) return <Spinner />;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Experiment Lab</h2>
          <p className="text-sm text-gray-500">Track hypotheses, control/treatment groups, uplift and decisions.</p>
        </div>
        {!isReadonly && (
          <Button onClick={() => { setForm(EMPTY); setShowForm(true); }}>+ New Experiment</Button>
        )}
      </div>

      {error && <Alert type="error">{error}</Alert>}
      {isReadonly && <Alert type="info">Switch to Sandbox or Future workspace to create/edit experiments.</Alert>}

      {/* Seed experiments summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { title: 'Two-Sided Squad Referral', uplift: '+11.5pp', decision: 'scale', cpa_impact: '₹69 → ₹58 projected', evidence: 'n=200+200, 8-week run' },
          { title: 'T-48h WhatsApp Reconfirmation', uplift: '+14.5pp', decision: 'scale', cpa_impact: 'Paid Social show-up 50%→64.5%', evidence: 'n=290+290' },
          { title: 'Creator LP Mid-Funnel', uplift: '+3.5pp', decision: 'stop', cpa_impact: 'CPA ₹295 vs ₹69 referral', evidence: 'n=245+245' },
        ].map(e => (
          <Card key={e.title} className={e.decision === 'scale' ? 'border-green-900' : 'border-red-900/50'}>
            <div className="flex items-center justify-between mb-2">
              <Badge color={decisionColor(e.decision)}>{e.decision.toUpperCase()}</Badge>
              <span className={`text-sm font-bold ${e.decision === 'scale' ? 'text-green-400' : 'text-red-400'}`}>{e.uplift}</span>
            </div>
            <h3 className="text-sm font-semibold text-white">{e.title}</h3>
            <p className="text-xs text-gray-500 mt-1">{e.cpa_impact}</p>
            <p className="text-xs text-gray-600 mt-0.5">{e.evidence}</p>
          </Card>
        ))}
      </div>

      {/* Experiments list */}
      {experiments && experiments.length > 0 && (
        <Card>
          <h3 className="text-sm font-semibold text-gray-300 mb-3">All Experiments</h3>
          <Table
            headers={['Title', 'Control', 'Treatment', 'Control Rate', 'Treatment Rate', 'Uplift', 'Leading Indicator', 'Decision', '']}
            rows={experiments.map(e => [
              <span key="t" className="font-medium text-white">{e.title}</span>,
              <span key="c" className="text-xs text-gray-400">{e.control_group.slice(0, 30)}{e.control_group.length > 30 ? '…' : ''}</span>,
              <span key="tr" className="text-xs text-gray-400">{e.treatment_group.slice(0, 30)}{e.treatment_group.length > 30 ? '…' : ''}</span>,
              `${e.control_conversion_pct}%`,
              `${e.treatment_conversion_pct}%`,
              <span key="up" className={e.uplift_pct >= 0 ? 'text-green-400 font-bold' : 'text-red-400 font-bold'}>
                {e.uplift_pct >= 0 ? '+' : ''}{e.uplift_pct}%
              </span>,
              <span key="li" className="text-xs text-gray-400">{e.leading_indicator.slice(0, 25)}</span>,
              <Badge key="dec" color={decisionColor(e.decision)}>{e.decision}</Badge>,
              !isReadonly ? (
                <Button key="edit" size="sm" variant="ghost" onClick={() => editExp(e)}>Edit</Button>
              ) : null,
            ])}
          />
        </Card>
      )}

      {/* ICE scoring reference for growth bets */}
      <Card className="bg-gray-900/50">
        <h3 className="text-xs font-semibold text-gray-500 uppercase mb-3">Growth Bets — Evidence-Backed ICE Ranking</h3>
        <Table
          headers={['Growth Bet', 'Budget', 'Hypothesis', 'KPI', 'Guardrail', 'Scale Threshold', 'Stop Threshold']}
          rows={[
            ['College Partnerships + Ambassadors', '₹90k', 'MoU with 15+ Bengaluru colleges → 900 identifications, 45% reg rate', '≥400 verified attendees', 'No-show < 20%', 'CPV ≤ ₹100', 'CPV > ₹200 or reg rate < 25%'],
            ['Student Referrals (Squad Pass)', '₹65k', '2+1 priority pass lifts viral coefficient to 1.4 → 350+ referral regs', 'Referral CPA ≤ ₹80', 'Opt-out < 3%', 'Ref. coefficient ≥ 1.3', 'Coefficient < 1.0 after 2 weeks'],
            ['Attendance Recovery / Reconfirmation', '₹25k', 'T-48h QR WhatsApp nudge lifts show-up 82%→90%', 'Show-up ≥ 88%', 'Unsubscribe < 4%', 'Net incremental ≥ 150', 'Show-up change < +3pp'],
            ['Community-Led Distribution', '₹55k', 'Discord/WhatsApp seeding → 500 identified @ CPA ≤ ₹110', 'Identified ≥ 400', 'Spam reports < 0.1%', 'CPA ≤ ₹110', 'CPA > ₹200 by week 4'],
            ['High-Intent Digital Acquisition', '₹45k', 'Retargeting proven-interest segments → reg-start rate ≥ 18%', 'Reg-start ≥ 15%', 'CTR > 1.5%', 'Reg-start ≥ 18%', 'CTR < 1% after 2 weeks'],
          ].map(row => row.map(c => <span key={String(c)} className="text-xs">{c}</span>))}
        />
      </Card>

      {/* Experiment form */}
      {showForm && !isReadonly && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-white">{form.experiment_id ? 'Edit Experiment' : 'New Experiment'}</h3>
              <Button variant="ghost" size="sm" onClick={() => setShowForm(false)}>✕</Button>
            </div>
            <div className="space-y-3">
              {[
                ['Experiment ID', 'experiment_id', 'text', 'EXP-01'],
                ['Title', 'title', 'text', 'e.g. Squad Referral A/B Test'],
                ['Hypothesis', 'hypothesis', 'text', '...'],
                ['Control Group', 'control_group', 'text', 'Baseline: ...'],
                ['Treatment Group', 'treatment_group', 'text', 'Treatment: ...'],
                ['Control Conversion %', 'control_conversion_pct', 'number', '0'],
                ['Treatment Conversion %', 'treatment_conversion_pct', 'number', '0'],
                ['Sample Size (Control)', 'sample_size_control', 'number', '100'],
                ['Sample Size (Treatment)', 'sample_size_treatment', 'number', '100'],
                ['Leading Indicator', 'leading_indicator', 'text', '...'],
                ['Guardrail Metric', 'guardrail_metric', 'text', '...'],
                ['Notes', 'notes', 'text', '...'],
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
                <p className="text-xs text-gray-500 mb-1">Decision</p>
                <Select value={form.decision ?? 'running'} onChange={v => setForm(f => ({ ...f, decision: v }))}
                  options={[
                    { value: 'running', label: 'Running' }, { value: 'scale', label: 'Scale' },
                    { value: 'stop', label: 'Stop' }, { value: 'iterate', label: 'Iterate' },
                  ]} />
              </div>
            </div>
            <div className="flex gap-2 mt-4">
              <Button onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save Experiment'}</Button>
              <Button variant="ghost" onClick={() => setShowForm(false)}>Cancel</Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
