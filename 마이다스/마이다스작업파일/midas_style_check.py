"""마이다스 StyleMt 테이블 구조 확인용 스크립트"""
import sys
sys.path.insert(0, 'G:/jb')
from midas7_sales_report import Midas7Client

client = Midas7Client()
print('[*] 서버 연결...')
client.set_session('midas11.dsds.co.kr', 'm7itsit')

# 1. 기존 스타일자료 전체 조회
print('\n[1] 스타일자료 목록 조회...')
rows = client.query(
    "SELECT CONCAT(StyleID,'') as sid, CONCAT(StyleName,'') as sn "
    "FROM StyleMt ORDER BY StyleID"
)
print(f'  총 {len(rows)}개 스타일:')
for r in rows:
    print(f"  StyleID={r.get('sid','').strip():>5s}  {r.get('sn','').strip()}")

# 2. 매장(SiteMt) 목록 확인
print('\n[2] 매장 목록...')
sites = client.query(
    "SELECT CONCAT(SiteID,'') as sid, CONCAT(SiteName,'') as sn "
    "FROM SiteMt ORDER BY SiteID"
)
for s in sites:
    print(f"  SiteID={s.get('sid','').strip():>3s}  {s.get('sn','').strip()}")
