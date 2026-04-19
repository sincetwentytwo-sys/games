/**
 * 마이다스 공장 스타일자료 일괄 등록
 * 3개 계정에 총 17개 스타일 INSERT
 */
const http = require('http');
const crypto = require('crypto');
const zlib = require('zlib');

class Midas7Client {
  constructor(ip, port = 8201) {
    this.host = ip;
    this.port = port;
    this.cid = crypto.randomBytes(16);
  }
  _ws(s) { const b = Buffer.from(s, 'utf16le'); const l = Buffer.alloc(4); l.writeUInt32LE(s.length); return Buffer.concat([l, b]); }
  async _call(method, params = Buffer.alloc(0)) {
    const svc = 'Midas7Service';
    const pts = [Buffer.from('RO107\x00'), Buffer.alloc(6), this.cid];
    const sl = Buffer.alloc(4); sl.writeUInt32LE(svc.length); pts.push(sl, Buffer.from(svc, 'ascii'));
    const ml = Buffer.alloc(4); ml.writeUInt32LE(method.length); pts.push(ml, Buffer.from(method, 'ascii'));
    pts.push(params);
    const msg = Buffer.concat(pts);
    return new Promise((res, rej) => {
      const rq = http.request({
        hostname: this.host, port: this.port, path: '/bin', method: 'POST',
        headers: { 'Accept': 'application/octet-stream', 'Content-Type': 'application/binary', 'Accept-Encoding': 'identity', 'User-Agent': 'RemObjects SDK', 'Cache-Control': 'no-cache', 'Content-Length': msg.length },
        timeout: 15000,
      }, (r) => {
        const ch = []; r.on('data', c => ch.push(c));
        r.on('end', () => {
          let b = Buffer.concat(ch);
          if (!b.subarray(0, 5).equals(Buffer.from('RO107'))) { rej(new Error('Invalid response')); return; }
          if (b.includes(Buffer.from('Exception'))) {
            const i = b.indexOf(Buffer.from('Exception'));
            rej(new Error(b.subarray(i, i + 300).toString('ascii')));
            return;
          }
          if (b.length > 28 && b[5] === 0x01) {
            try { b = Buffer.concat([b.subarray(0, 5), Buffer.from([0x00]), b.subarray(6, 28), zlib.inflateSync(b.subarray(28))]); } catch (e) { }
          }
          res(b);
        });
      });
      rq.on('error', rej);
      rq.on('timeout', () => { rq.destroy(); rej(new Error('timeout')); });
      rq.write(msg); rq.end();
    });
  }
  _getCds(resp) { let o = 28; if (o + 4 > resp.length) return Buffer.alloc(0); const s = resp.readUInt32LE(o); o += 4 + s; if (o + 4 > resp.length) return Buffer.alloc(0); const m = resp.readUInt32LE(o); o += 4 + m; return resp.subarray(o); }
  async setSession(server, aspGroup) { await this._call('SetSession', Buffer.concat([this._ws(server), this._ws(aspGroup)])); }
  async query(sql) {
    const pts = [this._ws('prvQuery')];
    const n = Buffer.alloc(4); n.writeInt32LE(-1); pts.push(n);
    const o = Buffer.alloc(4); o.writeUInt32LE(1); pts.push(o);
    pts.push(this._ws(sql));
    pts.push(Buffer.from([1, 4, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]));
    const resp = await this._call('AS_GetRecords', Buffer.concat(pts));
    return this._parseCds(resp);
  }
  async exec(sql) {
    // AS_Execute for INSERT/UPDATE statements
    const pts = [this._ws('prvQuery')];
    const neg1 = Buffer.alloc(4); neg1.writeInt32LE(-1); pts.push(neg1);
    const one = Buffer.alloc(4); one.writeUInt32LE(1); pts.push(one);
    pts.push(this._ws(sql));
    pts.push(Buffer.from([1, 4, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]));
    const resp = await this._call('AS_Execute', Buffer.concat(pts));
    return resp;
  }
  _parseCds(resp) {
    const data = this._getCds(resp); if (data.length < 50) return [];
    const fields = []; let pos = 0x28;
    const skip = new Set(['WIDTH', 'DECIMALS', 'DEFAULT_ORDER', 'CHANGE_LOG', 'SERVER_CALC', 'LCID', 'SUBTYPE', 'UNITS']);
    while (pos < Math.min(data.length, 2000)) {
      const nl = data[pos];
      if (nl >= 1 && nl <= 30 && pos + 1 + nl < data.length) {
        const nb = data.subarray(pos + 1, pos + 1 + nl);
        if ([...nb].every(b => b > 0x20 && b < 0x7f)) { const n = nb.toString('ascii'); if (!skip.has(n)) { fields.push(n); pos += 1 + nl; continue; } }
      }
      pos++;
    }
    if (!fields.length) return [];
    let rs = -1;
    for (let i = 0x28; i < Math.min(data.length - 4, 2000); i++) {
      if (data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 0 && data[i + 3] === 0 && i + 4 < data.length && data[i + 4] > 0 && data[i + 4] < 200) { rs = i + 4; break; }
    }
    if (rs === -1) return [];
    const rows = []; pos = rs; const nf = fields.length;
    while (pos < data.length && rows.length < 50000) {
      const fs = []; let ok = true;
      for (let f = 0; f < nf; f++) { if (pos >= data.length) { ok = false; break; } const fl = data[pos]; pos++; if (fl === 0) { fs.push(''); continue; } if (pos + fl > data.length) { ok = false; break; } fs.push(data.subarray(pos, pos + fl).toString('utf16le')); pos += fl; }
      if (ok && fs.length === nf) { const row = {}; for (let i = 0; i < nf; i++) row[fields[i]] = fs[i]; rows.push(row); if (pos + 2 <= data.length && data[pos] === 0 && data[pos + 1] === 0) pos += 2; } else break;
    }
    return rows;
  }
}

const ALL_STYLES = ['공장.와우', '공장.동두천', '공장.지라니', '공장.NKT', '공장.개성', '공장.DSK', '공장.에이스'];

async function getMaxStyleId(client) {
  const rows = await client.query("SELECT CONCAT(MAX(StyleID),'') as mx FROM StyleMt");
  return rows.length ? parseInt((rows[0].mx || '0').trim()) : 0;
}

async function getExistingStyles(client) {
  const rows = await client.query("SELECT CONCAT(StyleName,'') as sn FROM StyleMt");
  return new Set(rows.map(r => (r.sn || '').trim()));
}

async function registerStyles(ip, server, asp, label) {
  console.log(`\n${'='.repeat(50)}`);
  console.log(`  ${label} (${asp})`);
  console.log(`${'='.repeat(50)}`);

  const client = new Midas7Client(ip);
  await client.setSession(server, asp);

  const existing = await getExistingStyles(client);
  const missing = ALL_STYLES.filter(s => !existing.has(s));

  if (missing.length === 0) {
    console.log('  ✅ 7개 전부 이미 등록됨');
    return 0;
  }

  console.log(`  등록 필요: ${missing.join(', ')}`);

  let maxId = await getMaxStyleId(client);
  console.log(`  현재 최대 StyleID: ${maxId}`);

  let registered = 0;
  for (const styleName of missing) {
    maxId++;
    const sql = `INSERT INTO StyleMt (StyleID, StyleName, IsSleep) VALUES (${maxId}, '${styleName}', 0)`;
    try {
      await client.exec(sql);
      console.log(`  ✅ StyleID=${maxId}  ${styleName}`);
      registered++;
    } catch (e) {
      console.log(`  ❌ ${styleName}: ${e.message.substring(0, 100)}`);
      // Try with query method as fallback
      try {
        await client.query(sql);
        console.log(`  ✅ (query fallback) StyleID=${maxId}  ${styleName}`);
        registered++;
      } catch (e2) {
        console.log(`  ❌ fallback도 실패: ${e2.message.substring(0, 100)}`);
      }
    }
  }

  // Verify
  console.log(`\n  검증 중...`);
  const afterStyles = await getExistingStyles(client);
  const verified = ALL_STYLES.filter(s => afterStyles.has(s));
  console.log(`  결과: ${verified.length}/7 등록됨`);
  for (const s of ALL_STYLES) {
    console.log(`    ${afterStyles.has(s) ? '✅' : '❌'} ${s}`);
  }

  return registered;
}

async function main() {
  let total = 0;

  // 1. m7hvvintage (홍대빈티지 계정) - 3개 추가 필요
  total += await registerStyles('211.251.239.87', 'midas06.dsds.co.kr', 'm7hvvintage', '홍대빈티지 계정 (홍대빈/산타홍대/산타성수/성수빈)');

  // 2. m7hdsalon (리마인 계정) - 7개 추가 필요
  total += await registerStyles('211.43.12.45', 'midas05.dsds.co.kr', 'm7hdsalon', '리마인 계정');

  // 3. m7dmvintage (디엠빈티지 계정) - 7개 추가 필요
  total += await registerStyles('211.43.12.45', 'midas05.dsds.co.kr', 'm7dmvintage', '디엠빈티지 계정');

  console.log(`\n${'='.repeat(50)}`);
  console.log(`  총 ${total}개 스타일 등록 완료`);
  console.log(`${'='.repeat(50)}`);
}

main().catch(e => console.error('Error:', e.message));
