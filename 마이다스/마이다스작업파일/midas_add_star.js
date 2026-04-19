/**
 * 공장.스타 스타일 + 상품 전매장 추가
 * NKT 템플릿 기반, 이니셜 ST
 * m7itsit: SALE 포함 / 나머지: SALE 제외
 */
const http = require('http');
const crypto = require('crypto');
const zlib = require('zlib');

class C {
  constructor(h, p) { this.host = h; this.port = p || 8201; this.cid = crypto.randomBytes(16); }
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
  async ss(sv, ag) { await this._call('SetSession', Buffer.concat([this._ws(sv), this._ws(ag)])); }
  async q(sql) {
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

const ACCOUNTS = [
  { ip: '211.253.39.67', sv: 'midas11.dsds.co.kr', asp: 'm7itsit', label: 'm7itsit', needAC: false, sites: 5, includeSale: true },
  { ip: '211.251.239.87', sv: 'midas06.dsds.co.kr', asp: 'm7hvvintage', label: '홍대빈티지', needAC: false, sites: 4, includeSale: false },
  { ip: '211.43.12.45', sv: 'midas05.dsds.co.kr', asp: 'm7hdsalon', label: '리마인', needAC: true, sites: 1, includeSale: false },
  { ip: '211.43.12.45', sv: 'midas05.dsds.co.kr', asp: 'm7dmvintage', label: '디엠빈티지', needAC: true, sites: 2, includeSale: false },
];

async function main() {
  // 1. NKT 템플릿 추출
  console.log('[1] NKT 템플릿 추출...');
  const src = new C('211.253.39.67');
  await src.ss('midas11.dsds.co.kr', 'm7itsit');
  const nktRaw = await src.q(
    "SELECT CONCAT(ItemName,'|||',BasePrice,'|||',SalePrice1) as d FROM ItemMt WHERE StyleID=592 ORDER BY ItemName"
  );
  const templates = nktRaw
    .map(r => { const [nm, bp, sp] = (r.d || '').split('|||'); return { name: (nm || '').trim(), basePrice: parseFloat(bp) || 0, salePrice: parseFloat(sp) || 0 }; })
    .filter(t => t.name);
  const templatesNoSale = templates.filter(t => !t.name.includes('SALE'));
  console.log(`  전체: ${templates.length}개, SALE 제외: ${templatesNoSale.length}개\n`);

  // 2. 각 계정 처리
  for (const acc of ACCOUNTS) {
    console.log(`═══ ${acc.label} ═══`);
    const c = new C(acc.ip);
    await c.ss(acc.sv, acc.asp);
    if (acc.needAC) await c.q('SET autocommit=1');

    // 스타일 등록
    const existing = await c.q("SELECT CONCAT(StyleID,'') as d FROM StyleMt WHERE StyleName='공장.스타'");
    let styleId;
    if (existing.length && (existing[0].d || '').trim()) {
      styleId = parseInt((existing[0].d || '').trim());
      console.log('  스타일 이미 존재: StyleID=' + styleId);
    } else {
      const maxSt = await c.q("SELECT CONCAT(MAX(StyleID),'') as m FROM StyleMt");
      styleId = parseInt((maxSt[0] || {}).m || '0') + 1;
      await c.q(`INSERT INTO StyleMt (StyleID,StyleName,IsSleep) VALUES (${styleId},'공장.스타',0)`);
      if (acc.needAC) await c.q('COMMIT');
      console.log('  스타일 등록: StyleID=' + styleId);
    }

    // 기존 상품 확인
    const existItems = await c.q(`SELECT CONCAT(COUNT(*),'') as c FROM ItemMt WHERE StyleID=${styleId}`);
    const existCount = parseInt((existItems[0] || {}).c || '0');
    if (existCount > 5) { console.log('  이미 ' + existCount + '개 있음 — 스킵\n'); continue; }
    if (existCount > 0) { await c.q(`DELETE FROM ItemMt WHERE StyleID=${styleId}`); if (acc.needAC) await c.q('COMMIT'); }

    // ByrID
    const byrs = await c.q("SELECT CONCAT(ByrID,'') as v FROM byrmt WHERE ByrName='잇츠아이티'");
    const byrId = byrs.length ? parseInt((byrs[0].v || '2').trim()) : 2;

    // MAX ItemID
    const maxIt = await c.q("SELECT CONCAT(MAX(ItemID),'') as m FROM ItemMt");
    let nextId = parseInt((maxIt[0] || {}).m || '0') + 1;

    // INSERT
    const tmplList = acc.includeSale ? templates : templatesNoSale;
    let inserted = 0;
    for (const tmpl of tmplList) {
      const newName = tmpl.name.replace(/^NK/, 'ST');
      try {
        await c.q(`INSERT INTO ItemMt (ItemID,ItemName,StyleID,ByrID,BasePrice,IsSleep1) VALUES (${nextId},'${esc(newName)}',${styleId},${byrId},${tmpl.basePrice},0)`);
        inserted++;
      } catch (e) { }
      nextId++;
      if (inserted % 200 === 0 && acc.needAC) await c.q('COMMIT');
    }
    if (acc.needAC) await c.q('COMMIT');
    console.log('  상품 INSERT: ' + inserted + '개');

    // UPDATE: BasePrice1~N, ItemCode, Descr
    const sets = [];
    for (let i = 1; i <= acc.sites; i++) sets.push(`BasePrice${i}=BasePrice`);
    sets.push("ItemCode='☆'", "Descr='260406'");
    await c.q(`UPDATE ItemMt SET ${sets.join(',')} WHERE StyleID=${styleId}`);
    if (acc.needAC) await c.q('COMMIT');

    // SalePrice (m7itsit만)
    if (acc.includeSale) {
      const saleItems = await c.q(`SELECT CONCAT(ItemID,'|||',ItemName) as d FROM ItemMt WHERE StyleID=${styleId} AND ItemName LIKE '%SALE%'`);
      for (const si of saleItems) {
        const [sid, snm] = (si.d || '').split('|||');
        if (!sid || !snm) continue;
        const origName = snm.trim().replace(/^ST/, 'NK');
        const orig = templates.find(t => t.name === origName);
        if (orig && orig.salePrice > 0) {
          const spSets = [];
          for (let i = 1; i <= acc.sites; i++) spSets.push(`SalePrice${i}=${orig.salePrice}`);
          await c.q(`UPDATE ItemMt SET ${spSets.join(',')} WHERE ItemID=${sid.trim()}`);
        }
      }
    }
    if (acc.needAC) await c.q('COMMIT');

    // 검증
    const cnt = await c.q(`SELECT CONCAT(COUNT(*),'') as c FROM ItemMt WHERE StyleID=${styleId}`);
    console.log('  ✅ DB확인: ' + (cnt[0] || {}).c + '개\n');
  }
}

main().catch(e => console.error('Error:', e.message));
