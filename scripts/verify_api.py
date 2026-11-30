import urllib.request, json

def q(url):
    r = urllib.request.urlopen(url)
    return json.loads(r.read())

f = q('http://localhost:3001/api/funnel?workspace=historical')
print('=== FUNNEL ===')
print('  Identified external:', f['identified_external_people'])
print('  Registrations:', f['registrations_total'])
print('  Confirmed:', f['confirmed_registrations'])
print('  Cancelled:', f['cancelled_registrations'])
print('  Waitlisted:', f['waitlisted_registrations'])
print('  Verified attendees (North Star):', f['verified_unique_external_visitors'])
print('  Net spend: INR', f['total_net_spend_inr'])
print('  CPA: INR', f['cpa'], '| CPR: INR', f['cpr'])
print('  Show-up rate:', f['confirmed_to_admitted'], '%')
print('  Target visitors:', f['target_visitors'], '(Revised plan)')

c = q('http://localhost:3001/api/campaigns?workspace=historical')
print('\n=== CAMPAIGNS', len(c), 'total ===')
for camp in sorted(c, key=lambda x: x['cpa']):
    print(' ', camp['campaign_name'], ':', 'CPA=', camp['cpa'], '| Attendees=', camp['verified_attendees'], '| Spend=', camp['net_spend_inr'], '| ICE=', camp['ice_score'])
