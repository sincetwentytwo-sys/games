/**
 * m7itsit DB에서 ASP그룹 매핑 관련 테이블 탐색
 */
const http = require('http');
const crypto = require('crypto');
const zlib = require('zlib');

class Midas7Client {
  constructor(host = '211.253.39.67', port = 8201) {
    this.host = host; this.port = port; this.clientId = crypto.randomBytes(16);
  }
  _ws(s) { const buf = Buffer.from(s, 'utf16le'); const len = Buffer.alloc(4); len.writeUInt32LE(s.length); return Buffer.concat([len, buf]); }
  async _call(method, params = Buffer.alloc(0)) {
    const svc = 'Midas7Service';
    const parts = [Buffer.from('RO107\x00'), Buffer.alloc(6), this.clientId];
    const svcLen = Buffer.alloc(4); svcLen.writeUInt32LE(svc.length); parts.push(svcLen, Buffer.from(svc, 'ascii'));
    const methLen = Buffer.alloc(4); methLen.writeUInt32LE(method.length); parts.push(methLen, Buffer.from(method, 'ascii'));
    parts.push(params);
    const msg = Buffer.concat(parts);
    return new Promise((resolve, reject) => {
      const req = http.request({ hostname: this.host, port: this.port, path: '/bin', method: 'POST',
        headers: { 'Accept': 'application/octet-stream', 'Content-Type': 'application/binary', 'Accept-Encoding': 'identity', 'User-Agent': 'RemObjects SDK', 'Cache-Control': 'no-cache', 'Content-Length': msg.length }, timeout: 15000,
      }, (res) => {
        const chunks = []; res.on('data', c => chunks.push(c));
        res.on('end', () => {
          let body = Buffer.concat(chunks);
          if (!body.subarray(0,5).equals(Buffer.from('RO107'))) { reject(new Error('Invalid')); return; }
          if (body.includes(Buffer.from('Exception'))) { const idx = body.indexOf(Buffer.from('Exception')); reject(new Error(body.subarray(idx,idx+300).toString('ascii'))); return; }
          if (body.length > 28 && body[5] === 0x01) { try { body = Buffer.concat([body.subarray(0,5), Buffer.from([0x00]), body.subarray(6,28), zlib.inflateSync(body.subarray(28))]); } catch(e) {} }
          resolve(body);
        });
      });
      req.on('error', reject); req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
      req.write(msg); req.end();
    });
  }
  _getCds(resp) { let off=28; if(off+4>resp.length) return Buffer.alloc(0); const sl=resp.readUInt32LE(off); off+=4+sl; if(off+4>resp.length) return Buffer.alloc(0); const ml=resp.readUInt32LE(off); off+=4+ml; return resp.subarray(off); }
  async setSession(server, aspGroup) { await this._call('SetSession', Buffer.concat([this._ws(server), this._ws(aspGroup)])); }
  async query(sql) {
    const parts = [this._ws('prvQuery')];
    const neg1 = Buffer.alloc(4); neg1.writeInt32LE(-1); parts.push(neg1);
    const one = Buffer.alloc(4); one.writeUInt32LE(1); parts.push(one);
    parts.push(this._ws(sql));
    parts.push(Buffer.from([0x01,0x04,0x00,0x00,0x00,0x01,0x00,0x00,0x00,0x00,0x00,0x00,0x00]));
    const resp = await this._call('AS_GetRecords', Buffer.concat(parts));
    return this._parseCds(resp);
  }
  _parseCds(resp) {
    const data = this._getCds(resp); if (data.length < 50) return [];
    const fields = []; let pos = 0x28;
    const skip = new Set(['WIDTH','DECIMALS','DEFAULT_ORDER','CHANGE_LOG','SERVER_CALC','LCID','SUBTYPE','UNITS']);
    while (pos < Math.min(data.length, 2000)) {
      const nl = data[pos];
      if (nl>=1 && nl<=30 && pos+1+nl<data.length) {
        const nb = data.subarray(pos+1, pos+1+nl);
        if ([...nb].every(b => b>0x20 && b<0x7f)) { const n=nb.toString('ascii'); if(!skip.has(n)){fields.push(n);pos+=1+nl;continue;}}
      }
      pos++;
    }
    if (!fields.length) return [];
    let rs = -1;
    for (let i=0x28; i<Math.min(data.length-4,2000); i++) { if(data[i]===0&&data[i+1]===0&&data[i+2]===0&&data[i+3]===0&&i+4<data.length&&data[i+4]>0&&data[i+4]<200){rs=i+4;break;} }
    if (rs===-1) return [];
    const rows=[]; pos=rs; const nf=fields.length;
    while (pos<data.length && rows.length<50000) {
      const fs=[]; let ok=true;
      for(let f=0;f<nf;f++){if(pos>=data.length){ok=false;break;} const fl=data[pos];pos++; if(fl===0){fs.push('');continue;} if(pos+fl>data.length){ok=false;break;} fs.push(data.subarray(pos,pos+fl).toString('utf16le'));pos+=fl;}
      if(ok&&fs.length===nf){const row={};for(let i=0;i<nf;i++)row[fields[i]]=fs[i];rows.push(row);if(pos+2<=data.length&&data[pos]===0&&data[pos+1]===0)pos+=2;}else break;
    }
    return rows;
  }
}

async function main() {
  const client = new Midas7Client();
  await client.setSession('midas11.dsds.co.kr', 'm7itsit');

  // 1. List all tables
  console.log('[1] 테이블 목록 조회...');
  try {
    const tables = await client.query("SHOW TABLES");
    console.log('Tables:', tables);
  } catch(e) {
    console.log('SHOW TABLES failed:', e.message.substring(0, 100));
  }

  // 2. Try INFORMATION_SCHEMA
  console.log('\n[2] information_schema 조회...');
  try {
    const tables = await client.query(
      "SELECT CONCAT(TABLE_NAME,'') as tn FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME"
    );
    for (const t of tables) {
      const name = (t.tn || '').trim();
      if (name.toLowerCase().includes('asp') || name.toLowerCase().includes('site') ||
          name.toLowerCase().includes('server') || name.toLowerCase().includes('shop') ||
          name.toLowerCase().includes('branch') || name.toLowerCase().includes('config') ||
          name.toLowerCase().includes('group') || name.toLowerCase().includes('multi')) {
        console.log(`  📌 ${name}`);
      }
    }
    console.log(`  총 ${tables.length}개 테이블`);
  } catch(e) {
    console.log('INFORMATION_SCHEMA failed:', e.message.substring(0, 100));
  }

  // 3. Check SiteMt for ASP group columns
  console.log('\n[3] SiteMt 컬럼 조회...');
  try {
    const cols = await client.query(
      "SELECT CONCAT(COLUMN_NAME,'') as cn, CONCAT(DATA_TYPE,'') as dt FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='SiteMt' ORDER BY ORDINAL_POSITION"
    );
    for (const c of cols) {
      console.log(`  ${(c.cn||'').trim()} (${(c.dt||'').trim()})`);
    }
  } catch(e) {
    console.log('SiteMt columns failed:', e.message.substring(0, 100));
  }

  // 4. Full SiteMt data
  console.log('\n[4] SiteMt 전체 데이터...');
  try {
    const rows = await client.query("SELECT * FROM SiteMt ORDER BY SiteID");
    for (const r of rows) {
      console.log('  ', JSON.stringify(r));
    }
  } catch(e) {
    console.log('SiteMt full query failed:', e.message.substring(0, 200));
  }
}

main().catch(e => console.error('Error:', e.message));
