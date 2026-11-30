import os
import sys
import json
import sqlite3
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
NS = {'main': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
XLSX_PATH = os.path.join(ROOT_DIR, 'Attendee Dataset.xlsx')
DB_PATH = os.path.join(ROOT_DIR, 'data', 'festpilot.sqlite')
SCHEMA_PATH = os.path.join(ROOT_DIR, 'supabase', 'schema.sql')


def excel_serial_to_ist_iso(val: str, date_only: bool = False) -> str:
    if val is None or str(val).strip() == '':
        return ''
    num = float(val)
    base = datetime(1899, 12, 30, tzinfo=IST)
    dt = base + timedelta(days=num)
    if date_only:
        return dt.strftime('%Y-%m-%d')
    return dt.isoformat(timespec='seconds')


def read_sheet(z: zipfile.ZipFile, idx: int, shared_strings: list) -> tuple:
    root = ET.fromstring(z.read(f'xl/worksheets/sheet{idx}.xml'))
    rows = []
    headers = {}
    blank_rows = 0
    for r_idx, r in enumerate(root.findall('.//main:row', NS)):
        row_vals = {}
        for c in r.findall('main:c', NS):
            ref = c.attrib.get('r', '')
            col = ''.join(ch for ch in ref if ch.isalpha())
            t = c.attrib.get('t')
            v = c.find('main:v', NS)
            if v is not None:
                val = shared_strings[int(v.text)] if t == 's' else v.text
            else:
                is_el = c.find('main:is', NS)
                val = ''.join(x.text or '' for x in is_el.findall('.//main:t', NS)) if is_el is not None else ''
            row_vals[col] = val
        if r_idx == 0:
            headers = row_vals
        else:
            record = {h: row_vals.get(col, '') for col, h in headers.items() if h}
            if any(str(v).strip() != '' for v in record.values()):
                rows.append(record)
            else:
                blank_rows += 1
    return rows, blank_rows


def dedup_by_id(rows: list, key: str) -> tuple:
    seen = {}
    dups = []
    for r in rows:
        k = str(r.get(key, '')).strip()
        if not k:
            continue
        if k in seen:
            dups.append(k)
        else:
            seen[k] = r
    return list(seen.values()), dups


def main():
    if not os.path.exists(XLSX_PATH):
        print(f'ERROR: Dataset not found at {XLSX_PATH}', file=sys.stderr)
        sys.exit(1)

    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)

    with zipfile.ZipFile(XLSX_PATH) as z:
        wb = ET.fromstring(z.read('xl/workbook.xml'))
        sheets = [(s.attrib['name'], s.attrib['sheetId']) for s in wb.findall('.//main:sheet', NS)]
        ss = [
            ''.join(t.text or '' for t in si.findall('.//main:t', NS))
            for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('main:si', NS)
        ]
        raw = {}
        blank_counts = {}
        for idx, (name, _) in enumerate(sheets, 1):
            rows, blanks = read_sheet(z, idx, ss)
            raw[name] = rows
            blank_counts[name] = blanks

    dm, dm_dups = dedup_by_id(raw['Daily Marketing'], 'activity_id')
    people, ppl_dups = dedup_by_id(raw['People'], 'person_id')
    ie, ie_dups = dedup_by_id(raw['Interest and Engagement'], 'interaction_id')
    regs, reg_dups = dedup_by_id(raw['Registrations'], 'registration_id')
    reghist, rh_dups = dedup_by_id(raw['Registration History'], 'history_id')
    checkins, chk_dups = dedup_by_id(raw['Check-ins'], 'event_id')

    anomalies = {
        'blank_rows_skipped': blank_counts,
        'duplicate_ids_removed': {
            'daily_marketing': dm_dups,
            'people': ppl_dups,
            'interest_events': ie_dups,
            'registrations': reg_dups,
            'registration_history': rh_dups,
            'checkins': chk_dups,
        },
        'negative_spend_credit_rows': sum(1 for r in dm if float(r.get('marketing_spend_inr') or 0) < 0),
        'non_external_people': {
            'internal': sum(1 for p in people if p.get('person_type') == 'internal'),
            'staff': sum(1 for p in people if p.get('person_type') == 'staff'),
            'test': sum(1 for p in people if p.get('person_type') == 'test'),
        },
        'unverified_or_denied_checkins': {
            'denied': sum(1 for c in checkins if c.get('result') == 'denied'),
            'pending_unverified': sum(1 for c in checkins if c.get('result') == 'pending' or c.get('verification') != 'verified'),
        },
    }

    conn = sqlite3.connect(DB_PATH)
    with open(SCHEMA_PATH, 'r', encoding='utf-8') as f:
        schema_sql = f.read()
    # Adapt Postgres-only syntax if any (none needed for standard SQLite except AUTOINCREMENT is fine)
    conn.executescript(schema_sql)

    now_iso = datetime.now(IST).isoformat(timespec='seconds')
    anomalies_str = json.dumps(anomalies)

    # Seed workspace metadata
    workspaces = [
        ('historical', 'Historical (Immutable)', 'Original CampusFest 2025 dataset (read-only audit baseline)', 1, now_iso, anomalies_str),
        ('sandbox', 'Sandbox (Editable)', 'Editable copy of CampusFest 2025 for testing interventions & reset', 0, now_iso, anomalies_str),
        ('future', 'Future Festival (Bengaluru 2026)', 'Labelled simulation workspace for Bengaluru 8-week growth plan', 0, now_iso, anomalies_str),
    ]
    conn.executemany(
        'INSERT INTO workspace_metadata VALUES (?, ?, ?, ?, ?, ?)',
        workspaces
    )

    # Initial allocated budgets per campaign (aligned with 300k revised plan / 274k actual)
    default_alloc = {
        'C01': 45000.0,
        'C02': 95000.0,
        'C03': 60000.0,
        'C04': 35000.0,
        'C05': 25000.0,
        'C06': 20000.0,
        'C07': 20000.0,
    }

    for ws_id in ['historical', 'sandbox']:
        for e in raw['Event']:
            conn.execute(
                'INSERT INTO events VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                (
                    ws_id,
                    e['event_name'],
                    excel_serial_to_ist_iso(e['history_start'], date_only=True),
                    excel_serial_to_ist_iso(e['history_end'], date_only=True),
                    excel_serial_to_ist_iso(e['event_starts_at']),
                    excel_serial_to_ist_iso(e['event_ends_at']),
                    e['timezone'],
                    e['currency'],
                    int(float(e.get('fictional') or 1)),
                ),
            )

        for t in raw['Targets']:
            conn.execute(
                'INSERT INTO targets VALUES (?, ?, ?, ?, ?, ?, ?)',
                (
                    ws_id,
                    excel_serial_to_ist_iso(t['effective_at']),
                    int(float(t['identified_external_people_goal'])),
                    int(float(t['registration_goal'])),
                    int(float(t['unique_external_visitors_goal'])),
                    float(t['marketing_budget_inr']),
                    t['target_version'],
                ),
            )

        for c in raw['Campaigns']:
            cid = c['campaign_id']
            conn.execute(
                'INSERT INTO campaigns VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                (
                    ws_id,
                    cid,
                    c['campaign_name'],
                    c['channel'],
                    c['target_audience'],
                    c['objective'],
                    c['owner_id'],
                    c['owner_name'],
                    excel_serial_to_ist_iso(c['created_at']),
                    excel_serial_to_ist_iso(c['planned_start_at']),
                    excel_serial_to_ist_iso(c['planned_end_at']),
                    default_alloc.get(cid, 0.0),
                    'active',
                ),
            )

        conn.executemany(
            'INSERT INTO daily_marketing VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
                (
                    ws_id,
                    r['activity_id'],
                    r['campaign_id'],
                    r['campaign_name'],
                    r['owner_id'],
                    r['owner_name'],
                    excel_serial_to_ist_iso(r['activity_date'], date_only=True),
                    int(float(r['impressions'] or 0)),
                    int(float(r['clicks'] or 0)),
                    int(float(r['reported_reach'] or 0)),
                    int(float(r['landing_page_sessions'] or 0)),
                    int(float(r['registration_starts'] or 0)),
                    float(r['marketing_spend_inr'] or 0),
                    r['platform'],
                )
                for r in dm
            ],
        )

        conn.executemany(
            'INSERT INTO people VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
                (
                    ws_id,
                    p['person_id'],
                    p['person_name'],
                    p['person_type'],
                    excel_serial_to_ist_iso(p['first_seen_at']),
                    p['first_touch_source'],
                    p['first_campaign_id'] or None,
                    p['first_campaign_name'] or None,
                    p['owner_id'] or None,
                    p['owner_name'] or None,
                )
                for p in people
            ],
        )

        conn.executemany(
            'INSERT INTO interest_events VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
                (
                    ws_id,
                    r['interaction_id'],
                    r['person_id'],
                    r['person_name'],
                    r['campaign_id'] or None,
                    r['campaign_name'] or None,
                    r['owner_id'] or None,
                    r['owner_name'] or None,
                    excel_serial_to_ist_iso(r['occurred_at']),
                    r['event_type'],
                    r['detail'] or None,
                )
                for r in ie
            ],
        )

        conn.executemany(
            'INSERT INTO registrations VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
                (
                    ws_id,
                    r['registration_id'],
                    r['person_id'],
                    r['person_name'],
                    r['campaign_id'] or None,
                    r['campaign_name'] or None,
                    r['owner_id'] or None,
                    r['owner_name'] or None,
                    excel_serial_to_ist_iso(r['registered_at']),
                )
                for r in regs
            ],
        )

        conn.executemany(
            'INSERT INTO registration_history VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
                (
                    ws_id,
                    r['history_id'],
                    r['registration_id'],
                    r['person_id'],
                    r['person_name'],
                    r['campaign_id'] or None,
                    r['campaign_name'] or None,
                    r['owner_id'] or None,
                    r['owner_name'] or None,
                    excel_serial_to_ist_iso(r['effective_at']),
                    r['status'],
                )
                for r in reghist
            ],
        )

        conn.executemany(
            'INSERT INTO checkins VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
                (
                    ws_id,
                    r['event_id'],
                    r['person_id'],
                    r['person_name'],
                    r['registration_id'] or None,
                    r['campaign_id'] or None,
                    r['campaign_name'] or None,
                    r['owner_id'] or None,
                    r['owner_name'] or None,
                    excel_serial_to_ist_iso(r['occurred_at']),
                    r['result'],
                    r['verification'],
                    r['source'],
                )
                for r in checkins
            ],
        )

    # Seed Future Festival (Bengaluru 2026) labelled simulation workspace
    conn.execute(
        'INSERT INTO events VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ('future', 'CampusFest Bengaluru 2026 (Simulated)', '2026-02-01', '2026-04-05', '2026-04-04T10:00:00+05:30', '2026-04-05T20:00:00+05:30', 'Asia/Kolkata', 'INR', 1),
    )
    conn.execute(
        'INSERT INTO targets VALUES (?, ?, ?, ?, ?, ?, ?)',
        ('future', '2026-02-01T09:00:00+05:30', 6200, 4400, 3200, 300000.0, 'Bengaluru 8-Week Base Plan'),
    )
    future_campaigns = [
        ('future', 'F01', 'College Partnerships + Ambassadors', 'ambassadors', 'Bengaluru engineering & degree college clubs', 'Drive high-intent cohort registrations via 15+ campuses', 'T03', 'Meera Iyer', '2026-02-01T09:00:00+05:30', '2026-02-05T09:00:00+05:30', '2026-04-05T20:00:00+05:30', 90000.0, 'active'),
        ('future', 'F02', 'Student Referrals (Squad Pass)', 'referrals', 'Registered students inviting 2-3 peers', 'Compound peer-to-peer viral registrations', 'T06', 'Dev Malhotra', '2026-02-01T09:00:00+05:30', '2026-02-12T09:00:00+05:30', '2026-04-05T20:00:00+05:30', 65000.0, 'active'),
        ('future', 'F03', 'Community-Led Distribution', 'community', 'Tech, design & cultural WhatsApp/Discord communities', 'Convert warm interest groups with low CAC', 'T05', 'Nisha Rao', '2026-02-01T09:00:00+05:30', '2026-02-10T09:00:00+05:30', '2026-04-05T20:00:00+05:30', 55000.0, 'active'),
        ('future', 'F04', 'High-Intent Digital Acquisition', 'paid_social', 'Bengaluru students searching & engaging with fest themes', 'Capture high-intent search & retargeting clicks', 'T04', 'Arjun Verma', '2026-02-01T09:00:00+05:30', '2026-02-15T09:00:00+05:30', '2026-04-05T20:00:00+05:30', 45000.0, 'active'),
        ('future', 'F05', 'Attendance Recovery & Reconfirmation', 'lifecycle', 'Confirmed & waitlisted registrants T-7 to T-1 days', 'Lift confirmed-to-attended show-up from 77% to 84%', 'T03', 'Meera Iyer', '2026-02-01T09:00:00+05:30', '2026-03-20T09:00:00+05:30', '2026-04-05T20:00:00+05:30', 25000.0, 'planned'),
    ]
    conn.executemany('INSERT INTO campaigns VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', future_campaigns)

    # Seed realistic experiments in sandbox & historical
    seed_experiments = [
        ('EXP-01', 'Two-Sided Squad Referral Incentive', 'C05', 'Giving referrer + friend priority workshop entry lifts referral reg-to-checkin rate by +8pp', 'Standard single-ticket referral link (n=200)', 'Squad 2+1 priority pass (n=200)', 200, 200, 68.0, 79.5, 'Referral link CTR & 48h completion rate', 'Opt-out rate < 3%', 'scale', 'Observed +11.5pp uplift in verified show-up; scale to ₹65k in Bengaluru plan.', now_iso),
        ('EXP-02', 'T-48h WhatsApp + QR Pass Reconfirmation', 'C02', 'Sending one-tap QR reconfirmation 48h prior reduces Paid Social 50% no-show gap', 'Email-only reminder (n=290)', 'WhatsApp + QR fast-track reminder (n=290)', 290, 290, 50.0, 64.5, 'T-24h reconfirmation click rate', 'Unsubscribe / opt-out < 4%', 'scale', 'Strong recovery signal; avoids double-counting by measuring net incremental show-up.', now_iso),
        ('EXP-03', 'Creator Partners Mid-Funnel Landing Page', 'C03', 'Replacing generic homepage with creator-curated schedule page improves reg completion', 'Generic festival homepage (n=245)', 'Creator-curated schedule LP (n=245)', 245, 245, 29.0, 32.5, 'Landing page -> reg start rate', 'Bounce rate < 60%', 'stop', 'Even with +3.5pp lift, CPA remains ₹295+ vs ₹69 for Referrals. Deprioritize.', now_iso),
    ]
    for ws_id in ['historical', 'sandbox', 'future']:
        for exp in seed_experiments:
            conn.execute('INSERT INTO experiments VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', (ws_id, *exp))

    # Seed initial execution tasks in sandbox & future
    seed_tasks = [
        ('TSK-01', 'Reallocate ₹20k from Creator Partners to Student Referrals', 'C05', 'Dev Malhotra', '2025-04-01', 20000.0, 'high', 'in_progress', 'CPA <= ₹75 & +260 verified attendees', 'Creator Partners CPA is ₹325.71 vs Student Referrals ₹69.09', 'manual', now_iso, now_iso),
        ('TSK-02', 'Launch T-48h QR Reconfirmation for Paid Social Confirmed Cohort', 'C02', 'Arjun Verma', '2025-04-10', 15000.0, 'high', 'todo', 'Lift Paid Social show-up from 50.0% to >= 62%', '240 of 580 confirmed Paid Social registrants did not check in', 'manual', now_iso, now_iso),
        ('TSK-03', 'Expand College Club MoUs with Top 5 Bengaluru Engineering Colleges', 'C04', 'Meera Iyer', '2025-03-25', 15000.0, 'medium', 'done', '>= 380 verified external visitors at CPA <= ₹85', 'College Partnerships has highest confirmed-to-admitted conversion (91.7%)', 'manual', now_iso, now_iso),
    ]
    for ws_id in ['sandbox', 'future']:
        for tsk in seed_tasks:
            conn.execute('INSERT INTO tasks VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', (ws_id, *tsk))

    conn.commit()
    conn.close()
    print(f'Successfully imported dataset into {DB_PATH}')
    print('Anomalies logged:', json.dumps(anomalies, indent=2))


if __name__ == '__main__':
    main()
