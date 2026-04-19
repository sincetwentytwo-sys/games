"""
Midas7 매출 분석 리포트 v2
- 보세/자사 분리 (보세는 사입처별 세분화)
- 순매출 기준 (TdPrice * Qty)
- 주차별 매출 추이
- 결제수단별 분석
- 전월/전년 대비
- ABC 파레토 분석
"""
import struct
import uuid
import re
import zlib
import requests
import sys
from collections import defaultdict
from datetime import datetime, timedelta

sys.stdout.reconfigure(encoding='utf-8')


# ════════════════════════════════════════════════════════════════
#  Midas7 RO107 Client + CDS Parser
# ════════════════════════════════════════════════════════════════

class Midas7Client:
    def __init__(self, host='211.253.39.67', port=8201):
        self.url = f'http://{host}:{port}/bin'
        self.client_id = uuid.uuid4().bytes
        self.headers = {
            'Accept': 'application/octet-stream',
            'Content-Type': 'application/binary',
            'Accept-Encoding': 'identity',
            'User-Agent': 'RemObjects SDK',
            'Cache-Control': 'no-cache',
        }

    def _ws(self, s):
        return struct.pack('<I', len(s)) + s.encode('utf-16-le')

    def _call(self, method, params=b''):
        svc = 'Midas7Service'
        msg = b'RO107\x00' + b'\x00' * 6 + self.client_id
        msg += struct.pack('<I', len(svc)) + svc.encode('ascii')
        msg += struct.pack('<I', len(method)) + method.encode('ascii')
        msg += params
        self.headers['Content-Length'] = str(len(msg))
        resp = requests.post(self.url, data=msg, headers=self.headers, timeout=60)
        body = resp.content
        if not body.startswith(b'RO107'):
            raise Exception(f'Invalid response: {body[:100]}')
        if b'Exception' in body:
            try:
                idx = body.index(b'Exception')
                err_msg = body[idx:idx+200].decode('ascii', errors='replace')
            except:
                err_msg = 'Unknown'
            raise Exception(f'Server error: {err_msg}')
        if len(body) > 28 and body[5] == 0x01:
            try:
                body = body[:5] + b'\x00' + body[6:28] + zlib.decompress(body[28:])
            except zlib.error:
                pass
        return body

    def _get_cds(self, resp):
        off = 28
        if off + 4 > len(resp): return b''
        sl = struct.unpack('<I', resp[off:off+4])[0]; off += 4 + sl
        if off + 4 > len(resp): return b''
        ml = struct.unpack('<I', resp[off:off+4])[0]; off += 4 + ml
        return resp[off:]

    def set_session(self, server, asp_group):
        self._call('SetSession', self._ws(server) + self._ws(asp_group))

    def query(self, sql):
        p = self._ws('prvQuery') + struct.pack('<i', -1) + struct.pack('<I', 1)
        p += self._ws(sql)
        p += b'\x01\x04\x00\x00\x00\x01\x00\x00\x00\x00\x00\x00\x00'
        resp = self._call('AS_GetRecords', p)
        return self._parse_cds(resp)

    def _parse_cds(self, resp):
        data = self._get_cds(resp)
        if len(data) < 50:
            return []
        fields = []
        pos = 0x28
        while pos < min(len(data), 2000):
            nl = data[pos]
            if 1 <= nl <= 30 and pos + 1 + nl < len(data):
                nb = data[pos+1:pos+1+nl]
                if all(0x20 < b < 0x7f for b in nb):
                    n = nb.decode('ascii')
                    if n not in ('WIDTH', 'DECIMALS', 'DEFAULT_ORDER', 'CHANGE_LOG',
                                 'SERVER_CALC', 'LCID', 'SUBTYPE', 'UNITS'):
                        fields.append(n)
                        pos += 1 + nl
                        continue
            pos += 1
        if not fields:
            return []
        rs = -1
        for i in range(0x28, min(len(data) - 4, 2000)):
            if data[i:i+4] == b'\x00\x00\x00\x00' and i + 4 < len(data) and 0 < data[i+4] < 200:
                rs = i + 4
                break
        if rs == -1:
            return []
        rows = []
        pos = rs
        nf = len(fields)
        while pos < len(data) and len(rows) < 50000:
            fs = []
            ok = True
            for _ in range(nf):
                if pos >= len(data):
                    ok = False; break
                fl = data[pos]; pos += 1
                if fl == 0:
                    fs.append(''); continue
                if pos + fl > len(data):
                    ok = False; break
                fs.append(data[pos:pos+fl].decode('utf-16-le', errors='replace'))
                pos += fl
            if ok and len(fs) == nf:
                rows.append(dict(zip(fields, fs)))
                if pos + 2 <= len(data) and data[pos:pos+2] == b'\x00\x00':
                    pos += 2
            else:
                break
        return rows


# ════════════════════════════════════════════════════════════════
#  Data Collection
# ════════════════════════════════════════════════════════════════

def safe_int(s, default=0):
    try:
        return int(float(s.strip()))
    except:
        return default


def safe_float(s, default=0.0):
    try:
        return float(s.strip())
    except:
        return default


def collect_report_data(client, site_id, date_from, date_to):
    """Collect all data needed for the report."""
    data = {}

    # ── 1. Site name ──
    rows = client.query(
        f"SELECT CONCAT(SiteID,'') as sid, CONCAT(SiteName,'') as sn "
        f"FROM SiteMt WHERE SiteID = {site_id}"
    )
    data['site_name'] = f'SiteID={site_id}'
    for r in rows:
        if r.get('sid', '').strip() == str(site_id):
            data['site_name'] = r.get('sn', '').strip()

    print(f'    매장: {data["site_name"]}')

    # ── 2. Item-level sales (순매출 = TdPrice * Qty) ──
    print('  [2] 상품별 순매출 조회...')
    rows = client.query(
        f"SELECT CONCAT(d.ItemID,'') as iid, CONCAT(d.ItemName,'') as nm, "
        f"CONCAT(SUM(d.Qty),'') as qty, "
        f"CONCAT(SUM(d.TdPrice * d.Qty),'') as net "
        f"FROM SaleDtd d WHERE d.TdID IN ("
        f"  SELECT TdID FROM SaleTd WHERE SiteID={site_id} "
        f"  AND TdDate BETWEEN '{date_from}' AND '{date_to}'"
        f") GROUP BY d.ItemID, d.ItemName ORDER BY net DESC"
    )
    items = []
    for r in rows:
        iid = r.get('iid', '').strip()
        if re.match(r'^\d+$', iid):
            items.append({
                'item_id': iid,
                'name': r.get('nm', '').strip(),
                'qty': safe_int(r.get('qty', '0')),
                'net': safe_int(r.get('net', '0')),
            })
    data['items'] = items
    print(f'    상품 {len(items)}개')

    # ── 3. ItemID → StyleID + ByrID mapping ──
    print('  [3] 스타일/사입처 매핑...')
    item_ids = [it['item_id'] for it in items]
    item_meta = {}
    for i in range(0, len(item_ids), 50):
        batch = ','.join(item_ids[i:i+50])
        rows = client.query(
            f"SELECT CONCAT(ItemID,'') as iid, CONCAT(StyleID,'') as sid, "
            f"CONCAT(ByrID,'') as bid FROM ItemMt WHERE ItemID IN ({batch})"
        )
        for r in rows:
            iid = r.get('iid', '').strip()
            if re.match(r'^\d+$', iid):
                item_meta[iid] = {
                    'style_id': r.get('sid', '').strip(),
                    'byr_id': r.get('bid', '').strip(),
                }
    data['item_meta'] = item_meta
    print(f'    매핑 {len(item_meta)}개')

    # ── 4. StyleID → StyleName ──
    style_ids = list(set(m['style_id'] for m in item_meta.values() if m['style_id'].isdigit()))
    style_names = {}
    for i in range(0, len(style_ids), 50):
        batch = ','.join(style_ids[i:i+50])
        rows = client.query(
            f"SELECT CONCAT(StyleID,'') as sid, CONCAT(StyleName,'') as sn "
            f"FROM StyleMt WHERE StyleID IN ({batch})"
        )
        for r in rows:
            sid = r.get('sid', '').strip()
            if re.match(r'^\d+$', sid):
                style_names[sid] = r.get('sn', '').strip()
    data['style_names'] = style_names
    print(f'    스타일명 {len(style_names)}개')

    # ── 5. ByrID → ByrName (사입처명, for 보세 items) ──
    byr_ids = list(set(m['byr_id'] for m in item_meta.values() if m['byr_id'].isdigit()))
    byr_names = {}
    if byr_ids:
        for i in range(0, len(byr_ids), 50):
            batch = ','.join(byr_ids[i:i+50])
            rows = client.query(
                f"SELECT CONCAT(ByrID,'') as bid, CONCAT(ByrName,'') as bn "
                f"FROM byrmt WHERE ByrID IN ({batch})"
            )
            for r in rows:
                bid = r.get('bid', '').strip()
                if re.match(r'^\d+$', bid):
                    byr_names[bid] = r.get('bn', '').strip()
    data['byr_names'] = byr_names
    print(f'    사입처명 {len(byr_names)}개')

    # ── 6. Transaction-level totals (결제수단, 순매출) ──
    print('  [4] 거래 집계...')
    rows = client.query(
        f"SELECT CONCAT(SUM(GrowMny),'') as gm, CONCAT(SUM(DCMny),'') as dc, "
        f"CONCAT(SUM(CardMny),'') as card, CONCAT(SUM(CurrMny),'') as curr, "
        f"CONCAT(SUM(BankMny),'') as bank, CONCAT(SUM(CashMny),'') as cash, "
        f"CONCAT(COUNT(*),'') as cnt "
        f"FROM SaleTd WHERE SiteID={site_id} AND TdDate BETWEEN '{date_from}' AND '{date_to}'"
    )
    if rows:
        r = rows[0]
        data['summary'] = {
            'gross': safe_int(r.get('gm', '0')),
            'dc': safe_int(r.get('dc', '0')),
            'net': safe_int(r.get('gm', '0')) - safe_int(r.get('dc', '0')),
            'card': safe_int(r.get('card', '0')),
            'cash': safe_int(r.get('curr', '0')),
            'bank': safe_int(r.get('bank', '0')),
            'cash_receipt': safe_int(r.get('cash', '0')),
            'tx_count': safe_int(r.get('cnt', '0')),
        }
    else:
        data['summary'] = {'gross': 0, 'dc': 0, 'net': 0, 'card': 0, 'cash': 0, 'bank': 0, 'cash_receipt': 0, 'tx_count': 0}
    print(f'    순매출: {data["summary"]["net"]:,}원  거래 {data["summary"]["tx_count"]:,}건')

    # ── 7. Weekly breakdown (split into two simpler queries to avoid CDS parsing issues) ──
    print('  [5] 주차별 매출...')
    rows = client.query(
        f"SELECT CONCAT(WEEK(TdDate,1),'') as wk, "
        f"CONCAT(MIN(TdDate),'') as ws, CONCAT(MAX(TdDate),'') as we "
        f"FROM SaleTd WHERE SiteID={site_id} AND TdDate BETWEEN '{date_from}' AND '{date_to}' "
        f"GROUP BY WEEK(TdDate,1) ORDER BY wk"
    )
    week_periods = {}
    for r in rows:
        wk = r.get('wk', '').strip()
        if wk.isdigit():
            week_periods[int(wk)] = {
                'start': r.get('ws', '').strip()[:10],
                'end': r.get('we', '').strip()[:10],
            }

    rows = client.query(
        f"SELECT CONCAT(WEEK(TdDate,1),'') as wk, "
        f"CONCAT(SUM(GrowMny)-SUM(DCMny),'') as net, "
        f"CONCAT(SUM(CardMny),'') as card "
        f"FROM SaleTd WHERE SiteID={site_id} AND TdDate BETWEEN '{date_from}' AND '{date_to}' "
        f"GROUP BY WEEK(TdDate,1) ORDER BY wk"
    )
    week_amounts = {}
    for r in rows:
        wk = r.get('wk', '').strip()
        if wk.isdigit():
            week_amounts[int(wk)] = {
                'net': safe_int(r.get('net', '0')),
                'card': safe_int(r.get('card', '0')),
            }

    rows = client.query(
        f"SELECT CONCAT(WEEK(TdDate,1),'') as wk, "
        f"CONCAT(SUM(CurrMny),'') as curr, "
        f"CONCAT(COUNT(*),'') as cnt "
        f"FROM SaleTd WHERE SiteID={site_id} AND TdDate BETWEEN '{date_from}' AND '{date_to}' "
        f"GROUP BY WEEK(TdDate,1) ORDER BY wk"
    )
    week_extra = {}
    for r in rows:
        wk = r.get('wk', '').strip()
        if wk.isdigit():
            week_extra[int(wk)] = {
                'cash': safe_int(r.get('curr', '0')),
                'tx_count': safe_int(r.get('cnt', '0')),
            }

    weekly = []
    for wk_num in sorted(week_periods.keys()):
        p = week_periods.get(wk_num, {})
        a = week_amounts.get(wk_num, {})
        e = week_extra.get(wk_num, {})
        weekly.append({
            'week': wk_num,
            'start': p.get('start', ''),
            'end': p.get('end', ''),
            'net': a.get('net', 0),
            'card': a.get('card', 0),
            'cash': e.get('cash', 0),
            'tx_count': e.get('tx_count', 0),
        })
    data['weekly'] = weekly
    print(f'    {len(weekly)}주')

    # ── 8. Daily breakdown (for trend) ──
    print('  [6] 일별 매출...')
    rows = client.query(
        f"SELECT CONCAT(TdDate,'') as dt, "
        f"CONCAT(SUM(GrowMny)-SUM(DCMny),'') as net, "
        f"CONCAT(COUNT(*),'') as cnt "
        f"FROM SaleTd WHERE SiteID={site_id} AND TdDate BETWEEN '{date_from}' AND '{date_to}' "
        f"GROUP BY TdDate ORDER BY TdDate"
    )
    daily = []
    for r in rows:
        dt = r.get('dt', '').strip()
        if re.match(r'^\d{4}-\d{2}-\d{2}', dt):
            daily.append({
                'date': dt[:10],
                'net': safe_int(r.get('net', '0')),
                'tx_count': safe_int(r.get('cnt', '0')),
            })
    data['daily'] = daily

    # ── 9. Previous month comparison ──
    print('  [7] 전월 비교 데이터...')
    d_from = datetime.strptime(date_from, '%Y-%m-%d')
    d_to = datetime.strptime(date_to, '%Y-%m-%d')
    days = (d_to - d_from).days + 1

    # Previous month (same number of days)
    pm_to = d_from - timedelta(days=1)
    pm_from = pm_to - timedelta(days=days - 1)
    rows = client.query(
        f"SELECT CONCAT(SUM(GrowMny)-SUM(DCMny),'') as net, CONCAT(COUNT(*),'') as cnt "
        f"FROM SaleTd WHERE SiteID={site_id} AND TdDate BETWEEN '{pm_from.strftime('%Y-%m-%d')}' AND '{pm_to.strftime('%Y-%m-%d')}'"
    )
    data['prev_month'] = {
        'period': f"{pm_from.strftime('%Y-%m-%d')}~{pm_to.strftime('%Y-%m-%d')}",
        'net': safe_int(rows[0].get('net', '0')) if rows else 0,
        'tx_count': safe_int(rows[0].get('cnt', '0')) if rows else 0,
    }

    # Previous year same period
    py_from = d_from.replace(year=d_from.year - 1)
    py_to = d_to.replace(year=d_to.year - 1)
    rows = client.query(
        f"SELECT CONCAT(SUM(GrowMny)-SUM(DCMny),'') as net, CONCAT(COUNT(*),'') as cnt "
        f"FROM SaleTd WHERE SiteID={site_id} AND TdDate BETWEEN '{py_from.strftime('%Y-%m-%d')}' AND '{py_to.strftime('%Y-%m-%d')}'"
    )
    data['prev_year'] = {
        'period': f"{py_from.strftime('%Y-%m-%d')}~{py_to.strftime('%Y-%m-%d')}",
        'net': safe_int(rows[0].get('net', '0')) if rows else 0,
        'tx_count': safe_int(rows[0].get('cnt', '0')) if rows else 0,
    }
    print(f'    전월: {data["prev_month"]["net"]:,}원  전년: {data["prev_year"]["net"]:,}원')

    return data


# ════════════════════════════════════════════════════════════════
#  Report Builder
# ════════════════════════════════════════════════════════════════

def build_style_groups(data):
    """Group items by style, split 보세 by buyer."""
    style_names = data['style_names']
    item_meta = data['item_meta']
    byr_names = data['byr_names']

    # Find 보세 style IDs
    bose_style_ids = set(sid for sid, sn in style_names.items() if sn == '보세')

    own_groups = defaultdict(list)   # style_id -> items
    bose_groups = defaultdict(list)  # byr_id -> items
    unmapped = []

    for item in data['items']:
        meta = item_meta.get(item['item_id'])
        if not meta:
            unmapped.append(item)
            continue
        sid = meta['style_id']
        bid = meta['byr_id']

        if sid in bose_style_ids:
            bose_groups[bid].append(item)
        else:
            own_groups[sid].append(item)

    # Build own style rankings
    own_styles = []
    for sid, sitems in own_groups.items():
        sname = style_names.get(sid, f'스타일#{sid}')
        total_qty = sum(it['qty'] for it in sitems)
        total_net = sum(it['net'] for it in sitems)
        own_styles.append({
            'style_id': sid, 'name': sname,
            'qty': total_qty, 'net': total_net,
            'items': sorted(sitems, key=lambda x: x['net'], reverse=True),
        })
    own_styles.sort(key=lambda x: x['net'], reverse=True)

    # Build 보세 buyer rankings
    bose_buyers = []
    for bid, bitems in bose_groups.items():
        bname = byr_names.get(bid, f'사입처#{bid}')
        total_qty = sum(it['qty'] for it in bitems)
        total_net = sum(it['net'] for it in bitems)
        bose_buyers.append({
            'byr_id': bid, 'name': bname,
            'qty': total_qty, 'net': total_net,
            'items': sorted(bitems, key=lambda x: x['net'], reverse=True),
        })
    bose_buyers.sort(key=lambda x: x['net'], reverse=True)

    return own_styles, bose_buyers, unmapped


# ════════════════════════════════════════════════════════════════
#  Excel Export
# ════════════════════════════════════════════════════════════════

def export_to_excel(data, date_from, date_to, filename=None):
    from openpyxl import Workbook
    from openpyxl.styles import Font, Alignment, PatternFill, Border, Side, numbers
    from openpyxl.utils import get_column_letter
    from openpyxl.chart import BarChart, LineChart, Reference, PieChart

    site_name = data['site_name']
    summary = data['summary']
    own_styles, bose_buyers, unmapped = build_style_groups(data)

    own_total = sum(s['net'] for s in own_styles) + sum(it['net'] for it in unmapped)
    bose_total = sum(b['net'] for b in bose_buyers)
    grand_net = summary['net']

    if not filename:
        safe = site_name.replace('.', '_').replace(' ', '_')
        filename = f"매출분석_{safe}_{date_from}~{date_to}.xlsx"

    wb = Workbook()

    # ── Common styles ──
    S = {
        'title': Font(bold=True, size=14),
        'sub': Font(bold=True, size=11, color='555555'),
        'hdr_f': Font(bold=True, size=10, color='FFFFFF'),
        'hdr_fill': PatternFill('solid', fgColor='2F5496'),
        'own_fill': PatternFill('solid', fgColor='4472C4'),
        'own_f': Font(bold=True, size=10, color='FFFFFF'),
        'bose_fill': PatternFill('solid', fgColor='BF8F00'),
        'bose_f': Font(bold=True, size=10, color='FFFFFF'),
        'alt1': PatternFill('solid', fgColor='D9E2F3'),
        'alt_bose': PatternFill('solid', fgColor='FFF2CC'),
        'net_fill': PatternFill('solid', fgColor='E2EFDA'),
        'unmapped_fill': PatternFill('solid', fgColor='FFC000'),
        'top_fill': PatternFill('solid', fgColor='F4B183'),
        'num': '#,##0',
        'pct': '0.0%',
        'bdr': Border(left=Side('thin'), right=Side('thin'), top=Side('thin'), bottom=Side('thin')),
        'c': Alignment(horizontal='center', vertical='center'),
        'l': Alignment(horizontal='left', vertical='center'),
        'r': Alignment(horizontal='right', vertical='center'),
        'wrap': Alignment(horizontal='center', vertical='center', wrap_text=True),
    }

    def set_col_widths(ws, widths):
        for i, w in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(i)].width = w

    def write_header_row(ws, row, headers, widths=None):
        for c, h in enumerate(headers, 1):
            cell = ws.cell(row=row, column=c, value=h)
            cell.font = S['hdr_f']; cell.fill = S['hdr_fill']
            cell.alignment = S['wrap']; cell.border = S['bdr']
        if widths:
            set_col_widths(ws, widths)
        ws.row_dimensions[row].height = 28
        return row + 1

    # ────────────────────────────────────────────
    #  TAB 1: 자사 매출
    # ────────────────────────────────────────────
    ws = wb.active
    ws.title = '자사 매출'
    ws.merge_cells('A1:F1')
    ws['A1'] = f"{site_name}  자사 운영 매출"
    ws['A1'].font = S['title']
    ws.merge_cells('A2:F2')
    ws['A2'] = f"기간: {date_from} ~ {date_to}  |  자사 순매출: {own_total:,}원"
    ws['A2'].font = S['sub']

    headers = ['순위', '스타일 / 상품명', '수량', '순매출', '스타일내\n비중', '스타일\n순매출']
    row = write_header_row(ws, 4, headers, [6, 38, 8, 14, 9, 14])

    for rank, style in enumerate(own_styles, 1):
        style_start = row
        pct_of_total = style['net'] / own_total if own_total else 0

        # Style header
        ws.cell(row=row, column=1, value=rank).font = S['own_f']
        ws.cell(row=row, column=2, value=style['name']).font = S['own_f']
        ws.cell(row=row, column=3, value=style['qty']).font = S['own_f']
        c = ws.cell(row=row, column=4, value=style['net']); c.font = S['own_f']; c.number_format = S['num']
        c = ws.cell(row=row, column=5, value=pct_of_total); c.font = S['own_f']; c.number_format = S['pct']
        for col in range(1, 7):
            ws.cell(row=row, column=col).fill = S['own_fill']
            ws.cell(row=row, column=col).border = S['bdr']
            ws.cell(row=row, column=col).alignment = S['c']
        ws.cell(row=row, column=2).alignment = S['l']
        row += 1

        for i, item in enumerate(style['items']):
            ip = item['net'] / style['net'] if style['net'] else 0
            ws.cell(row=row, column=2, value=item['name']).alignment = Alignment(indent=2)
            ws.cell(row=row, column=3, value=item['qty']).alignment = S['c']
            c = ws.cell(row=row, column=4, value=item['net']); c.number_format = S['num']; c.alignment = S['r']
            c = ws.cell(row=row, column=5, value=ip); c.number_format = S['pct']; c.alignment = S['c']
            for col in range(1, 7):
                ws.cell(row=row, column=col).border = S['bdr']
            if i % 2 == 1:
                for col in range(1, 7):
                    ws.cell(row=row, column=col).fill = S['alt1']
            row += 1

        # Merge 순매출 column
        if row - 1 > style_start:
            ws.merge_cells(start_row=style_start, start_column=6, end_row=row-1, end_column=6)
        c = ws.cell(row=style_start, column=6, value=style['net'])
        c.number_format = S['num']; c.font = Font(bold=True, size=11)
        c.fill = S['net_fill']; c.alignment = S['c']; c.border = S['bdr']

    ws.freeze_panes = 'A5'

    # ────────────────────────────────────────────
    #  TAB 2: 보세 매출 (사입처별)
    # ────────────────────────────────────────────
    ws2 = wb.create_sheet('보세 매출')
    ws2.merge_cells('A1:F1')
    ws2['A1'] = f"{site_name}  보세 매출 (사입처별)"
    ws2['A1'].font = S['title']
    ws2.merge_cells('A2:F2')
    ws2['A2'] = f"기간: {date_from} ~ {date_to}  |  보세 순매출: {bose_total:,}원  |  사입처 {len(bose_buyers)}곳"
    ws2['A2'].font = S['sub']

    headers = ['순위', '사입처 / 상품명', '수량', '순매출', '사입처내\n비중', '사입처\n순매출']
    row = write_header_row(ws2, 4, headers, [6, 38, 8, 14, 9, 14])

    for rank, buyer in enumerate(bose_buyers, 1):
        bstart = row
        pct = buyer['net'] / bose_total if bose_total else 0

        ws2.cell(row=row, column=1, value=rank).font = S['bose_f']
        ws2.cell(row=row, column=2, value=buyer['name']).font = S['bose_f']
        ws2.cell(row=row, column=3, value=buyer['qty']).font = S['bose_f']
        c = ws2.cell(row=row, column=4, value=buyer['net']); c.font = S['bose_f']; c.number_format = S['num']
        c = ws2.cell(row=row, column=5, value=pct); c.font = S['bose_f']; c.number_format = S['pct']
        for col in range(1, 7):
            ws2.cell(row=row, column=col).fill = S['bose_fill']
            ws2.cell(row=row, column=col).border = S['bdr']
            ws2.cell(row=row, column=col).alignment = S['c']
        ws2.cell(row=row, column=2).alignment = S['l']
        row += 1

        for i, item in enumerate(buyer['items']):
            ip = item['net'] / buyer['net'] if buyer['net'] else 0
            ws2.cell(row=row, column=2, value=item['name']).alignment = Alignment(indent=2)
            ws2.cell(row=row, column=3, value=item['qty']).alignment = S['c']
            c = ws2.cell(row=row, column=4, value=item['net']); c.number_format = S['num']; c.alignment = S['r']
            c = ws2.cell(row=row, column=5, value=ip); c.number_format = S['pct']; c.alignment = S['c']
            for col in range(1, 7):
                ws2.cell(row=row, column=col).border = S['bdr']
            if i % 2 == 1:
                for col in range(1, 7):
                    ws2.cell(row=row, column=col).fill = S['alt_bose']
            row += 1

        if row - 1 > bstart:
            ws2.merge_cells(start_row=bstart, start_column=6, end_row=row-1, end_column=6)
        c = ws2.cell(row=bstart, column=6, value=buyer['net'])
        c.number_format = S['num']; c.font = Font(bold=True, size=11)
        c.fill = S['net_fill']; c.alignment = S['c']; c.border = S['bdr']

    ws2.freeze_panes = 'A5'

    # ────────────────────────────────────────────
    #  TAB 3: 주차별 매출 추이
    # ────────────────────────────────────────────
    ws3 = wb.create_sheet('주차별 추이')
    ws3.merge_cells('A1:G1')
    ws3['A1'] = f"{site_name}  주차별 매출 추이"
    ws3['A1'].font = S['title']
    ws3.merge_cells('A2:G2')
    ws3['A2'] = f"기간: {date_from} ~ {date_to}"
    ws3['A2'].font = S['sub']

    headers = ['주차', '기간', '순매출', '카드', '현금', '거래건수', '건당 객단가']
    row = write_header_row(ws3, 4, headers, [8, 24, 14, 14, 14, 10, 12])

    for wk in data['weekly']:
        ws3.cell(row=row, column=1, value=f"W{wk['week']}").alignment = S['c']
        ws3.cell(row=row, column=2, value=f"{wk['start']}~{wk['end']}")
        c = ws3.cell(row=row, column=3, value=wk['net']); c.number_format = S['num']
        c = ws3.cell(row=row, column=4, value=wk['card']); c.number_format = S['num']
        c = ws3.cell(row=row, column=5, value=wk['cash']); c.number_format = S['num']
        ws3.cell(row=row, column=6, value=wk['tx_count']).alignment = S['c']
        avg = wk['net'] // wk['tx_count'] if wk['tx_count'] else 0
        c = ws3.cell(row=row, column=7, value=avg); c.number_format = S['num']
        for col in range(1, 8):
            ws3.cell(row=row, column=col).border = S['bdr']
        row += 1

    # Weekly bar chart
    if data['weekly']:
        chart = BarChart()
        chart.type = 'col'
        chart.title = '주차별 순매출'
        chart.y_axis.title = '순매출 (원)'
        chart.x_axis.title = '주차'
        chart.style = 10
        data_ref = Reference(ws3, min_col=3, min_row=4, max_row=4+len(data['weekly']), max_col=3)
        cats = Reference(ws3, min_col=1, min_row=5, max_row=4+len(data['weekly']))
        chart.add_data(data_ref, titles_from_data=True)
        chart.set_categories(cats)
        chart.shape = 4
        ws3.add_chart(chart, f'A{row+2}')

    # ── Daily trend section ──
    row_daily = row + 18
    ws3.cell(row=row_daily, column=1, value='일별 매출 추이').font = Font(bold=True, size=13)
    row_daily += 1
    headers = ['날짜', '요일', '순매출', '거래건수']
    for c, h in enumerate(headers, 1):
        cell = ws3.cell(row=row_daily, column=c, value=h)
        cell.font = S['hdr_f']; cell.fill = S['hdr_fill']; cell.alignment = S['c']; cell.border = S['bdr']
    row_daily += 1

    day_names = ['월', '화', '수', '목', '금', '토', '일']
    for d in data['daily']:
        try:
            dt = datetime.strptime(d['date'], '%Y-%m-%d')
            dow = day_names[dt.weekday()]
        except:
            dow = ''
        ws3.cell(row=row_daily, column=1, value=d['date']).border = S['bdr']
        cell_dow = ws3.cell(row=row_daily, column=2, value=dow)
        cell_dow.alignment = S['c']; cell_dow.border = S['bdr']
        if dow in ('토', '일'):
            cell_dow.font = Font(color='FF0000')
        c = ws3.cell(row=row_daily, column=3, value=d['net']); c.number_format = S['num']; c.border = S['bdr']
        ws3.cell(row=row_daily, column=4, value=d['tx_count']).alignment = S['c']
        ws3.cell(row=row_daily, column=4).border = S['bdr']
        row_daily += 1

    ws3.freeze_panes = 'A5'

    # ────────────────────────────────────────────
    #  TAB 4: 요약 + 파레토 + 결제수단 + 전월/전년
    # ────────────────────────────────────────────
    ws4 = wb.create_sheet('요약')
    ws4.merge_cells('A1:H1')
    ws4['A1'] = f"{site_name}  매출 종합 요약"
    ws4['A1'].font = Font(bold=True, size=16)
    ws4.merge_cells('A2:H2')
    ws4['A2'] = f"기간: {date_from} ~ {date_to}"
    ws4['A2'].font = S['sub']

    # ── Overview cards ──
    row = 4
    card_fill = PatternFill('solid', fgColor='D6DCE4')
    val_font = Font(bold=True, size=12)

    cards_row1 = [
        ('총 순매출', grand_net, S['num']),
        ('자사 순매출', own_total, S['num']),
        ('보세 순매출', bose_total, S['num']),
        ('총 거래건수', summary['tx_count'], S['num']),
    ]
    cards_row2 = [
        ('자사 비중', own_total / grand_net if grand_net else 0, S['pct']),
        ('보세 비중', bose_total / grand_net if grand_net else 0, S['pct']),
        ('건당 객단가', grand_net // summary['tx_count'] if summary['tx_count'] else 0, S['num']),
        ('할인 합계', summary['dc'], S['num']),
    ]

    for ri, cards in enumerate([cards_row1, cards_row2]):
        r = row + ri
        for ci, (label, val, fmt) in enumerate(cards):
            col_l = 1 + ci * 2
            col_v = col_l + 1
            c = ws4.cell(row=r, column=col_l, value=label)
            c.font = Font(bold=True, size=10, color='555555'); c.fill = card_fill; c.border = S['bdr']
            c = ws4.cell(row=r, column=col_v, value=val)
            c.font = val_font; c.number_format = fmt; c.border = S['bdr']

    set_col_widths(ws4, [12, 16, 12, 16, 12, 16, 12, 16])

    # ── 결제수단 분석 ──
    row = 8
    ws4.cell(row=row, column=1, value='결제수단별 분석').font = Font(bold=True, size=13)
    row += 1

    pay_headers = ['결제수단', '금액', '비중']
    for c, h in enumerate(pay_headers, 1):
        cell = ws4.cell(row=row, column=c, value=h)
        cell.font = S['hdr_f']; cell.fill = S['hdr_fill']; cell.alignment = S['c']; cell.border = S['bdr']
    row += 1

    pay_total = summary['card'] + summary['cash'] + summary['bank'] + summary['cash_receipt']
    pay_items = [
        ('카드', summary['card']),
        ('현금', summary['cash']),
        ('계좌이체', summary['bank']),
        ('현금영수증', summary['cash_receipt']),
    ]
    pay_start_row = row
    for label, amt in pay_items:
        ws4.cell(row=row, column=1, value=label).border = S['bdr']
        c = ws4.cell(row=row, column=2, value=amt); c.number_format = S['num']; c.border = S['bdr']
        c = ws4.cell(row=row, column=3, value=amt / pay_total if pay_total else 0)
        c.number_format = S['pct']; c.alignment = S['c']; c.border = S['bdr']
        row += 1

    # Pie chart for payment
    pie = PieChart()
    pie.title = '결제수단 비중'
    pie.style = 10
    labels = Reference(ws4, min_col=1, min_row=pay_start_row, max_row=pay_start_row+3)
    pie_data = Reference(ws4, min_col=2, min_row=pay_start_row-1, max_row=pay_start_row+3)
    pie.add_data(pie_data, titles_from_data=True)
    pie.set_categories(labels)
    ws4.add_chart(pie, 'E8')

    # ── 전월/전년 대비 ──
    row += 1
    ws4.cell(row=row, column=1, value='기간 비교').font = Font(bold=True, size=13)
    row += 1

    cmp_headers = ['구분', '기간', '순매출', '거래건수', '매출 증감', '증감률']
    for c, h in enumerate(cmp_headers, 1):
        cell = ws4.cell(row=row, column=c, value=h)
        cell.font = S['hdr_f']; cell.fill = S['hdr_fill']; cell.alignment = S['c']; cell.border = S['bdr']
    row += 1

    periods = [
        ('당월', f'{date_from}~{date_to}', grand_net, summary['tx_count'], 0, ''),
        ('전월', data['prev_month']['period'], data['prev_month']['net'], data['prev_month']['tx_count'],
         grand_net - data['prev_month']['net'],
         (grand_net - data['prev_month']['net']) / data['prev_month']['net'] if data['prev_month']['net'] else 0),
        ('전년동기', data['prev_year']['period'], data['prev_year']['net'], data['prev_year']['tx_count'],
         grand_net - data['prev_year']['net'],
         (grand_net - data['prev_year']['net']) / data['prev_year']['net'] if data['prev_year']['net'] else 0),
    ]
    for label, period, net, cnt, diff, rate in periods:
        ws4.cell(row=row, column=1, value=label).border = S['bdr']
        ws4.cell(row=row, column=2, value=period).border = S['bdr']
        c = ws4.cell(row=row, column=3, value=net); c.number_format = S['num']; c.border = S['bdr']
        ws4.cell(row=row, column=4, value=cnt).alignment = S['c']
        ws4.cell(row=row, column=4).border = S['bdr']
        if diff:
            c = ws4.cell(row=row, column=5, value=diff); c.number_format = '+#,##0;-#,##0'; c.border = S['bdr']
            if diff > 0:
                c.font = Font(color='0070C0', bold=True)
            elif diff < 0:
                c.font = Font(color='FF0000', bold=True)
        else:
            ws4.cell(row=row, column=5, value='-').border = S['bdr']
        if rate:
            c = ws4.cell(row=row, column=6, value=rate); c.number_format = '+0.0%;-0.0%'; c.border = S['bdr']
            if rate > 0:
                c.font = Font(color='0070C0', bold=True)
            elif rate < 0:
                c.font = Font(color='FF0000', bold=True)
        else:
            ws4.cell(row=row, column=6, value='-').border = S['bdr']
        row += 1

    # ── 스타일 순위표 + 파레토 ──
    row += 2
    ws4.cell(row=row, column=1, value='스타일별 순매출 순위 (ABC 파레토 분석)').font = Font(bold=True, size=13)
    row += 1

    rank_h = ['순위', '스타일명', '구분', '상품수', '수량', '순매출', '비중', '누적', 'ABC']
    rank_w = [6, 28, 8, 8, 8, 16, 9, 9, 6]
    for c, (h, w) in enumerate(zip(rank_h, rank_w), 1):
        cell = ws4.cell(row=row, column=c, value=h)
        cell.font = S['hdr_f']; cell.fill = S['hdr_fill']; cell.alignment = S['c']; cell.border = S['bdr']
        ws4.column_dimensions[get_column_letter(c)].width = w
    row += 1

    # Combine all groups for ranking
    all_groups = []
    for s in own_styles:
        all_groups.append({'name': s['name'], 'type': '자사', 'n_items': len(s['items']),
                           'qty': s['qty'], 'net': s['net']})
    for b in bose_buyers:
        all_groups.append({'name': f"보세-{b['name']}", 'type': '보세', 'n_items': len(b['items']),
                           'qty': b['qty'], 'net': b['net']})
    all_groups.sort(key=lambda x: x['net'], reverse=True)

    cumulative = 0
    for rank, g in enumerate(all_groups, 1):
        pct = g['net'] / grand_net if grand_net else 0
        cumulative += pct
        abc = 'A' if cumulative <= 0.8 else ('B' if cumulative <= 0.95 else 'C')

        ws4.cell(row=row, column=1, value=rank).alignment = S['c']
        ws4.cell(row=row, column=2, value=g['name'])
        tp_cell = ws4.cell(row=row, column=3, value=g['type']); tp_cell.alignment = S['c']
        if g['type'] == '보세':
            tp_cell.fill = PatternFill('solid', fgColor='FFF2CC')
        else:
            tp_cell.fill = PatternFill('solid', fgColor='D9E2F3')
        ws4.cell(row=row, column=4, value=g['n_items']).alignment = S['c']
        ws4.cell(row=row, column=5, value=g['qty']).alignment = S['c']
        c = ws4.cell(row=row, column=6, value=g['net']); c.number_format = S['num']; c.alignment = S['r']
        c = ws4.cell(row=row, column=7, value=pct); c.number_format = S['pct']; c.alignment = S['c']
        c = ws4.cell(row=row, column=8, value=cumulative); c.number_format = S['pct']; c.alignment = S['c']
        abc_cell = ws4.cell(row=row, column=9, value=abc); abc_cell.alignment = S['c']
        abc_cell.font = Font(bold=True)
        if abc == 'A':
            abc_cell.fill = PatternFill('solid', fgColor='C6EFCE')
        elif abc == 'B':
            abc_cell.fill = PatternFill('solid', fgColor='FFEB9C')
        else:
            abc_cell.fill = PatternFill('solid', fgColor='FFC7CE')

        for col in range(1, 10):
            ws4.cell(row=row, column=col).border = S['bdr']

        # Top 5 bold
        if rank <= 5:
            for col in range(1, 10):
                ws4.cell(row=row, column=col).font = Font(bold=True)

        row += 1

    # ABC summary
    row += 1
    ws4.cell(row=row, column=1, value='A등급 = 누적 80% 이내 (핵심)  |  B등급 = 80~95% (중간)  |  C등급 = 95~100% (정리검토)').font = Font(italic=True, color='666666', size=9)

    ws4.freeze_panes = 'A4'

    # ── Save ──
    wb.save(filename)
    print(f'\n  Excel 저장: {filename}')
    return filename


# ════════════════════════════════════════════════════════════════
#  Console Report
# ════════════════════════════════════════════════════════════════

def print_summary(data, date_from, date_to):
    own_styles, bose_buyers, unmapped = build_style_groups(data)
    s = data['summary']
    own_total = sum(st['net'] for st in own_styles) + sum(it['net'] for it in unmapped)
    bose_total = sum(b['net'] for b in bose_buyers)

    print(f'\n{"=" * 60}')
    print(f'  {data["site_name"]} 매출 요약')
    print(f'  기간: {date_from} ~ {date_to}')
    print(f'{"=" * 60}')
    print(f'  순매출: {s["net"]:>14,}원  (총매출 {s["gross"]:,} - 할인 {s["dc"]:,})')
    print(f'  자  사: {own_total:>14,}원')
    print(f'  보  세: {bose_total:>14,}원')
    print(f'  거  래: {s["tx_count"]:>14,}건  (객단가 {s["net"]//s["tx_count"] if s["tx_count"] else 0:,}원)')
    print(f'  카  드: {s["card"]:>14,}원')
    print(f'  현  금: {s["cash"]:>14,}원')
    print(f'{"=" * 60}')

    # 전월/전년
    pm = data['prev_month']
    py = data['prev_year']
    if pm['net']:
        diff = s['net'] - pm['net']
        pct = diff / pm['net'] * 100
        arrow = '+' if diff > 0 else ''
        print(f'  전월 대비: {arrow}{diff:,}원 ({arrow}{pct:.1f}%)')
    if py['net']:
        diff = s['net'] - py['net']
        pct = diff / py['net'] * 100
        arrow = '+' if diff > 0 else ''
        print(f'  전년 대비: {arrow}{diff:,}원 ({arrow}{pct:.1f}%)')

    print(f'\n  [자사 TOP 10]')
    for i, st in enumerate(own_styles[:10], 1):
        print(f'    #{i:<3d} {st["name"]:<25s} {st["net"]:>12,}원  ({st["qty"]}개)')

    print(f'\n  [보세 사입처 TOP 10]')
    for i, b in enumerate(bose_buyers[:10], 1):
        print(f'    #{i:<3d} {b["name"]:<25s} {b["net"]:>12,}원  ({b["qty"]}개)')

    print(f'\n  [주차별 순매출]')
    for wk in data['weekly']:
        bar_len = int(wk['net'] / max(w['net'] for w in data['weekly']) * 30) if data['weekly'] else 0
        print(f'    W{wk["week"]:>2d} {wk["start"]}~{wk["end"]}  {wk["net"]:>12,}원  {"█" * bar_len}')


# ════════════════════════════════════════════════════════════════
#  Main
# ════════════════════════════════════════════════════════════════

def get_all_sites(client):
    rows = client.query(
        "SELECT CONCAT(SiteID,'') as sid, CONCAT(SiteName,'') as sn "
        "FROM SiteMt WHERE IsSleep=0 ORDER BY SiteID"
    )
    return [{'id': int(r['sid'].strip()), 'name': r['sn'].strip()}
            for r in rows if r.get('sid', '').strip().isdigit()]


def main():
    import argparse
    parser = argparse.ArgumentParser(description='Midas7 매출 분석 리포트')
    parser.add_argument('--site', type=int, default=1, help='매장 SiteID')
    parser.add_argument('--from', dest='date_from', default='2026-03-01')
    parser.add_argument('--to', dest='date_to', default='2026-03-31')
    parser.add_argument('--excel', action='store_true', help='Excel 출력')
    parser.add_argument('--list-sites', action='store_true')
    args = parser.parse_args()

    client = Midas7Client()
    print('[*] 서버 연결...')
    client.set_session('midas11.dsds.co.kr', 'm7itsit')

    if args.list_sites:
        for s in get_all_sites(client):
            print(f'  SiteID={s["id"]}  {s["name"]}')
        return

    print(f'[*] 데이터 수집 (SiteID={args.site})...')
    data = collect_report_data(client, args.site, args.date_from, args.date_to)

    print_summary(data, args.date_from, args.date_to)

    if args.excel:
        export_to_excel(data, args.date_from, args.date_to)


if __name__ == '__main__':
    main()
