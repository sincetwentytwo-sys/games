/**
 * 마이다스 매니저 DB에서 매장별 ASP그룹 매핑 조회
 */
const http = require('http');
const crypto = require('crypto');
const zlib = require('zlib');

class Midas7Client {
  constructor(host = '211.253.39.67', port = 8201) {
    this.host = host;
    this.port = port;
    this.clientId = crypto.randomBytes(16);
  }
  _ws(s) {
    const buf = Buffer.from(s, 'utf16le');
    const len = Buffer.alloc(4);
    len.writeUInt32LE(s.length);
    return Buffer.concat([len, buf]);
  }
  async _call(method, params = Buffer.alloc(0)) {
    const svc = 'Midas7Service';
    const parts = [];
    parts.push(Buffer.from('RO107\x00'));
    parts.push(Buffer.alloc(6));
    parts.push(this.clientId);
    const svcLen = Buffer.alloc(4); svcLen.writeUInt32LE(svc.length); parts.push(svcLen);
    parts.push(Buffer.from(svc, 'ascii'));
    const methLen = Buffer.alloc(4); methLen.writeUInt32LE(method.length); parts.push(methLen);
    parts.push(Buffer.from(method, 'ascii'));
    parts.push(params);
    const msg = Buffer.concat(parts);
    return new Promise((resolve, reject) => {
      const req = http.request({
        hostname: this.host, port: this.port, path: '/bin', method: 'POST',
        headers: {
          'Accept': 'application/octet-stream', 'Content-Type': 'application/binary',
          'Accept-Encoding': 'identity', 'User-Agent': 'RemObjects SDK',
          'Cache-Control': 'no-cache', 'Content-Length': msg.length,
        },
        timeout: 10000,
      }, (res) => {
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => {
          let body = Buffer.concat(chunks);
          if (!body.subarray(0, 5).equals(Buffer.from('RO107'))) { reject(new Error('Invalid')); return; }
          if (body.includes(Buffer.from('Exception'))) {
            const idx = body.indexOf(Buffer.from('Exception'));
            reject(new Error(body.subarray(idx, idx+200).toString('ascii')));
            return;
          }
          if (body.length > 28 && body[5] === 0x01) {
            try { body = Buffer.concat([body.subarray(0, 5), Buffer.from([0x00]), body.subarray(6, 28), zlib.inflateSync(body.subarray(28))]); } catch(e) {}
          }
          resolve(body);
        });
      });
      req.on('error', reject);
      req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
      req.write(msg);
      req.end();
    });
  }
  _getCds(resp) {
    let off = 28;
    if (off + 4 > resp.length) return Buffer.alloc(0);
    const sl = resp.readUInt32LE(off); off += 4 + sl;
    if (off + 4 > resp.length) return Buffer.alloc(0);
    const ml = resp.readUInt32LE(off); off += 4 + ml;
    return resp.subarray(off);
  }
  async setSession(server, aspGroup) {
    await this._call('SetSession', Buffer.concat([this._ws(server), this._ws(aspGroup)]));
  }
  async query(sql) {
    const parts = [];
    parts.push(this._ws('prvQuery'));
    const neg1 = Buffer.alloc(4); neg1.writeInt32LE(-1); parts.push(neg1);
    const one = Buffer.alloc(4); one.writeUInt32LE(1); parts.push(one);
    parts.push(this._ws(sql));
    parts.push(Buffer.from([0x01, 0x04, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]));
    const resp = await this._call('AS_GetRecords', Buffer.concat(parts));
    return this._parseCds(resp);
  }
  _parseCds(resp) {
    const data = this._getCds(resp);
    if (data.length < 50) return [];
    const fields = [];
    let pos = 0x28;
    const skip = new Set(['WIDTH','DECIMALS','DEFAULT_ORDER','CHANGE_LOG','SERVER_CALC','LCID','SUBTYPE','UNITS']);
    while (pos < Math.min(data.length, 2000)) {
      const nl = data[pos];
      if (nl >= 1 && nl <= 30 && pos + 1 + nl < data.length) {
        const nb = data.subarray(pos + 1, pos + 1 + nl);
        if ([...nb].every(b => b > 0x20 && b < 0x7f)) {
          const n = nb.toString('ascii');
          if (!skip.has(n)) { fields.push(n); pos += 1 + nl; continue; }
        }
      }
      pos++;
    }
    if (!fields.length) return [];
    let rs = -1;
    for (let i = 0x28; i < Math.min(data.length - 4, 2000); i++) {
      if (data[i]===0 && data[i+1]===0 && data[i+2]===0 && data[i+3]===0 && i+4<data.length && data[i+4]>0 && data[i+4]<200) { rs=i+4; break; }
    }
    if (rs === -1) return [];
    const rows = []; pos = rs; const nf = fields.length;
    while (pos < data.length && rows.length < 50000) {
      const fs = []; let ok = true;
      for (let f = 0; f < nf; f++) {
        if (pos >= data.length) { ok=false; break; }
        const fl = data[pos]; pos++;
        if (fl === 0) { fs.push(''); continue; }
        if (pos + fl > data.length) { ok=false; break; }
        fs.push(data.subarray(pos, pos+fl).toString('utf16le'));
        pos += fl;
      }
      if (ok && fs.length === nf) {
        const row = {}; for (let i=0;i<nf;i++) row[fields[i]]=fs[i];
        rows.push(row);
        if (pos+2<=data.length && data[pos]===0 && data[pos+1]===0) pos+=2;
      } else break;
    }
    return rows;
  }
}

async function tryAspGroup(aspGroup) {
  const client = new Midas7Client();
  try {
    await client.setSession('midas11.dsds.co.kr', aspGroup);
    const sites = await client.query(
      "SELECT CONCAT(SiteID,'') as sid, CONCAT(SiteName,'') as sn FROM SiteMt ORDER BY SiteID"
    );
    if (sites.length > 0) {
      console.log(`\n✅ ${aspGroup} — ${sites.length}개 매장:`);
      for (const s of sites) {
        console.log(`   SiteID=${(s.sid||'').trim()}  ${(s.sn||'').trim()}`);
      }
      // Check styles
      const styles = await client.query(
        "SELECT CONCAT(StyleID,'') as sid, CONCAT(StyleName,'') as sn FROM StyleMt WHERE StyleName LIKE '%공장%' ORDER BY StyleID"
      );
      console.log(`   공장 스타일: ${styles.length}개`);
      for (const st of styles) {
        console.log(`     StyleID=${(st.sid||'').trim()}  ${(st.sn||'').trim()}`);
      }
      return true;
    }
  } catch (e) {
    // Silent fail
  }
  return false;
}

async function main() {
  // Known working
  console.log('=== 알려진 계정 ===');
  await tryAspGroup('m7itsit');

  // Try common patterns for other accounts
  console.log('\n=== 다른 계정 탐색 ===');
  const candidates = [
    // 홍대빈티지/산타홍대/산타성수/성수빈티지 계정
    'm7hongbin', 'm7hv', 'm7hongdae', 'm7vintage', 'm7vshongdae',
    'm7santa', 'm7vs', 'm7vsanta', 'm7vintagesanta',
    'm7sungsu', 'm7sv', 'm7ssv',
    // 리마인 계정
    'm7rimain', 'm7rm', 'm7remain', 'm7remaine', 'm7rimaine',
    // 디엠빈티지 계정
    'm7dm', 'm7dmv', 'm7dmvintage', 'm7diem',
    // 기타 패턴
    'm7itsit2', 'm7itsit3', 'm7itsit4',
    'm7hongv', 'm7hbin', 'm7hongbv',
  ];

  for (const asp of candidates) {
    process.stdout.write(`  ${asp}... `);
    const found = await tryAspGroup(asp);
    if (!found) console.log('❌');
  }
}

main().catch(e => console.error('Error:', e.message));
