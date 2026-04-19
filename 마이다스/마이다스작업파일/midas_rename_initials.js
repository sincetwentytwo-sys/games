/**
 * 공장 이니셜 통일 + 와우짝 신규 등록
 * 1. 기존 이니셜 변경: DD→DR, DS→DT, AC→AT, JI→JR, GS→GT, W→WR
 * 2. 공장.와우 → 공장.와우레일 스타일명 변경
 * 3. 공장.와우짝 신규 스타일 + WZ 상품 등록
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
  { ip: '211.251.239.87', sv: 'midas06.dsds.co.kr', asp: 'm7hvvintage', label: '홍대빈티지', needAC: false, sites: 5, includeSale: false },
  { ip: '211.43.12.45', sv: 'midas05.dsds.co.kr', asp: 'm7hdsalon', label: '리마인', needAC: true, sites: 1, includeSale: false },
  { ip: '211.43.12.45', sv: 'midas05.dsds.co.kr', asp: 'm7dmvintage', label: '디엠빈티지', needAC: true, sites: 2, includeSale: false },
];

// 이니셜 변경 매핑 (old → new)
// 주의: 순서 중요 — 긴 것부터 (DS가 D보다 먼저)
const RENAMES = [
  { from: 'DD', to: 'DR' },  // 동두천
  { from: 'DS', to: 'DT' },  // DSK
  { from: 'AC', to: 'AT' },  // 에이스
  { from: 'JI', to: 'JR' },  // 지라니
  { from: 'GS', to: 'GT' },  // 개성
  // W→WR은 와우 스타일 내에서만
];

async function main() {
  for (const acc of ACCOUNTS) {
    console.log(`\n${'═'.repeat(50)}`);
    console.log(`  ${acc.label}`);
    console.log('═'.repeat(50));

    const c = new C(acc.ip);
    await c.ss(acc.sv, acc.asp);
    if (acc.needAC) await c.q('SET autocommit=1');

    // 전체 공장 스타일 매핑
    const styles = await c.q("SELECT CONCAT(StyleID,'|||',StyleName) as d FROM StyleMt WHERE StyleName LIKE '공장.%'");
    const styleMap = {};
    for (const s of styles) {
      const [id, nm] = (s.d || '').split('|||');
      if (id && nm) styleMap[nm.trim()] = parseInt(id.trim());
    }
    const allStyleIds = Object.values(styleMap).join(',');
    console.log('  스타일:', JSON.stringify(styleMap));

    // ── 1. 이니셜 변경 (DD→DR, DS→DT, AC→AT, JI→JR, GS→GT) ──
    console.log('\n  [1] 이니셜 변경...');
    const items = await c.q(`SELECT CONCAT(ItemID,'|||',ItemName) as d FROM ItemMt WHERE StyleID IN (${allStyleIds})`);
    let renameCount = 0;

    for (const it of items) {
      const [idStr, nm] = (it.d || '').split('|||');
      if (!idStr || !nm) continue;
      const name = nm.trim();
      let newName = null;

      for (const r of RENAMES) {
        if (name.startsWith(r.from + ' ') || name.startsWith(r.from) && /^[A-Z]{2}[가-힣 ]/.test(name)) {
          newName = r.to + name.substring(r.from.length);
          break;
        }
      }

      if (newName) {
        await c.q(`UPDATE ItemMt SET ItemName='${esc(newName)}' WHERE ItemID=${idStr.trim()}`);
        renameCount++;
      }
    }
    if (acc.needAC) await c.q('COMMIT');
    console.log(`    이니셜 변경: ${renameCount}개`);

    // ── 2. 공장.와우 → 공장.와우레일, W→WR ──
    console.log('  [2] 와우 → 와우레일...');
    const wowId = styleMap['공장.와우'];
    if (wowId) {
      // 스타일명 변경
      await c.q(`UPDATE StyleMt SET StyleName='공장.와우레일' WHERE StyleID=${wowId}`);
      if (acc.needAC) await c.q('COMMIT');

      // 상품명 W → WR
      const wowItems = await c.q(`SELECT CONCAT(ItemID,'|||',ItemName) as d FROM ItemMt WHERE StyleID=${wowId}`);
      let wCount = 0;
      for (const it of wowItems) {
        const [idStr, nm] = (it.d || '').split('|||');
        if (!idStr || !nm) continue;
        const name = nm.trim();
        if (name.startsWith('W ')) {
          const newName = 'WR' + name.substring(1);
          await c.q(`UPDATE ItemMt SET ItemName='${esc(newName)}' WHERE ItemID=${idStr.trim()}`);
          wCount++;
        }
      }
      if (acc.needAC) await c.q('COMMIT');
      console.log(`    스타일명 변경 + 상품 W→WR: ${wCount}개`);
    }

    // ── 3. 공장.와우짝 신규 + WZ 상품 ──
    console.log('  [3] 와우짝 신규...');
    // 스타일 등록
    const maxSt = await c.q("SELECT CONCAT(MAX(StyleID),'') as m FROM StyleMt");
    const wzStyleId = parseInt((maxSt[0] || {}).m || '0') + 1;
    await c.q(`INSERT INTO StyleMt (StyleID,StyleName,IsSleep) VALUES (${wzStyleId},'공장.와우짝',0)`);
    if (acc.needAC) await c.q('COMMIT');

    // NKT 템플릿 기반 WZ 상품 등록 (와우레일과 동일 구조)
    const nktId = styleMap['공장.NKT'];
    let nktItems = [];
    if (nktId) {
      const raw = await c.q(`SELECT CONCAT(ItemName,'|||',BasePrice,'|||',SalePrice1) as d FROM ItemMt WHERE StyleID=${nktId} ORDER BY ItemName`);
      nktItems = raw.map(r => { const [nm, bp, sp] = (r.d || '').split('|||'); return { name: (nm || '').trim(), basePrice: parseFloat(bp) || 0, salePrice: parseFloat(sp) || 0 }; }).filter(t => t.name);
      if (!acc.includeSale) nktItems = nktItems.filter(t => !t.name.includes('SALE'));
    }

    const byrs = await c.q("SELECT CONCAT(ByrID,'') as v FROM byrmt WHERE ByrName='잇츠아이티'");
    const byrId = byrs.length ? parseInt((byrs[0].v || '2').trim()) : 2;
    const maxIt = await c.q("SELECT CONCAT(MAX(ItemID),'') as m FROM ItemMt");
    let nextId = parseInt((maxIt[0] || {}).m || '0') + 1;

    let wzInserted = 0;
    for (const tmpl of nktItems) {
      const newName = tmpl.name.replace(/^NK/, 'WZ');
      try {
        await c.q(`INSERT INTO ItemMt (ItemID,ItemName,StyleID,ByrID,BasePrice,IsSleep1) VALUES (${nextId},'${esc(newName)}',${wzStyleId},${byrId},${tmpl.basePrice},0)`);
        wzInserted++;
      } catch (e) { }
      nextId++;
      if (wzInserted % 200 === 0 && acc.needAC) await c.q('COMMIT');
    }
    if (acc.needAC) await c.q('COMMIT');

    // BasePrice1~N + ItemCode + Descr
    const sets = [];
    for (let i = 1; i <= acc.sites; i++) sets.push(`BasePrice${i}=BasePrice`);
    sets.push("ItemCode='☆'", "Descr='260406'");
    await c.q(`UPDATE ItemMt SET ${sets.join(',')} WHERE StyleID=${wzStyleId}`);
    if (acc.needAC) await c.q('COMMIT');

    console.log(`    와우짝 StyleID=${wzStyleId}, 상품: ${wzInserted}개`);

    // ── 검증 ──
    console.log('\n  검증:');
    const allStyles2 = await c.q("SELECT CONCAT(StyleID,'|||',StyleName) as d FROM StyleMt WHERE StyleName LIKE '공장.%' ORDER BY StyleName");
    for (const s of allStyles2) {
      const [sid, sn] = (s.d || '').split('|||');
      const cnt = await c.q(`SELECT CONCAT(COUNT(*),'') as c FROM ItemMt WHERE StyleID=${sid.trim()}`);
      console.log(`    ${sn.trim()}: ${(cnt[0] || {}).c}개`);
    }
  }
}

main().catch(e => console.error('Error:', e.message));
