/**
 * 와우/지라니/개성 상품자료 추가
 * NKT 상품을 템플릿으로 스타일명+품명 이니셜만 변경하여 복사
 * 판매가/판매특가/비고 등 나머지 전부 NKT 원본 그대로
 * + 기존 상품 중 비고(Descr) 누락분 업데이트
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

const FACTORIES = [
  { name: '공장.와우', prefix: 'W' },
  { name: '공장.지라니', prefix: 'JI' },
  { name: '공장.개성', prefix: 'GS' },
];

const ACCOUNTS = [
  { ip: '211.253.39.67', sv: 'midas11.dsds.co.kr', asp: 'm7itsit', label: 'm7itsit', needAC: false },
  { ip: '211.251.239.87', sv: 'midas06.dsds.co.kr', asp: 'm7hvvintage', label: '홍대빈티지', needAC: false },
  { ip: '211.43.12.45', sv: 'midas05.dsds.co.kr', asp: 'm7hdsalon', label: '리마인', needAC: true },
  { ip: '211.43.12.45', sv: 'midas05.dsds.co.kr', asp: 'm7dmvintage', label: '디엠빈티지', needAC: true },
];

async function main() {
  // 1. 원본에서 NKT 템플릿 추출
  console.log('[1] NKT 템플릿 추출...');
  const src = new C('211.253.39.67');
  await src.ss('midas11.dsds.co.kr', 'm7itsit');
  const nktRaw = await src.q(
    "SELECT CONCAT(ItemName,'|||',BasePrice,'|||',SalePrice1) as d FROM ItemMt WHERE StyleID=592 ORDER BY ItemName"
  );
  const templates = nktRaw
    .map(r => { const [nm, bp, sp] = (r.d || '').split('|||'); return { name: (nm || '').trim(), basePrice: parseFloat(bp) || 0, salePrice: parseFloat(sp) || 0 }; })
    .filter(t => t.name);
  console.log(`  NKT 템플릿: ${templates.length}개\n`);

  // 2. 각 계정 처리
  for (const acc of ACCOUNTS) {
    console.log(`═══ ${acc.label} ═══`);
    const c = new C(acc.ip);
    await c.ss(acc.sv, acc.asp);
    if (acc.needAC) await c.q('SET autocommit=1');

    // 스타일 매핑
    const styles = await c.q("SELECT CONCAT(StyleID,'|||',StyleName) as d FROM StyleMt WHERE StyleName LIKE '공장.%'");
    const styleMap = {};
    for (const s of styles) { const [id, nm] = (s.d || '').split('|||'); if (id && nm) styleMap[nm.trim()] = parseInt(id.trim()); }

    // ByrID
    const byrs = await c.q("SELECT CONCAT(ByrID,'') as v FROM byrmt WHERE ByrName='잇츠아이티'");
    const byrId = byrs.length ? parseInt((byrs[0].v || '2').trim()) : 2;

    // MAX ItemID
    const maxR = await c.q("SELECT CONCAT(MAX(ItemID),'') as m FROM ItemMt");
    let nextId = parseInt((maxR[0] || {}).m || '0') + 1;

    // --- 3개 공장 상품 추가 ---
    for (const factory of FACTORIES) {
      const styleId = styleMap[factory.name];
      if (!styleId) { console.log(`  ⚠️ ${factory.name} 스타일 없음`); continue; }

      const existing = await c.q(`SELECT CONCAT(COUNT(*),'') as c FROM ItemMt WHERE StyleID=${styleId}`);
      const existCount = parseInt((existing[0] || {}).c || '0');
      if (existCount > 5) { console.log(`  ⏭️ ${factory.name}: 이미 ${existCount}개 있음`); continue; }
      if (existCount > 0) {
        await c.q(`DELETE FROM ItemMt WHERE StyleID=${styleId}`);
        if (acc.needAC) await c.q('COMMIT');
      }

      let inserted = 0;
      for (const tmpl of templates) {
        const newName = tmpl.name.replace(/^NK/, factory.prefix);
        try {
          await c.q(`INSERT INTO ItemMt (ItemID,ItemName,StyleID,ByrID,BasePrice,IsSleep1) VALUES (${nextId},'${esc(newName)}',${styleId},${byrId},${tmpl.basePrice},0)`);
          inserted++;
        } catch (e) { }
        nextId++;
        if (inserted % 200 === 0 && acc.needAC) await c.q('COMMIT');
      }
      if (acc.needAC) await c.q('COMMIT');
      console.log(`  ✅ ${factory.name}: ${inserted}개 INSERT`);

      // BasePrice1 + Descr 일괄
      await c.q(`UPDATE ItemMt SET BasePrice1=BasePrice, Descr='260406' WHERE StyleID=${styleId}`);
      if (acc.needAC) await c.q('COMMIT');

      // SalePrice1 — SALE 아이템
      const saleItems = await c.q(`SELECT CONCAT(ItemID,'|||',ItemName) as d FROM ItemMt WHERE StyleID=${styleId} AND ItemName LIKE '%SALE%'`);
      for (const si of saleItems) {
        const [sid, snm] = (si.d || '').split('|||');
        if (!sid || !snm) continue;
        const origName = snm.trim().replace(new RegExp(`^${factory.prefix}`), 'NK');
        const orig = templates.find(t => t.name === origName);
        if (orig && orig.salePrice > 0) {
          await c.q(`UPDATE ItemMt SET SalePrice1=${orig.salePrice} WHERE ItemID=${sid.trim()}`);
        }
      }
      if (acc.needAC) await c.q('COMMIT');
    }

    // --- 기존 전체 공장 상품 비고 누락분 업데이트 ---
    const allStyleIds = Object.values(styleMap).join(',');
    const missingDescr = await c.q(`SELECT CONCAT(COUNT(*),'') as c FROM ItemMt WHERE StyleID IN (${allStyleIds}) AND (Descr IS NULL OR Descr='')`);
    const missingCount = parseInt((missingDescr[0] || {}).c || '0');
    if (missingCount > 0) {
      console.log(`  📝 비고 누락 ${missingCount}개 → '260406' 업데이트`);
      await c.q(`UPDATE ItemMt SET Descr='260406' WHERE StyleID IN (${allStyleIds}) AND (Descr IS NULL OR Descr='')`);
      if (acc.needAC) await c.q('COMMIT');
    }

    // --- 검증 ---
    console.log('  검증:');
    for (const [name, sid] of Object.entries(styleMap)) {
      if (!['공장.와우', '공장.지라니', '공장.개성', '공장.DSK', '공장.NKT', '공장.동두천', '공장.에이스'].includes(name)) continue;
      const cnt = await c.q(`SELECT CONCAT(COUNT(*),'') as c FROM ItemMt WHERE StyleID=${sid}`);
      console.log(`    ${name}: ${(cnt[0] || {}).c}개`);
    }
    console.log('');
  }
}

main().catch(e => console.error('Error:', e.message));
