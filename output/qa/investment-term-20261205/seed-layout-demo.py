"""Seed a separate local database through public APIs for layout review."""
import calendar
import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi.testclient import TestClient


def demo_client():
    if not os.environ['DATABASE_URL'].endswith('/layout-demo.db'):
        raise RuntimeError('Dedicated demo database required')
    from src.main import app

    return TestClient(app)


client = demo_client()
base = '/api/v1'
headers = {}


def call(path, body):
    res = client.post(base + path, json=body, headers=headers)
    assert res.status_code == 200, (path, res.status_code, res.text)
    return res.json()


email = 'layout-demo@beecount.local'
call('/auth/register', {'email': email, 'password': 'LayoutDemo-2026-local', 'client_type': 'web', 'platform': 'web', 'device_name': '本地布局演示'})
session = call('/auth/login', {'email': email, 'password': 'LayoutDemo-2026-local', 'client_type': 'web', 'platform': 'web', 'device_name': '本地布局演示'})
headers['Authorization'] = 'Bearer ' + session['access_token']
ledger = 'layout-demo'
call('/write/ledgers', {'ledger_id': ledger, 'ledger_name': '[测试] 投资与定期演示', 'currency': 'CNY'})


def account(name, kind, bank=None, currency='CNY'):
    return call(f'/write/ledgers/{ledger}/accounts', {'base_change_id': 0, 'name': '[测试] ' + name,
        'account_type': kind, 'bank_name': bank, 'currency': currency, 'initial_balance': 1000000})['entity_id']


banks = [account('工商银行储蓄卡', 'bank_card', '工商银行'), account('招商银行储蓄卡', 'bank_card', '招商银行'), account('建设银行储蓄卡', 'bank_card', '建设银行'), account('美元储蓄账户', 'bank_card', '招商银行', 'USD')]
invest = account('证券投资', 'investment')
link = call('/sean-investments/accounts', {'request_id': 'demo-link', 'account_id': invest})['id']
now = datetime.now(timezone.utc)
today = now.astimezone().date()
names = [('沪深300ETF', '510300', 'etf', '宽基指数', '1000', '3.2', '3.45'), ('红利低波ETF', '512890', 'etf', '红利策略', '2000', '1.1', '1.08'), ('黄金积存', 'GOLD', '黄金', '稳健配置', '12.5', '600', '620'), ('可转债组合', 'BOND', '可转债', '稳健配置', '50', '100', None), ('海外成长基金', 'QDII', 'fund', '长期投资', '1200.12345678', '1.1', '1.25'), ('中短债基金', 'FUND', 'fund', '备用资金', '3000', '1.08', '1.09'), ('科技ETF', 'TECH', 'etf', '成长配置', '1000', '1.8', '1.7'), ('银行股票', 'BANK', 'stock', '现金分红', '1000', '4.0', '4.35')]
for i, (name, code, kind, label, quantity, price, current) in enumerate(names):
    trade = call('/sean-investments/trades', {'request_id': f'buy-{i}', 'new_position': {'account_link_id': link, 'name': name, 'code': code, 'kind': kind, 'label': label, 'current_price': current, 'price_date': today.isoformat() if current else None}, 'action': 'buy', 'happened_at': (now-timedelta(days=60+i)).isoformat(), 'quantity': quantity, 'unit_price': price, 'fee': '3', 'note': '本地演示买入，不涉及真实投资'})
    pid = trade['position_id']
    for j, action in enumerate(['dividend', 'fee']):
        call('/sean-investments/trades', {'request_id': f'{action}-{i}', 'position_id': pid, 'action': action, 'happened_at': (now-timedelta(days=5+i+j)).isoformat(), 'cash_amount': '300' if action == 'dividend' else '10', 'fee': '3' if action == 'dividend' else '0', 'note': '现金分红净额 297 元' if action == 'dividend' else '独立管理费示例'})
    if i % 2 == 0:
        response = client.put(base+f'/sean-investments/positions/{pid}/goals',headers=headers,json={'request_id': f'goal-{i}', 'revision': 1, 'target_amount': '20000', 'target_quantity': '5000'})
        assert response.status_code == 200, response.text
labels = [call('/sean-finance/term-deposits/labels', {'name': name})['id'] for name in ['家庭备用金', '教育储蓄', '长期储蓄']]
for i, (offset, principal, term) in enumerate([(-15,20000,12),(-1,30000,6),(0,50000,12),(7,80000,3),(22,60000,6),(45,100000,12),(90,120000,24),(180,150000,36),(300,80000,12),(20,5000,12),(50,35000,6),(10,25000,3)]):
    end = today + timedelta(days=offset)
    start_year, start_month = divmod(end.year*12+end.month-1-term,12)
    start = end.replace(year=start_year,month=start_month+1,day=min(end.day,calendar.monthrange(start_year,start_month+1)[1]))
    row = call('/sean-finance/term-deposits', {'request_id': f'term-{i}', 'title': f'{["家庭备用金", "教育储蓄", "长期储蓄"][i%3]} · {i+1:02d}', 'account_id': banks[3] if i==9 else banks[i%3], 'principal': str(principal), 'annual_rate': '1.65', 'term_months': term, 'start_date': start.isoformat(), 'maturity_date': end.isoformat(), 'interest_override': str(round(principal*.0165*term/12,2)), 'label_id': labels[i%3], 'note': '测试示例：用于检查多条记录、不同币种和到期状态的排版'})
    if i == 0:
        call(f'/sean-finance/term-deposits/{row["id"]}/renew', {'request_id': 'renew-demo', 'revision':1, 'title':'家庭备用金 · 续存', 'start_date': today.isoformat(), 'term_months':12, 'annual_rate':'1.8', 'actual_interest':'330', 'roll_interest':'330', 'ledger_id':ledger, 'interest_date':today.isoformat()})
    if i == 1:
        call(f'/sean-finance/term-deposits/{row["id"]}/close', {'request_id':'withdraw-demo','revision':1,'action':'withdraw','actual_interest':'247.5','ledger_id':ledger,'interest_date':today.isoformat()})
call('/sean-investments/captures', {'request_id': 'layout-capture'})
target = Path('frontend/apps/web/layout-demo-session.json')
target.write_text(json.dumps(session,ensure_ascii=False),encoding='utf-8')
print('Local demo ready: 8 positions, 24 investment trades, 13 deposits including renewal/withdrawal and 2 actual interest receipts.')
