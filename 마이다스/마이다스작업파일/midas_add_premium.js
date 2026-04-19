/**
 * 명품 상의/하의/아우터 + 가죽 아우터 추가
 * 9개 공장 × 4개 계정 전부
 * - 명품: 49,000~499,000 (X5000, X9000 + 49000)
 * - 가죽: 89,000~309,000
 * - 품번 ☆, 비고 260413
 * - 내부바코드: prefix + ItemID(5자리) + EAN13 체크섬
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
      const rq = http.request({
        hostname: this.host, port: this.port, path: '/bin', method: 'POST',
        headers: { 'Accept': 'application/octet-stream', 'Content-Type': 'application/binary', 'Accept-Encoding': 'identity', 'User-Agent': 'RemObjects SDK', 'Cache-Control': 'no-cache', 'Content-Length': msg.length },
        timeout: 60000,
      }, (r) => {
        const ch = []; r.on('data', c => ch.push(c));
        r.on('end', () => {
          let b = Buffer.concat(ch);
          if (!b.subarray(0, 5).equals(Buffer.from('RO107'))) { rej(new Error('Invalid')); return; }
          if (b.includes(Buffer.from('Exception'))) { const i = b.indexOf(Buffer.from('Exception')); rej(new Error(b.subarray(i, i + 300).toString('ascii'))); return; }
          if (b.length > 28 && b[5] === 0x01) { try { b = Buffer.concat([b.subarray(0, 5), Buffer.from([0x00]), b.subarray(6, 28), zlib.inflateSync(b.subarray(28))]); } catch (e) { } }
          res(b);
        });
      });
      rq.on('error', rej); rq.on('timeout', () => { rq.destroy(); rej(new Error('timeout')); }); rq.write(msg); rq.end();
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

function ean13Check(d12) {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = parseInt(d12[i]);
    sum += (i % 2 === 0) ? d : d * 3;
  }
  const mod = sum % 10;
  return mod === 0 ? 0 : 10 - mod;
}

function makeBarcode(prefix7, itemId) {
  const idStr = itemId.toString();
  if (idStr.length <= 5) {
    const d12 = prefix7 + idStr.padStart(5, '0');
    return d12 + ean13Check(d12);
  } else if (idStr.length === 6) {
    const d12 = prefix7.substring(0, 6) + idStr;
    return d12 + ean13Check(d12);
  } else {
    const d12 = prefix7.substring(0, 5) + idStr.padStart(7, '0');
    return d12 + ean13Check(d12);
  }
}

// 명품 가격: 49000 ~ 499000
function premiumPrices() {
  const prices = [49000];
  for (let m = 5; m <= 49; m++) {
    prices.push(m * 10000 + 5000);
    prices.push(m * 10000 + 9000);
  }
  return prices;
}

// 가죽 아우터 가격: 89000 ~ 309000
function leatherPrices() {
  const prices = [89000];
  for (let m = 9; m <= 30; m++) {
    prices.push(m * 10000 + 5000);
    prices.push(m * 10000 + 9000);
  }
  return prices;
}

const FACTORIES = ['WR', 'WZ', 'DR', 'NK', 'DT', 'AT', 'ST', 'JR', 'GT'];
const ACCOUNTS = [
  { ip: '211.253.39.67', sv: 'midas11.dsds.co.kr', asp: 'm7itsit', label: 'm7itsit', needAC: false, sites: 5, prefix: '2886000' },
  { ip: '211.251.239.87', sv: 'midas06.dsds.co.kr', asp: 'm7hvvintage', label: '홍대빈티지', needAC: false, sites: 5, prefix: '2000000' },
  { ip: '211.43.12.45', sv: 'midas05.dsds.co.kr', asp: 'm7hdsalon', label: '리마인', needAC: true, sites: 1, prefix: '2886000' },
  { ip: '211.43.12.45', sv: 'midas05.dsds.co.kr', asp: 'm7dmvintage', label: '디엠빈티지', needAC: true, sites: 2, prefix: '2000000' },
];

const CATEGORIES = [
  { label: '명품 상의', priceFn: premiumPrices },
  { label: '명품 하의', priceFn: premiumPrices },
  { label: '명품 아우터', priceFn: premiumPrices },
  { label: '가죽 아우터', priceFn: leatherPrices },
];

async function processAcc(acc) {
  console.log(`\n═══ ${acc.label} (prefix ${acc.prefix}) ═══`);
  const c = new C(acc.ip, 8201);
  await c.ss(acc.sv, acc.asp);
  if (acc.needAC) await c.q('SET autocommit=1');

  // 공장 스타일 매핑
  const styles = await c.q("SELECT CONCAT(StyleID,'|||',StyleName) as d FROM StyleMt WHERE StyleName LIKE '공장.%'");
  const styleMap = {};
  for (const s of styles) {
    const [id, nm] = (s.d || '').split('|||');
    if (id && nm) {
      const name = nm.trim();
      const init = name.replace('공장.', '');
      styleMap[init] = parseInt(id.trim());
    }
  }

  // ByrID
  const byrs = await c.q("SELECT CONCAT(ByrID,'') as v FROM byrmt WHERE ByrName='잇츠아이티'");
  const byrId = byrs.length ? parseInt((byrs[0].v || '2').trim()) : 2;

  // MAX ItemID
  const maxIt = await c.q("SELECT CONCAT(MAX(ItemID),'') as m FROM ItemMt");
  let nextId = parseInt((maxIt[0] || {}).m || '0') + 1;
  console.log(`  시작 ItemID: ${nextId}`);

  let totalInserted = 0;
  const itemIds = [];

  for (const init of FACTORIES) {
    const styleId = styleMap[init];
    if (!styleId) { console.log(`  ⚠️ ${init} 스타일 없음`); continue; }

    for (const cat of CATEGORIES) {
      const prices = cat.priceFn();
      // 기존 동일 품명 체크 후 스킵
      const existItem = await c.q(`SELECT CONCAT(COUNT(*),'') as c FROM ItemMt WHERE StyleID=${styleId} AND ItemName LIKE '${init} ${cat.label}%'`);
      const existCnt = parseInt((existItem[0] || {}).c || '0');
      if (existCnt > 0) {
        await c.q(`DELETE FROM ItemMt WHERE StyleID=${styleId} AND ItemName LIKE '${init} ${cat.label}%'`);
        if (acc.needAC) await c.q('COMMIT');
      }

      for (const price of prices) {
        const priceK = Math.floor(price / 1000);
        const itemName = `${init} ${cat.label} ${priceK}`;
        try {
          await c.q(`INSERT INTO ItemMt (ItemID,ItemName,StyleID,ByrID,BasePrice,ItemCode,IsSleep1) VALUES (${nextId},'${esc(itemName)}',${styleId},${byrId},${price},'☆',0)`);
          itemIds.push(nextId);
          totalInserted++;
        } catch (e) {
          console.log(`  ❌ ${itemName}: ${e.message.substring(0, 60)}`);
        }
        nextId++;
      }
      if (acc.needAC) await c.q('COMMIT');
    }
    process.stdout.write(`\r  ${init} 완료 (누적 ${totalInserted})`);
  }
  console.log('');

  // 추가된 상품들 UPDATE: BasePrice1~N, ItemCode, Descr, EANCode
  console.log('  가격/비고/바코드 업데이트 중...');

  // BasePrice1~N 복사, ItemCode, Descr 설정
  const sets = [];
  for (let i = 1; i <= acc.sites; i++) sets.push(`BasePrice${i}=BasePrice`);
  sets.push("ItemCode='☆'", "Descr='260413'");
  // 새로 추가한 ItemID들만
  if (itemIds.length > 0) {
    const idStr = itemIds.join(',');
    await c.q(`UPDATE ItemMt SET ${sets.join(',')} WHERE ItemID IN (${idStr})`);
    if (acc.needAC) await c.q('COMMIT');
  }

  // EANCode: ItemID 기반
  let bcCount = 0;
  for (const id of itemIds) {
    const bc = makeBarcode(acc.prefix, id);
    await c.q(`UPDATE ItemMt SET EANCode='${bc}' WHERE ItemID=${id}`);
    bcCount++;
    if (bcCount % 500 === 0) {
      if (acc.needAC) await c.q('COMMIT');
      process.stdout.write(`\r  바코드: ${bcCount}/${itemIds.length}`);
    }
  }
  if (acc.needAC) await c.q('COMMIT');
  console.log(`\r  ✅ 등록: ${totalInserted}개, 바코드: ${bcCount}개 완료`);
}

async function main() {
  console.log('명품 상의/하의/아우터: ' + premiumPrices().length + '개 가격대');
  console.log('가죽 아우터: ' + leatherPrices().length + '개 가격대');
  console.log('예상 총 개수: ' + (premiumPrices().length * 3 + leatherPrices().length) + ' x 9공장 = ' + (premiumPrices().length * 3 + leatherPrices().length) * 9 + ' /계정');

  for (const acc of ACCOUNTS) await processAcc(acc);
}

main().catch(e => console.error('Error:', e.message));
