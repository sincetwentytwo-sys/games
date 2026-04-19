/**
 * 마이다스 공장 상품자료 이식
 * m7itsit → m7hvvintage, m7hdsalon, m7dmvintage
 */
const http = require('http');
const crypto = require('crypto');
const zlib = require('zlib');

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

const FACTORY_STYLES = ['공장.와우', '공장.동두천', '공장.지라니', '공장.NKT', '공장.개성', '공장.DSK', '공장.에이스'];
const SEP = '|||';

// Source: m7itsit
const SRC = { ip: '211.253.39.67', server: 'midas11.dsds.co.kr', asp: 'm7itsit' };
// Targets
const TARGETS = [
  { ip: '211.251.239.87', server: 'midas06.dsds.co.kr', asp: 'm7hvvintage', label: '홍대빈티지 계정' },
  { ip: '211.43.12.45', server: 'midas05.dsds.co.kr', asp: 'm7hdsalon', label: '리마인 계정' },
  { ip: '211.43.12.45', server: 'midas05.dsds.co.kr', asp: 'm7dmvintage', label: '디엠빈티지 계정' },
];

function escSql(s) { return s.replace(/'/g, "''"); }

async function getStyleIdMap(client) {
  const rows = await client.query(
    "SELECT CONCAT(StyleID,'" + SEP + "',StyleName) as d FROM StyleMt WHERE StyleName LIKE '공장.%'"
  );
  const map = {};
  for (const r of rows) {
    const parts = (r.d || '').split(SEP);
    if (parts.length === 2) map[parts[1].trim()] = parseInt(parts[0].trim());
  }
  return map;
}

async function extractItems(client, srcStyleMap) {
  const items = [];
  for (const [styleName, styleId] of Object.entries(srcStyleMap)) {
    if (!FACTORY_STYLES.includes(styleName)) continue;
    // Extract with single CONCAT field to avoid CDS parsing issues
    const rows = await client.query(
      `SELECT CONCAT(ItemName,'${SEP}',BasePrice,'${SEP}',BuyPrice,'${SEP}',PrimePrice,'${SEP}',DCPrice) as d FROM ItemMt WHERE StyleID=${styleId}`
    );
    for (const r of rows) {
      const parts = (r.d || '').split(SEP);
      if (parts.length >= 2 && parts[0].trim()) {
        items.push({
          name: parts[0].trim(),
          basePrice: parseFloat(parts[1]) || 0,
          buyPrice: parseFloat(parts[2]) || 0,
          primePrice: parseFloat(parts[3]) || 0,
          dcPrice: parseFloat(parts[4]) || 0,
          styleName,
        });
      }
    }
    console.log(`  ${styleName}: ${rows.filter(r => (r.d || '').split(SEP)[0].trim()).length}개 추출`);
  }
  return items;
}

async function getMaxItemId(client) {
  const rows = await client.query("SELECT CONCAT(MAX(ItemID),'') as mx FROM ItemMt");
  return rows.length ? parseInt((rows[0].mx || '0').trim()) || 0 : 0;
}

async function getExistingItemNames(client, styleIds) {
  const existing = new Set();
  for (const sid of styleIds) {
    const rows = await client.query(
      `SELECT CONCAT(ItemName,'') as nm FROM ItemMt WHERE StyleID=${sid}`
    );
    for (const r of rows) {
      const nm = (r.nm || '').trim();
      if (nm) existing.add(nm);
    }
  }
  return existing;
}

async function insertItems(client, items, targetStyleMap) {
  let maxId = await getMaxItemId(client);
  const targetStyleIds = Object.values(targetStyleMap);
  const existing = await getExistingItemNames(client, targetStyleIds);

  let inserted = 0, skipped = 0, failed = 0;

  for (const item of items) {
    const targetStyleId = targetStyleMap[item.styleName];
    if (!targetStyleId) { console.log(`    ⚠️ 스타일 매핑 없음: ${item.styleName}`); continue; }

    // Skip if already exists with same name in this style
    if (existing.has(item.name)) { skipped++; continue; }

    maxId++;
    const sql = `INSERT INTO ItemMt (ItemID, ItemName, StyleID, BasePrice, BuyPrice, PrimePrice, DCPrice, ByrID, IsSleep1) VALUES (${maxId}, '${escSql(item.name)}', ${targetStyleId}, ${item.basePrice}, ${item.buyPrice}, ${item.primePrice}, ${item.dcPrice}, 0, 0)`;
    try {
      await client.query(sql);
      inserted++;
      existing.add(item.name);
    } catch (e) {
      failed++;
      if (failed <= 3) console.log(`    ❌ ${item.name}: ${e.message.substring(0, 80)}`);
    }
  }
  return { inserted, skipped, failed };
}

async function main() {
  // 1. Extract from source
  console.log('═'.repeat(60));
  console.log('  [1/2] 소스(m7itsit)에서 공장 상품 추출');
  console.log('═'.repeat(60));

  const srcClient = new Midas7Client(SRC.ip);
  await srcClient.setSession(SRC.server, SRC.asp);
  const srcStyleMap = await getStyleIdMap(srcClient);
  console.log('  소스 스타일 매핑:', JSON.stringify(srcStyleMap));
  const items = await extractItems(srcClient, srcStyleMap);
  console.log(`\n  총 ${items.length}개 상품 추출 완료\n`);

  // 2. Insert to targets
  console.log('═'.repeat(60));
  console.log('  [2/2] 타겟 계정에 상품 이식');
  console.log('═'.repeat(60));

  for (const target of TARGETS) {
    console.log(`\n  ── ${target.label} (${target.asp}) ──`);
    const tgtClient = new Midas7Client(target.ip);
    await tgtClient.setSession(target.server, target.asp);

    const tgtStyleMap = await getStyleIdMap(tgtClient);
    console.log(`    스타일 매핑: ${JSON.stringify(tgtStyleMap)}`);

    // Verify all 7 styles exist
    const missing = FACTORY_STYLES.filter(s => !tgtStyleMap[s]);
    if (missing.length) {
      console.log(`    ⚠️ 누락 스타일: ${missing.join(', ')} — 건너뜀`);
      continue;
    }

    const result = await insertItems(tgtClient, items, tgtStyleMap);
    console.log(`    ✅ 등록: ${result.inserted}개  ⏭️ 중복 스킵: ${result.skipped}개  ❌ 실패: ${result.failed}개`);

    // Verify
    let verifyTotal = 0;
    for (const [name, sid] of Object.entries(tgtStyleMap)) {
      if (!FACTORY_STYLES.includes(name)) continue;
      const cnt = await tgtClient.query(`SELECT CONCAT(COUNT(*),'') as c FROM ItemMt WHERE StyleID=${sid}`);
      const n = parseInt((cnt[0]?.c || '0').trim());
      verifyTotal += n;
      console.log(`    검증: ${name} = ${n}개`);
    }
    console.log(`    검증 합계: ${verifyTotal}개`);
  }

  console.log('\n' + '═'.repeat(60));
  console.log('  완료!');
  console.log('═'.repeat(60));
}

main().catch(e => console.error('Error:', e.message));
