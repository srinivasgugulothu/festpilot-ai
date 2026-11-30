"""
FestPilot AI — Python Analytics & AI Copilot Server
Serves deterministic SQLite analytics + Gemini function calling + local fallback.
Run: python server.py (port 3001 by default)
"""
import os
import sys
import json
import sqlite3
import uuid
import re
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs
from datetime import datetime, timedelta, timezone

def load_dotenv():
    env_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.env')
    if os.path.exists(env_path):
        with open(env_path, 'r', encoding='utf-8') as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith('#') or '=' not in line:
                    continue
                k, v = line.split('=', 1)
                os.environ.setdefault(k.strip(), v.strip())

load_dotenv()

DB_PATH = os.environ.get('SQLITE_DB_PATH') or os.path.join(os.path.dirname(__file__), 'data', 'festpilot.sqlite')
IST = timezone(timedelta(hours=5, minutes=30))
PORT = int(os.environ.get('ANALYTICS_PORT', 3001))

VALID_WORKSPACES = {'historical', 'sandbox', 'future'}
VALID_METRICS = {
    'impressions', 'clicks', 'landing_page_sessions',
    'registration_starts', 'marketing_spend_inr', 'reported_reach'
}
INJECTION_PATTERNS = [
    r'ignore\s+(all\s+)?previous\s+instructions',
    r'system\s+prompt',
    r'drop\s+table',
    r'delete\s+from',
    r'union\s+select',
    r';\s*--',
]


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def safe_div(n, d, decimals=2):
    if not d:
        return 0.0
    return round(n / d, decimals)


def pct(n, d):
    return round(n * 100 / d, 1) if d else 0.0


def eod(iso_date):
    d = str(iso_date)[:10]
    return f"{d}T23:59:59+05:30"


def check_injection(text):
    low = text.lower()
    for pat in INJECTION_PATTERNS:
        if re.search(pat, low):
            return True
    return False


# ─── ANALYTICS FUNCTIONS ───────────────────────────────────────────────────────

def get_funnel_snapshot(workspace, as_of_date=None):
    if workspace not in VALID_WORKSPACES:
        raise ValueError(f'Invalid workspace: {workspace}')
    eod_str = eod(as_of_date) if as_of_date else '9999-12-31T23:59:59+05:30'
    date_str = eod_str[:10]
    conn = get_db()
    try:
        target = conn.execute(
            "SELECT * FROM targets WHERE workspace_id=? AND effective_at<=? ORDER BY effective_at DESC LIMIT 1",
            (workspace, eod_str)
        ).fetchone()

        spend_row = conn.execute(
            "SELECT COALESCE(SUM(marketing_spend_inr),0) AS s FROM daily_marketing WHERE workspace_id=? AND activity_date<=?",
            (workspace, date_str)
        ).fetchone()

        act_row = conn.execute(
            "SELECT COALESCE(SUM(impressions),0) AS imp, COALESCE(SUM(clicks),0) AS clk, "
            "COALESCE(SUM(reported_reach),0) AS reach, COALESCE(SUM(landing_page_sessions),0) AS sess, "
            "COALESCE(SUM(registration_starts),0) AS reg_starts "
            "FROM daily_marketing WHERE workspace_id=? AND activity_date<=?",
            (workspace, date_str)
        ).fetchone()

        ppl_row = conn.execute(
            "SELECT COUNT(*) AS cnt FROM people WHERE workspace_id=? AND person_type='external' AND first_seen_at<=?",
            (workspace, eod_str)
        ).fetchone()

        reg_row = conn.execute(
            "SELECT COUNT(DISTINCT r.person_id) AS cnt FROM registrations r JOIN people p "
            "ON p.workspace_id=r.workspace_id AND p.person_id=r.person_id "
            "WHERE r.workspace_id=? AND r.registered_at<=? AND p.person_type='external'",
            (workspace, eod_str)
        ).fetchone()

        status_rows = conn.execute(
            """SELECT rh.status, COUNT(*) AS cnt
            FROM (SELECT registration_id, MAX(effective_at) AS me FROM registration_history
                  WHERE workspace_id=? AND effective_at<=? GROUP BY registration_id) latest
            JOIN registration_history rh ON rh.workspace_id=? AND rh.registration_id=latest.registration_id AND rh.effective_at=latest.me
            JOIN people p ON p.workspace_id=? AND p.person_id=rh.person_id
            WHERE p.person_type='external' GROUP BY rh.status""",
            (workspace, eod_str, workspace, workspace)
        ).fetchall()
        sm = {r['status']: r['cnt'] for r in status_rows}

        vis_row = conn.execute(
            "SELECT COUNT(DISTINCT c.person_id) AS cnt FROM checkins c "
            "JOIN people p ON p.workspace_id=c.workspace_id AND p.person_id=c.person_id "
            "WHERE c.workspace_id=? AND c.occurred_at<=? AND c.result='admitted' AND c.verification='verified' AND p.person_type='external'",
            (workspace, eod_str)
        ).fetchone()

        walkin_row = conn.execute(
            "SELECT COUNT(DISTINCT c.person_id) AS cnt FROM checkins c "
            "JOIN people p ON p.workspace_id=c.workspace_id AND p.person_id=c.person_id "
            "WHERE c.workspace_id=? AND c.occurred_at<=? AND c.result='admitted' AND c.verification='verified' "
            "AND p.person_type='external' AND (c.campaign_id IS NULL OR c.campaign_id='')",
            (workspace, eod_str)
        ).fetchone()

        t = dict(target) if target else {}
        imp = act_row['imp']; clk = act_row['clk']; sess = act_row['sess']
        reg_starts = act_row['reg_starts']; spend = spend_row['s']
        identified = ppl_row['cnt']; regs_total = reg_row['cnt']
        confirmed = sm.get('confirmed', 0); cancelled = sm.get('cancelled', 0)
        waitlisted = sm.get('waitlisted', 0); interested = sm.get('interested', 0)
        visitors = vis_row['cnt']
        walkins = walkin_row['cnt']

        return {
            'as_of': as_of_date or 'current',
            'workspace': workspace,
            'target_version': t.get('target_version', 'N/A'),
            'budget_approved_inr': t.get('marketing_budget_inr', 0),
            'target_identified': t.get('identified_external_people_goal', 0),
            'target_registrations': t.get('registration_goal', 0),
            'target_visitors': t.get('unique_external_visitors_goal', 0),
            'total_impressions': imp, 'total_clicks': clk, 'total_reported_reach': act_row['reach'],
            'total_landing_sessions': sess, 'total_reg_starts': reg_starts,
            'identified_external_people': identified,
            'registrations_total': regs_total, 'confirmed_registrations': confirmed,
            'cancelled_registrations': cancelled, 'waitlisted_registrations': waitlisted,
            'interested_registrations': interested,
            'verified_unique_external_visitors': visitors,
            'campaign_attributed_visitors': visitors - walkins,
            'walkin_visitors': walkins,
            'total_net_spend_inr': round(spend, 2),
            'ctr': pct(clk, imp),
            'visit_to_reg_start': pct(reg_starts, sess),
            'reg_start_to_registration': pct(regs_total, reg_starts),
            'confirmed_rate': pct(confirmed, regs_total),
            'confirmed_to_admitted': pct(visitors - walkins, confirmed),
            'overall_show_up_incl_walkins': pct(visitors, confirmed),
            'overall_conversion': pct(visitors, identified),
            'cpr': safe_div(spend, regs_total),
            'cpa': safe_div(spend, visitors),
            'cpi': safe_div(spend, identified),
            'freshness': datetime.now(IST).isoformat(timespec='seconds'),
        }
    finally:
        conn.close()


def get_campaign_metrics(workspace, as_of_date=None):
    if workspace not in VALID_WORKSPACES:
        raise ValueError(f'Invalid workspace: {workspace}')
    eod_str = eod(as_of_date) if as_of_date else '9999-12-31T23:59:59+05:30'
    date_str = eod_str[:10]
    conn = get_db()
    try:
        campaigns = conn.execute("SELECT * FROM campaigns WHERE workspace_id=? ORDER BY campaign_id", (workspace,)).fetchall()
        result = []
        for camp in campaigns:
            cid = camp['campaign_id']
            act = conn.execute(
                "SELECT COALESCE(SUM(impressions),0) AS imp, COALESCE(SUM(clicks),0) AS clk, "
                "COALESCE(SUM(reported_reach),0) AS reach, COALESCE(SUM(landing_page_sessions),0) AS sess, "
                "COALESCE(SUM(registration_starts),0) AS reg_starts, COALESCE(SUM(marketing_spend_inr),0) AS spend "
                "FROM daily_marketing WHERE workspace_id=? AND campaign_id=? AND activity_date<=?",
                (workspace, cid, date_str)
            ).fetchone()
            ppl = conn.execute(
                "SELECT COUNT(*) AS cnt FROM people WHERE workspace_id=? AND first_campaign_id=? AND person_type='external' AND first_seen_at<=?",
                (workspace, cid, eod_str)
            ).fetchone()
            regs = conn.execute(
                "SELECT COUNT(DISTINCT r.person_id) AS cnt FROM registrations r JOIN people p ON p.workspace_id=r.workspace_id AND p.person_id=r.person_id "
                "WHERE r.workspace_id=? AND r.campaign_id=? AND r.registered_at<=? AND p.person_type='external'",
                (workspace, cid, eod_str)
            ).fetchone()
            statuses = conn.execute(
                """SELECT rh.status, COUNT(*) AS cnt
                FROM (SELECT registration_id, MAX(effective_at) AS me FROM registration_history
                      WHERE workspace_id=? AND effective_at<=? GROUP BY registration_id) latest
                JOIN registration_history rh ON rh.workspace_id=? AND rh.registration_id=latest.registration_id AND rh.effective_at=latest.me
                JOIN people p ON p.workspace_id=? AND p.person_id=rh.person_id
                WHERE rh.campaign_id=? AND p.person_type='external' GROUP BY rh.status""",
                (workspace, eod_str, workspace, workspace, cid)
            ).fetchall()
            sm = {r['status']: r['cnt'] for r in statuses}
            visitors = conn.execute(
                "SELECT COUNT(DISTINCT c.person_id) AS cnt FROM checkins c JOIN people p ON p.workspace_id=c.workspace_id AND p.person_id=c.person_id "
                "WHERE c.workspace_id=? AND c.campaign_id=? AND c.occurred_at<=? AND c.result='admitted' AND c.verification='verified' AND p.person_type='external'",
                (workspace, cid, eod_str)
            ).fetchone()

            imp = act['imp']; clk = act['clk']; sess = act['sess']
            reg_starts = act['reg_starts']; spend = act['spend']
            identified = ppl['cnt']; regs_total = regs['cnt']
            confirmed = sm.get('confirmed', 0); v = visitors['cnt']
            cpa_val = safe_div(spend, v)

            impact = min(10, round((v / 400) * 10))
            confidence = min(10, round(pct(v, confirmed) / 10))
            ease = min(10, round((200 / (cpa_val or 200)) * 5))
            ice = round((impact + confidence + ease) / 3, 1)

            result.append({
                'campaign_id': cid,
                'campaign_name': camp['campaign_name'],
                'channel': camp['channel'],
                'owner_name': camp['owner_name'],
                'allocated_budget_inr': camp['allocated_budget_inr'],
                'status': camp['status'],
                'impressions': imp, 'clicks': clk, 'reported_reach': act['reach'],
                'landing_sessions': sess, 'reg_starts': reg_starts,
                'net_spend_inr': round(spend, 2),
                'identified_people': identified, 'registrations': regs_total,
                'confirmed': confirmed, 'cancelled': sm.get('cancelled', 0),
                'waitlisted': sm.get('waitlisted', 0),
                'verified_attendees': v,
                'ctr': pct(clk, imp), 'visit_to_start': pct(reg_starts, sess),
                'start_to_reg': pct(regs_total, reg_starts),
                'confirmed_rate': pct(confirmed, regs_total),
                'show_up_rate': pct(v, confirmed),
                'cpi': safe_div(spend, identified),
                'cpr': safe_div(spend, regs_total),
                'cpa': cpa_val,
                'ice_impact': impact, 'ice_confidence': confidence,
                'ice_ease': ease, 'ice_score': ice,
            })
        return result
    finally:
        conn.close()


def update_campaign_sandbox(workspace, campaign_id, allocated_budget_inr=None, spend_delta_inr=None, status=None):
    if workspace == 'historical':
        raise ValueError('Historical workspace is immutable (read-only)')
    if workspace not in VALID_WORKSPACES:
        raise ValueError('Invalid workspace')
    conn = get_db()
    try:
        camp = conn.execute("SELECT * FROM campaigns WHERE workspace_id=? AND campaign_id=?", (workspace, campaign_id)).fetchone()
        if not camp:
            raise ValueError(f'Campaign {campaign_id} not found in {workspace}')
        if allocated_budget_inr is not None:
            conn.execute(
                "UPDATE campaigns SET allocated_budget_inr=? WHERE workspace_id=? AND campaign_id=?",
                (float(allocated_budget_inr), workspace, campaign_id)
            )
        if status is not None:
            conn.execute(
                "UPDATE campaigns SET status=? WHERE workspace_id=? AND campaign_id=?",
                (str(status), workspace, campaign_id)
            )
        if spend_delta_inr is not None and float(spend_delta_inr) != 0:
            adj_id = f"ADJ-{campaign_id}-{uuid.uuid4().hex[:6].upper()}"
            today = datetime.now(IST).strftime('%Y-%m-%d')
            conn.execute(
                "INSERT INTO daily_marketing VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (workspace, adj_id, campaign_id, camp['campaign_name'], camp['owner_id'],
                 camp['owner_name'], today, 0, 0, 0, 0, 0, float(spend_delta_inr), 'sandbox_adjustment')
            )
        conn.commit()
        return {'ok': True, 'campaign_id': campaign_id}
    finally:
        conn.close()


def get_daily_trend(workspace, metric, campaign_id=None):
    if metric not in VALID_METRICS:
        raise ValueError(f'Invalid metric: {metric}')
    conn = get_db()
    try:
        if campaign_id:
            rows = conn.execute(
                f"SELECT activity_date AS date, SUM({metric}) AS value FROM daily_marketing "
                f"WHERE workspace_id=? AND campaign_id=? GROUP BY activity_date ORDER BY activity_date",
                (workspace, campaign_id)
            ).fetchall()
        else:
            rows = conn.execute(
                f"SELECT activity_date AS date, SUM({metric}) AS value FROM daily_marketing "
                f"WHERE workspace_id=? GROUP BY activity_date ORDER BY activity_date",
                (workspace,)
            ).fetchall()
        return [{'date': r['date'], 'value': round(r['value'] or 0, 2)} for r in rows]
    finally:
        conn.close()


def get_status_timeline(workspace):
    conn = get_db()
    try:
        rows = conn.execute(
            "SELECT substr(effective_at,1,10) AS date, status, COUNT(*) AS cnt "
            "FROM registration_history WHERE workspace_id=? GROUP BY date, status ORDER BY date",
            (workspace,)
        ).fetchall()
        mp = {}
        for r in rows:
            d = r['date']
            if d not in mp:
                mp[d] = {'date': d, 'confirmed': 0, 'cancelled': 0, 'waitlisted': 0}
            if r['status'] in mp[d]:
                mp[d][r['status']] = r['cnt']
        return sorted(mp.values(), key=lambda x: x['date'])
    finally:
        conn.close()


def run_simulation(workspace, params):
    capacity = int(params.get('capacity', 4500))
    funnel = get_funnel_snapshot(workspace)
    base_conf = float(params.get('base_confirmed') or funnel['confirmed_registrations'] or 2500)
    raw_rate = float(params.get('confirmed_to_attended') or funnel['confirmed_to_admitted'] or 77.0)
    att_rate = min(1.0, max(0.0, raw_rate / 100.0))
    budget = float(params.get('budget_inr') or funnel['budget_approved_inr'] or 300000)
    recovery_lift = float(params.get('recovery_lift_pct') or 0) / 100.0
    reallocation_amount = float(params.get('reallocation_amount') or 0)
    # Optional reallocation effect: shifting ₹20k from ₹337 CPA to ₹69 CPA yields ~230 incremental attendees in base case
    realloc_attendees = max(0, round(reallocation_amount / 75.0 - reallocation_amount / 337.14)) if reallocation_amount > 0 else 0

    scenarios = [('downside', 0.80), ('base', 1.00), ('stretch', 1.18)]
    results = []
    for scenario, mult in scenarios:
        rec = 1.0 + recovery_lift * mult
        proj_conf = round(base_conf * rec * mult)
        proj_att = min(capacity, round(proj_conf * att_rate) + round(realloc_attendees * mult))
        results.append({
            'scenario': scenario,
            'projected_identified': round((params.get('base_identified') or funnel['identified_external_people'] or 3625) * mult),
            'projected_registrations': round((params.get('base_registrations') or funnel['registrations_total'] or 2800) * mult),
            'projected_confirmed': proj_conf,
            'projected_attendees': proj_att,
            'incremental_attendees': max(0, proj_att - funnel['verified_unique_external_visitors']),
            'total_spend': budget,
            'cpa_projected': safe_div(budget, proj_att),
            'within_capacity': proj_att <= capacity,
            'capacity': capacity,
        })
    return results


def get_tasks(workspace):
    conn = get_db()
    try:
        rows = conn.execute(
            "SELECT * FROM tasks WHERE workspace_id=? ORDER BY "
            "CASE priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, deadline ASC",
            (workspace,)
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def upsert_task(workspace, task, confirmation_token=None):
    if workspace == 'historical':
        raise ValueError('Historical workspace is immutable (read-only)')
    if workspace not in VALID_WORKSPACES:
        raise ValueError('Invalid workspace')
    if not task.get('title') or not task.get('owner_name'):
        raise ValueError('Task title and owner_name are required')
    conn = get_db()
    now = datetime.now(IST).isoformat(timespec='seconds')
    try:
        if confirmation_token:
            existing = conn.execute(
                "SELECT id FROM copilot_audit_log WHERE confirmation_token=? AND status='executed'",
                (confirmation_token,)
            ).fetchone()
            if existing:
                raise ValueError('Duplicate or stale confirmation token: task already created.')

        conn.execute(
            "INSERT INTO tasks (workspace_id,task_id,title,campaign_id,owner_name,deadline,budget_inr,priority,status,kpi_target,rationale,source,created_at,updated_at) "
            "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) "
            "ON CONFLICT(workspace_id,task_id) DO UPDATE SET "
            "title=excluded.title, campaign_id=excluded.campaign_id, owner_name=excluded.owner_name, "
            "deadline=excluded.deadline, budget_inr=excluded.budget_inr, priority=excluded.priority, "
            "status=excluded.status, kpi_target=excluded.kpi_target, rationale=excluded.rationale, "
            "source=excluded.source, updated_at=excluded.updated_at",
            (workspace, task['task_id'], task['title'], task.get('campaign_id'), task['owner_name'],
             task.get('deadline', '2025-04-10'), float(task.get('budget_inr', 0)), task.get('priority', 'medium'),
             task.get('status', 'todo'), task.get('kpi_target', 'TBD'), task.get('rationale'),
             task.get('source', 'manual'), task.get('created_at', now), now)
        )
        if confirmation_token:
            conn.execute(
                "INSERT INTO copilot_audit_log (workspace_id, action_type, confirmation_token, payload_json, status, created_at) "
                "VALUES (?, 'create_task', ?, ?, 'executed', ?)",
                (workspace, confirmation_token, json.dumps(task), now)
            )
        conn.commit()
    finally:
        conn.close()


def delete_task(workspace, task_id):
    if workspace == 'historical':
        raise ValueError('Historical workspace is immutable (read-only)')
    conn = get_db()
    try:
        conn.execute("DELETE FROM tasks WHERE workspace_id=? AND task_id=?", (workspace, task_id))
        conn.commit()
    finally:
        conn.close()


def get_experiments(workspace):
    conn = get_db()
    try:
        rows = conn.execute("SELECT * FROM experiments WHERE workspace_id=? ORDER BY updated_at DESC", (workspace,)).fetchall()
        result = []
        for r in rows:
            d = dict(r)
            ctrl = d.get('control_conversion_pct', 0) or 0
            treat = d.get('treatment_conversion_pct', 0) or 0
            d['uplift_pct'] = round((treat - ctrl) / ctrl * 100, 1) if ctrl > 0 else 0.0
            result.append(d)
        return result
    finally:
        conn.close()


def upsert_experiment(workspace, exp):
    if workspace == 'historical':
        raise ValueError('Historical workspace is immutable (read-only)')
    conn = get_db()
    now = datetime.now(IST).isoformat(timespec='seconds')
    try:
        conn.execute(
            "INSERT INTO experiments (workspace_id,experiment_id,title,campaign_id,hypothesis,control_group,treatment_group,"
            "sample_size_control,sample_size_treatment,control_conversion_pct,treatment_conversion_pct,"
            "leading_indicator,guardrail_metric,decision,notes,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) "
            "ON CONFLICT(workspace_id,experiment_id) DO UPDATE SET "
            "title=excluded.title, hypothesis=excluded.hypothesis, control_conversion_pct=excluded.control_conversion_pct, "
            "treatment_conversion_pct=excluded.treatment_conversion_pct, decision=excluded.decision, notes=excluded.notes, updated_at=excluded.updated_at",
            (workspace, exp['experiment_id'], exp['title'], exp.get('campaign_id'),
             exp['hypothesis'], exp['control_group'], exp['treatment_group'],
             exp.get('sample_size_control', 0), exp.get('sample_size_treatment', 0),
             exp.get('control_conversion_pct', 0), exp.get('treatment_conversion_pct', 0),
             exp['leading_indicator'], exp['guardrail_metric'], exp.get('decision', 'running'),
             exp.get('notes'), now)
        )
        conn.commit()
    finally:
        conn.close()


def reset_sandbox():
    conn = get_db()
    tables = ['events', 'targets', 'campaigns', 'daily_marketing', 'people', 'interest_events',
              'registrations', 'registration_history', 'checkins', 'experiments', 'tasks']
    try:
        for t in tables:
            conn.execute(f"DELETE FROM {t} WHERE workspace_id='sandbox'")
            cols_rows = conn.execute(f"PRAGMA table_info({t})").fetchall()
            cols = [c[1] for c in cols_rows if c[1] != 'workspace_id']
            cols_str = ','.join(cols)
            conn.execute(f"INSERT OR IGNORE INTO {t} (workspace_id,{cols_str}) SELECT 'sandbox',{cols_str} FROM {t} WHERE workspace_id='historical'")
        conn.commit()
        return {'ok': True, 'message': 'Sandbox reset to historical baseline'}
    finally:
        conn.close()


def get_anomalies(workspace):
    conn = get_db()
    try:
        row = conn.execute("SELECT data_anomalies_json FROM workspace_metadata WHERE workspace_id=?", (workspace,)).fetchone()
        return json.loads(row['data_anomalies_json']) if row else {}
    finally:
        conn.close()


# ─── LOCAL AI FALLBACK (DETERMINISTIC + GROUNDED + TASK PREVIEW) ─────────────

def local_ai_fallback(messages, workspace, as_of_date=None):
    q = messages[-1].get('content', '').lower()
    if check_injection(q):
        return {
            'reply': '🛡️ **Security Guard**: Prompt-injection or raw SQL pattern detected. I only execute allowlisted, parameterized analytics tools over the active workspace.',
            'task_preview': None,
        }

    # Check for date mention like 2025-02-28 or 2025-03-15
    date_match = re.search(r'(202[56]-\d{2}-\d{2})', q)
    eff_date = date_match.group(1) if date_match else as_of_date

    funnel = get_funnel_snapshot(workspace, eff_date)
    campaigns = get_campaign_metrics(workspace, eff_date)
    anomalies = get_anomalies(workspace)
    exps = get_experiments(workspace)

    # Unsupported / out-of-scope questions (honest handling of uncertainty)
    unsupported_terms = ['weather', 'rain', 'temperature', 'gender', 'age', 'cgpa', 'hostel', 'ticket price', 'revenue', 'sponsorship', 'email address', 'phone number', 'college name', 'which college']
    if any(t in q for t in unsupported_terms):
        return {
            'reply': (
                "⚠️ **Insufficient Evidence in Dataset**\n\n"
                "The current dataset (`Attendee Dataset.xlsx`) does not contain fields for that question "
                "(e.g., no college names, demographics, ticket revenue, sponsorship amounts, contact PII, or weather data).\n\n"
                "**Available source tables**: `events`, `targets`, `campaigns`, `daily_marketing`, `people` (`person_type`, `first_touch_source`), "
                "`interest_events`, `registrations`, `registration_history`, `checkins` (`result`, `verification`, `source`).\n\n"
                "Please rephrase using available campaign, funnel, or check-in dimensions."
            ),
            'task_preview': None,
        }

    sorted_cpa = sorted([c for c in campaigns if c['cpa'] > 0], key=lambda x: x['cpa'])
    sorted_ice = sorted(campaigns, key=lambda x: x['ice_score'], reverse=True)
    worst_c = sorted([c for c in campaigns if c['cpa'] > 0], key=lambda x: x['cpa'], reverse=True)[0] if campaigns else None
    best_c = sorted_cpa[0] if sorted_cpa else None

    # 1. Reallocation / simulation / pilot / task recommendation
    if any(w in q for w in ['reallocat', 'simulat', 'pilot', 'recommend', 'create task', '20k', '20,000']):
        sim = run_simulation(workspace if workspace != 'historical' else 'sandbox', {
            'budget_inr': funnel['budget_approved_inr'] or 300000,
            'reallocation_amount': 20000,
            'recovery_lift_pct': 6,
            'confirmed_to_attended': funnel['confirmed_to_admitted'] or 77.0,
        })
        base_s = next((s for s in sim if s['scenario'] == 'base'), sim[0])
        down_s = next((s for s in sim if s['scenario'] == 'downside'), sim[0])
        stretch_s = next((s for s in sim if s['scenario'] == 'stretch'), sim[0])

        preview = {
            'task_id': f"TSK-AI-{uuid.uuid4().hex[:5].upper()}",
            'title': 'Pilot: Reallocate ₹20k from Creator Partners to Student Referrals',
            'campaign_id': 'C05',
            'owner_name': 'Dev Malhotra',
            'deadline': '2025-04-05',
            'budget_inr': 20000,
            'priority': 'high',
            'status': 'todo',
            'kpi_target': 'CPA <= ₹75 & +200 incremental verified attendees',
            'rationale': f"Creator Partners CPA is ₹{worst_c['cpa'] if worst_c else 337.14} vs Student Referrals CPA ₹{best_c['cpa'] if best_c else 69.09}.",
            'confirmation_token': uuid.uuid4().hex,
        }
        return {
            'reply': (
                f"### 🔮 Diagnosis, Simulation & Pilot Recommendation ({workspace})\n\n"
                f"**1. Diagnosis (Facts)**:\n"
                f"- **Least efficient**: `{worst_c['campaign_name']}` at **₹{worst_c['cpa']:,.2f} CPA** (₹{worst_c['net_spend_inr']:,.0f} spend → {worst_c['verified_attendees']} verified attendees).\n"
                f"- **Strongest efficiency**: `{best_c['campaign_name']}` at **₹{best_c['cpa']:,.2f} CPA** ({best_c['show_up_rate']}% confirmed-to-admitted).\n\n"
                f"**2. Simulation (₹20,000 Reallocation + 6% Recovery Lift)**:\n"
                f"- **Downside (0.80×)**: {down_s['projected_attendees']:,} attendees (CPA ₹{down_s['cpa_projected']})\n"
                f"- **Base (1.00×)**: **{base_s['projected_attendees']:,} attendees** (CPA ₹{base_s['cpa_projected']})\n"
                f"- **Stretch (1.18×)**: {stretch_s['projected_attendees']:,} attendees (CPA ₹{stretch_s['cpa_projected']})\n\n"
                f"**3. Uncertainty**: Assumes marginal referral CPA stays near ₹75 without saturation; actual causal uplift requires a 2-week control/treatment pilot.\n\n"
                f"**4. Proposed Task Preview**: Review and click **Confirm & Create Task** below to persist to Execution Manager."
            ),
            'task_preview': preview if workspace != 'historical' else None,
        }

    # 2. Bottleneck diagnosis
    if any(w in q for w in ['bottleneck', 'diagnos', 'paid social', 'no-show', 'drop']):
        paid = next((c for c in campaigns if c['campaign_id'] == 'C02'), worst_c)
        return {
            'reply': (
                f"### 🔍 Bottleneck Diagnosis ({workspace}, as of {funnel['as_of']})\n\n"
                f"1. **Paid Social Show-Up Drop-off (`C02`)**: Acquired **{paid['identified_people']}** identified people and **{paid['confirmed']}** confirmed registrations, "
                f"but only **{paid['verified_attendees']}** checked in (**{paid['show_up_rate']}%** show-up rate vs 91.7% for College Partnerships). "
                f"That is **{paid['confirmed'] - paid['verified_attendees']} confirmed no-shows**.\n"
                f"2. **Creator Partners Unit Economics (`C03`)**: Net spend ₹{worst_c['net_spend_inr']:,.0f} yielded {worst_c['verified_attendees']} attendees (**₹{worst_c['cpa']:,.2f} CPA**).\n"
                f"3. **Post-Registration Leakage**: {funnel['cancelled_registrations']} cancelled + {funnel['waitlisted_registrations']} waitlisted external registrations.\n\n"
                f"*Source: `campaigns`, `daily_marketing`, `registration_history` (latest status), and `checkins` (admitted+verified+external).*"
            ),
            'task_preview': None,
        }

    # 3. Least efficient / worst campaign
    if any(w in q for w in ['worst', 'least efficient', 'lowest', 'highest cpa']):
        return {
            'reply': (
                f"### 📊 Least Efficient vs Stronger Campaign ({workspace})\n\n"
                f"- **Least Efficient**: **{worst_c['campaign_name']} (`{worst_c['campaign_id']}`)** — **₹{worst_c['cpa']:,.2f} CPA** "
                f"(₹{worst_c['net_spend_inr']:,.0f} net spend, {worst_c['verified_attendees']} verified attendees, {worst_c['show_up_rate']}% show-up).\n"
                f"- **Strongest by CPA**: **{best_c['campaign_name']} (`{best_c['campaign_id']}`)** — **₹{best_c['cpa']:,.2f} CPA** "
                f"(₹{best_c['net_spend_inr']:,.0f} net spend, {best_c['verified_attendees']} verified attendees, {best_c['show_up_rate']}% show-up).\n"
                f"- **Ratio**: `{worst_c['campaign_name']}` is **{safe_div(worst_c['cpa'], best_c['cpa'], 1)}×** more expensive per verified attendee.\n\n"
                f"*Formula: CPA = Net Spend / Verified Unique External Attendees.*"
            ),
            'task_preview': None,
        }

    # 4. Data quality / anomalies
    if any(w in q for w in ['anomal', 'quality', 'duplicate', 'clean', 'internal', 'test', 'staff']):
        dups = anomalies.get('duplicate_ids_removed', {})
        non_ext = anomalies.get('non_external_people', {})
        return {
            'reply': (
                f"### 🧹 Data Quality & Reconciliation Report\n\n"
                f"- **Duplicate IDs Removed**: Daily Marketing ({len(dups.get('daily_marketing', []))}), "
                f"Registration History ({len(dups.get('registration_history', []))}), Check-ins ({len(dups.get('checkins', []))}).\n"
                f"- **Non-External Participants Excluded**: {non_ext.get('internal', 0)} internal, {non_ext.get('staff', 0)} staff, {non_ext.get('test', 0)} test.\n"
                f"- **Negative Spend Credit Rows**: {anomalies.get('negative_spend_credit_rows', 0)} rows included in net spend.\n"
                f"- **Walk-ins Reconciled**: {funnel['walkin_visitors']} verified external walk-ins + {funnel['campaign_attributed_visitors']} campaign-attributed = **{funnel['verified_unique_external_visitors']:,}** total.\n"
            ),
            'task_preview': None,
        }

    # 5. Experiments
    if any(w in q for w in ['experiment', 'a/b', 'test', 'uplift']):
        lines = '\n'.join(f"- **{e['title']}** (`{e['decision'].upper()}`): Control {e['control_conversion_pct']}% → Treatment {e['treatment_conversion_pct']}% ({'+' if e['uplift_pct']>=0 else ''}{e['uplift_pct']}%)" for e in exps)
        return {
            'reply': f"### 🧪 Experiment Lab Summary ({workspace})\n\n{lines}",
            'task_preview': None,
        }

    # 6. Funnel / snapshot / gap / default
    gap = funnel['target_visitors'] - funnel['verified_unique_external_visitors']
    return {
        'reply': (
            f"### 📈 Growth Snapshot (`{workspace}` · as of `{funnel['as_of']}`)\n\n"
            f"- **Target Plan**: {funnel['target_version']} (Approved Budget: ₹{funnel['budget_approved_inr']:,.0f})\n"
            f"- **Verified Unique External Attendees ⭐**: **{funnel['verified_unique_external_visitors']:,}** / {funnel['target_visitors']:,} target "
            f"(Gap: {gap:,}; {funnel['campaign_attributed_visitors']:,} campaign + {funnel['walkin_visitors']} walk-ins)\n"
            f"- **Identified External**: {funnel['identified_external_people']:,} / {funnel['target_identified']:,} | "
            f"**Registered**: {funnel['registrations_total']:,} / {funnel['target_registrations']:,} | "
            f"**Confirmed**: {funnel['confirmed_registrations']:,}\n"
            f"- **Net Spend**: ₹{funnel['total_net_spend_inr']:,.0f} | **CPA**: ₹{funnel['cpa']} | **CPR**: ₹{funnel['cpr']}\n"
            f"- **Best CPA**: `{best_c['campaign_name'] if best_c else 'N/A'}` (₹{best_c['cpa'] if best_c else 0}) | "
            f"**Worst CPA**: `{worst_c['campaign_name'] if worst_c else 'N/A'}` (₹{worst_c['cpa'] if worst_c else 0})"
        ),
        'task_preview': None,
    }


# ─── GEMINI FUNCTION CALLING ──────────────────────────────────────────────────

GEMINI_TOOLS = [
    {"name":"get_funnel_snapshot","description":"Get acquisition funnel metrics as of an optional YYYY-MM-DD IST date.","parameters":{"type":"object","properties":{"workspace":{"type":"string","enum":["historical","sandbox","future"]},"as_of_date":{"type":"string"}},"required":["workspace"]}},
    {"name":"get_campaign_metrics","description":"Get per-campaign spend, conversions, CPA and ICE scores.","parameters":{"type":"object","properties":{"workspace":{"type":"string","enum":["historical","sandbox","future"]},"as_of_date":{"type":"string"}},"required":["workspace"]}},
    {"name":"get_daily_trend","description":"Get daily time-series for a metric.","parameters":{"type":"object","properties":{"workspace":{"type":"string","enum":["historical","sandbox","future"]},"metric":{"type":"string","enum":list(VALID_METRICS)},"campaign_id":{"type":"string"}},"required":["workspace","metric"]}},
    {"name":"run_simulation","description":"Simulate downside/base/stretch scenarios.","parameters":{"type":"object","properties":{"workspace":{"type":"string","enum":["sandbox","future"]},"budget_inr":{"type":"number"},"reallocation_amount":{"type":"number"},"recovery_lift_pct":{"type":"number"},"confirmed_to_attended":{"type":"number"}},"required":["workspace","budget_inr"]}},
    {"name":"get_experiments","description":"List experiments with uplift and decisions.","parameters":{"type":"object","properties":{"workspace":{"type":"string","enum":["historical","sandbox","future"]}},"required":["workspace"]}},
    {"name":"get_tasks","description":"List execution tasks.","parameters":{"type":"object","properties":{"workspace":{"type":"string"}},"required":["workspace"]}},
    {"name":"get_anomalies","description":"Return data quality and reconciliation anomalies.","parameters":{"type":"object","properties":{"workspace":{"type":"string"}},"required":["workspace"]}},
]


def execute_tool(name, args, workspace):
    ws = args.get('workspace', workspace)
    if ws not in VALID_WORKSPACES:
        raise ValueError(f'Invalid workspace: {ws}')
    if name == 'get_funnel_snapshot':
        return get_funnel_snapshot(ws, args.get('as_of_date'))
    elif name == 'get_campaign_metrics':
        return get_campaign_metrics(ws, args.get('as_of_date'))
    elif name == 'get_daily_trend':
        return get_daily_trend(ws, args['metric'], args.get('campaign_id'))
    elif name == 'run_simulation':
        return run_simulation(ws, args)
    elif name == 'get_experiments':
        return get_experiments(ws)
    elif name == 'get_tasks':
        return get_tasks(ws)
    elif name == 'get_anomalies':
        return get_anomalies(ws)
    raise ValueError(f'Unknown tool: {name}')


def call_gemini(messages, workspace, as_of_date=None):
    import urllib.request
    last_text = messages[-1].get('content', '')
    if check_injection(last_text):
        return local_ai_fallback(messages, workspace, as_of_date)

    api_key = os.environ.get('GEMINI_API_KEY', '').strip()
    model = os.environ.get('GEMINI_MODEL', 'gemini-2.0-flash')
    if not api_key:
        return local_ai_fallback(messages, workspace, as_of_date)

    system_prompt = f"""You are FestPilot AI, Growth PM Analyst for CampusFest 2025 (Bengaluru).
North Star: verified unique external attendees (admitted+verified check-ins, external person_type, deduplicated by person_id).
Active workspace: "{workspace}". Always call tools to fetch live database numbers; never hardcode metrics.
Distinguish facts from assumptions/hypotheses. Acknowledge insufficient evidence if the dataset lacks a requested field.
Never create tasks directly without user confirmation."""

    contents = [{'role': 'model' if m.get('role') == 'assistant' else 'user', 'parts': [{'text': m.get('content', '')}]} for m in messages]

    for _ in range(5):
        body = json.dumps({
            'system_instruction': {'parts': [{'text': system_prompt}]},
            'contents': contents,
            'tools': [{'function_declarations': GEMINI_TOOLS}],
            'generation_config': {'temperature': 0.1, 'max_output_tokens': 2048}
        }).encode('utf-8')
        req = urllib.request.Request(
            f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}',
            data=body, headers={'Content-Type': 'application/json'}, method='POST'
        )
        try:
            with urllib.request.urlopen(req, timeout=25) as resp:
                data = json.loads(resp.read().decode('utf-8'))
        except Exception as e:
            fb = local_ai_fallback(messages, workspace, as_of_date)
            fb['reply'] += f"\n\n⚠️ *Gemini unavailable ({str(e)[:80]}) — deterministic fallback used.*"
            return fb

        parts = data.get('candidates', [{}])[0].get('content', {}).get('parts', [])
        fn_calls = [p['functionCall'] for p in parts if 'functionCall' in p]
        texts = [p['text'] for p in parts if 'text' in p]
        if not fn_calls:
            return {'reply': '\n'.join(texts) or local_ai_fallback(messages, workspace, as_of_date)['reply'], 'task_preview': None}

        tool_results = []
        for fc in fn_calls:
            try:
                result = execute_tool(fc['name'], fc.get('args', {}), workspace)
            except Exception as e:
                result = {'error': str(e)}
            tool_results.append({'functionResponse': {'name': fc['name'], 'response': {'result': result}}})
        contents = contents + [{'role': 'model', 'parts': parts}, {'role': 'user', 'parts': tool_results}]

    return local_ai_fallback(messages, workspace, as_of_date)


# ─── HTTP SERVER ──────────────────────────────────────────────────────────────

class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def send_json(self, data, status=200):
        body = json.dumps(data).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(body)

    def send_error_json(self, msg, status=400):
        self.send_json({'error': msg}, status)

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        qs = parse_qs(parsed.query)
        ws = qs.get('workspace', ['historical'])[0]
        as_of = qs.get('as_of', [None])[0]
        metric = qs.get('metric', ['impressions'])[0]
        cid = qs.get('campaign_id', [None])[0]
        typ = qs.get('type', ['daily'])[0]

        if ws not in VALID_WORKSPACES:
            return self.send_error_json('Invalid workspace')
        try:
            if parsed.path == '/api/funnel':
                return self.send_json(get_funnel_snapshot(ws, as_of))
            elif parsed.path == '/api/campaigns':
                return self.send_json(get_campaign_metrics(ws, as_of))
            elif parsed.path == '/api/trends':
                if typ == 'status_timeline':
                    return self.send_json(get_status_timeline(ws))
                return self.send_json(get_daily_trend(ws, metric, cid))
            elif parsed.path == '/api/tasks':
                return self.send_json(get_tasks(ws))
            elif parsed.path == '/api/experiments':
                return self.send_json(get_experiments(ws))
            elif parsed.path == '/api/anomalies':
                return self.send_json(get_anomalies(ws))
            elif parsed.path == '/api/health':
                return self.send_json({'status': 'ok', 'db': DB_PATH, 'time': datetime.now(IST).isoformat()})
            else:
                return self.send_error_json('Not found', 404)
        except Exception as e:
            return self.send_error_json(str(e), 500)

    def do_POST(self):
        parsed = urlparse(self.path)
        length = int(self.headers.get('Content-Length', 0))
        body = json.loads(self.rfile.read(length) or b'{}')
        qs = parse_qs(parsed.query)
        ws = qs.get('workspace', [body.get('workspace', 'sandbox')])[0]

        try:
            if parsed.path == '/api/simulate':
                params = body.get('params', body)
                return self.send_json(run_simulation(ws, params))
            elif parsed.path == '/api/campaigns/update':
                return self.send_json(update_campaign_sandbox(
                    ws, body['campaign_id'],
                    body.get('allocated_budget_inr'),
                    body.get('spend_delta_inr'),
                    body.get('status'),
                ))
            elif parsed.path == '/api/tasks':
                token = body.pop('confirmation_token', None)
                upsert_task(ws, body, confirmation_token=token)
                return self.send_json({'ok': True})
            elif parsed.path == '/api/experiments':
                upsert_experiment(ws, body)
                return self.send_json({'ok': True})
            elif parsed.path == '/api/sandbox-reset':
                return self.send_json(reset_sandbox())
            elif parsed.path == '/api/copilot':
                messages = body.get('messages', [])
                workspace = body.get('workspace', 'historical')
                as_of_date = body.get('as_of_date')
                if not messages:
                    return self.send_error_json('messages required')
                last = messages[-1].get('content', '')
                if len(last) > 4000:
                    return self.send_error_json('Message too long')
                res = call_gemini(messages, workspace, as_of_date)
                using_gemini = bool(os.environ.get('GEMINI_API_KEY', '').strip())
                return self.send_json({'reply': res['reply'], 'task_preview': res.get('task_preview'), 'using_gemini': using_gemini})
            else:
                return self.send_error_json('Not found', 404)
        except ValueError as e:
            return self.send_error_json(str(e), 400)
        except Exception as e:
            return self.send_error_json(str(e), 500)

    def do_DELETE(self):
        parsed = urlparse(self.path)
        length = int(self.headers.get('Content-Length', 0))
        body = json.loads(self.rfile.read(length) or b'{}')
        qs = parse_qs(parsed.query)
        ws = qs.get('workspace', [body.get('workspace', 'sandbox')])[0]
        try:
            if parsed.path == '/api/tasks':
                delete_task(ws, body['task_id'])
                return self.send_json({'ok': True})
            else:
                return self.send_error_json('Not found', 404)
        except Exception as e:
            return self.send_error_json(str(e), 500)


if __name__ == '__main__':
    if not os.path.exists(DB_PATH):
        print(f'ERROR: Database not found at {DB_PATH}')
        print('Run: python scripts/import_dataset.py')
        sys.exit(1)
    print(f'FestPilot Analytics Server running on http://localhost:{PORT}')
    HTTPServer(('localhost', PORT), Handler).serve_forever()
