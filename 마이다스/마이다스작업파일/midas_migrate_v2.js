/**
 * 마이다스 공장 상품자료 DB 직접 이식 v2
 * 엑셀 데이터를 파싱해서 3개 계정에 INSERT
 */
const http = require('http');
const crypto = require('crypto');
const zlib = require('zlib');
const XLSX = require('xlsx');

class Midas7Client {
  constructor(ip, port = 8201) {
    this.host = ip; this.port = port; this.cid = crypto.randomBytes(16);
  }
  _ws(s) { const b = Buffer.from(s, 'utf16le'); const l = Buffer.alloc(4); l.writeUInt32LE(s.length); return Buffer.concat([l, b]); }
  async _call(m, p = Buffer.alloc(0)) {
    const svc = 'Midas7Service';
    const pts = [Buffer.from('RO107\x00'), Buffer.alloc(6), this.cid];
    const sl = Buffer.alloc(4); sl.writeUInt32LE(svc.length); pts.push(sl, Buffer.from(svc, 'ascii'));
    const ml = Buffer.alloc(4); ml.writeUInt32LE(m.length); pts.push(ml, Buffer.from(m, 'ascii'));
    pts.push(p); const msg = Buffer.concat(pts);
    return new Promise((res, rej) => {
      const rq = http.request({ hostname: this.host, port: this.port, path: '/bin', method: 'POST',
        headers: { 'Accept': 'application/octet-stream', 'Content-Type': 'application/binary', 'Accept-Encoding': 'identity', 'User-Agent': 'RemObjects SDK', 'Cache-Control': 'no-cache', 'Content-Length': msg.length }, timeout: 60000,
      }, (r) => { const ch = []; r.on('data', c => ch.push(c)); r.on('end', () => {
        let b = Buffer.concat(ch);
        if (!b.subarray(0, 5).equals(Buffer.from('RO107'))) { rej(new Error('Invalid')); return; }
        if (b.includes(Buffer.from('Exception'))) { const i = b.indexOf(Buffer.from('Exception')); rej(new Error(b.subarray(i, i + 300).toString('ascii'))); return; }
        if (b.length > 28 && b[5] === 0x01) { try { b = Buffer.concat([b.subarray(0, 5), Buffer.from([0x00]), b.subarray(6, 28), zlib.inflateSync(b.subarray(28))]); } catch (e) { } }
        res(b);
      }); }); rq.on('error', rej); rq.on('timeout', () => { rq.destroy(); rej(new Error('timeout')); }); rq.write(msg); rq.end();
    });
  }
  _getCds(r) { let o = 28; if (o + 4 > r.length) return Buffer.alloc(0); const s = r.readUInt32LE(o); o += 4 + s; if (o + 4 > r.length) return Buffer.alloc(0); const m = r.readUInt32LE(o); o += 4 + m; return r.subarray(o); }
  async setSession(sv, ag) { await this._call('SetSession', Buffer.concat([this._ws(sv), this._ws(ag)])); }
  async query(sql) {
    const pts = [this._ws('prvQuery')]; const n = Buffer.alloc(4); n.writeInt32LE(-1); pts.push(n);
    const o = Buffer.alloc(4); o.writeUInt32LE(1); pts.push(o); pts.push(this._ws(sql));
    pts.push(Buffer.from([1, 4, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]));
    const r = await this._call('AS_GetRecords', Buffer.concat(pts)); return this._parseCds(r);
  }
  _parseCds(resp) {
    const d = this._getCds(resp); if (d.length < 50) return [];
    const f = []; let p = 0x28;
    const sk = new Set(['WIDTH', 'DECIMALS', 'DEFAULT_ORDER', 'CHANGE_LOG', 'SERVER_CALC', 'LCID', 'SUBTYPE', 'UNITS']);
    while (p < Math.min(d.length, 2000)) { const nl = d[p]; if (nl >= 1 && nl <= 30 && p + 1 + nl < d.length) { const nb = d.subarray(p + 1, p + 1 + nl); if ([...nb].every(b => b > 0x20 && b < 0x7f)) { const n = nb.toString('ascii'); if (!sk.has(n)) { f.push(n); p += 1 + nl; continue; } } } p++; }
    if (!f.length) return [];
    let rs = -1; for (let i = 0x28; i < Math.min(d.length - 4, 2000); i++) { if (d[i] === 0 && d[i + 1] === 0 && d[i + 2] === 0 && d[i + 3] === 0 && i + 4 < d.length && d[i + 4] > 0 && d[i + 4] < 200) { rs = i + 4; break; } }
    if (rs === -1) return [];
    const rows = []; p = rs; const nf = f.length;
    while (p < d.length && rows.length < 50000) { const fs = []; let ok = true; for (let i = 0; i < nf; i++) { if (p >= d.length) { ok = false; break; } const fl = d[p]; p++; if (fl === 0) { fs.push(''); continue; } if (p + fl > d.length) { ok = false; break; } fs.push(d.subarray(p, p + fl).toString('utf16le')); p += fl; } if (ok && fs.length === nf) { const row = {}; for (let i = 0; i < nf; i++) row[f[i]] = fs[i]; rows.push(row); if (p + 2 <= d.length && d[p] === 0 && d[p + 1] === 0) p += 2; } else break; }
    return rows;
  }
}

function esc(s) { return (s || '').toString().replace(/'/g, "''"); }

const TARGETS = [
  { ip: '211.251.239.87', server: 'midas06.dsds.co.kr', asp: 'm7hvvintage', label: '홍대빈티지' },
  { ip: '211.43.12.45', server: 'midas05.dsds.co.kr', asp: 'm7hdsalon', label: '리마인' },
  { ip: '211.43.12.45', server: 'midas05.dsds.co.kr', asp: 'm7dmvintage', label: '디엠빈티지' },
];

async function migrate(target, rows) {
  console.log(`\n${'═'.repeat(55)}`);
  console.log(`  ${target.label} (${target.asp})`);
  console.log('═'.repeat(55));

  const c = new Midas7Client(target.ip);
  await c.setSession(target.server, target.asp);

  // 테스트 데이터 삭제
  await c.query("DELETE FROM ItemMt WHERE ItemName='TEST123'");

  // 스타일 매핑 확인 (이미 등록됨)
  const styles = await c.query("SELECT CONCAT(StyleID,'|||',StyleName) as d FROM StyleMt WHERE StyleName LIKE '공장.%'");
  const styleMap = {};
  for (const s of styles) {
    const [id, name] = (s.d || '').split('|||');
    if (id && name) styleMap[name.trim()] = parseInt(id.trim());
  }
  console.log('  스타일 매핑:', JSON.stringify(styleMap));

  if (Object.keys(styleMap).length < 7) {
    console.log('  ⚠️ 스타일 부족 — 등록 중...');
    const allStyles = ['공장.와우', '공장.동두천', '공장.지라니', '공장.NKT', '공장.개성', '공장.DSK', '공장.에이스'];
    const maxSt = await c.query("SELECT CONCAT(MAX(StyleID),'') as m FROM StyleMt");
    let stId = parseInt((maxSt[0] || {}).m || '0') + 1;
    for (const sn of allStyles) {
      if (!styleMap[sn]) {
        await c.query(`INSERT INTO StyleMt (StyleID,StyleName,IsSleep) VALUES (${stId},'${sn}',0)`);
        styleMap[sn] = stId;
        console.log(`    StyleID=${stId} ${sn}`);
        stId++;
      }
    }
  }

  // 사입처 ByrID 확인
  const byrs = await c.query("SELECT CONCAT(ByrID,'|||',ByrName) as d FROM byrmt WHERE ByrName='잇츠아이티'");
  const byrId = byrs.length ? parseInt((byrs[0].d || '').split('|||')[0].trim()) : 2;
  console.log('  ByrID(잇츠아이티):', byrId);

  // 현재 최대 ItemID
  const maxIt = await c.query("SELECT CONCAT(MAX(ItemID),'') as m FROM ItemMt");
  let nextId = parseInt((maxIt[0] || {}).m || '0') + 1;
  console.log('  시작 ItemID:', nextId);

  // 기존 공장 상품 확인 (중복 방지)
  const styleIds = Object.values(styleMap).join(',');
  const existingCnt = await c.query(`SELECT CONCAT(COUNT(*),'') as c FROM ItemMt WHERE StyleID IN (${styleIds})`);
  const existCount = parseInt((existingCnt[0] || {}).c || '0');
  if (existCount > 0) {
    console.log(`  기존 공장상품 ${existCount}개 발견 — 삭제 후 재등록`);
    await c.query(`DELETE FROM ItemMt WHERE StyleID IN (${styleIds})`);
  }

  // INSERT
  let inserted = 0, failed = 0;
  const total = rows.length;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const itemName = esc(r[4] || '');
    const styleName = (r[2] || '').trim();
    const styleId = styleMap[styleName];
    if (!styleId || !itemName) continue;

    const itemCode = esc(r[3] || '');
    const buyPrice = parseFloat(r[8]) || 0;
    const salePrice = parseFloat(r[9]) || 0;
    const basePrice = parseFloat(r[10]) || 0;
    const dcPrice = parseFloat(r[11]) || 0;

    const sql = `INSERT INTO ItemMt (ItemID, ItemName, StyleID, ByrID, ItemCode, BuyPrice, PrimePrice, BasePrice, DCPrice, IsSleep1, BasePrice1, IsSleep2, BasePrice2, IsSleep3, BasePrice3, IsSleep4, BasePrice4) VALUES (${nextId}, '${itemName}', ${styleId}, ${byrId}, '${itemCode}', ${buyPrice}, 0, ${basePrice}, ${dcPrice}, 0, ${basePrice}, 0, ${basePrice}, 0, ${basePrice}, 0, ${basePrice})`;

    try {
      await c.query(sql);
      inserted++;
      nextId++;
    } catch (e) {
      failed++;
      if (failed <= 3) console.log(`  ❌ "${itemName}": ${e.message.substring(0, 80)}`);
      nextId++;
    }

    if ((i + 1) % 500 === 0 || i === rows.length - 1) {
      process.stdout.write(`\r  진행: ${i + 1}/${total} (성공:${inserted} 실패:${failed})`);
    }
  }
  console.log('');

  // 검증
  const verifyCnt = await c.query(`SELECT CONCAT(COUNT(*),'') as c FROM ItemMt WHERE StyleID IN (${styleIds})`);
  console.log(`  ✅ 등록: ${inserted}개  ❌ 실패: ${failed}개  DB확인: ${(verifyCnt[0] || {}).c}개`);

  return { inserted, failed };
}

async function main() {
  // 엑셀 데이터 로드
  const wb = XLSX.readFile('G:/jb/공장.xls');
  const ws = wb.Sheets[wb.SheetNames[0]];
  const data = XLSX.utils.sheet_to_json(ws, { header: 1 });
  const rows = data.slice(1).filter(r => r && r.length > 4 && r[4]);
  console.log(`소스 엑셀: ${rows.length}개 상품\n`);

  let totalInserted = 0, totalFailed = 0;
  for (const target of TARGETS) {
    const result = await migrate(target, rows);
    totalInserted += result.inserted;
    totalFailed += result.failed;
  }

  console.log(`\n${'═'.repeat(55)}`);
  console.log(`  전체 완료: ${totalInserted}개 등록, ${totalFailed}개 실패`);
  console.log('═'.repeat(55));
}

main().catch(e => console.error('Error:', e.message));
