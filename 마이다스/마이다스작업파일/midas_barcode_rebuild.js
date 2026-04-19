/**
 * ItemID 기반 바코드 재생성
 * 기존 규칙: prefix(7) + ItemID(5 padded) + EAN-13 checksum(1)
 */
const http=require('http'),crypto=require('crypto'),zlib=require('zlib');

class C{
  constructor(h,p){this.host=h;this.port=p||8201;this.cid=crypto.randomBytes(16);}
  _ws(s){const b=Buffer.from(s,'utf16le');const l=Buffer.alloc(4);l.writeUInt32LE(s.length);return Buffer.concat([l,b]);}
  async _call(m,p=Buffer.alloc(0)){
    const svc='Midas7Service';
    const pts=[Buffer.from('RO107\x00'),Buffer.alloc(6),this.cid];
    const sl=Buffer.alloc(4);sl.writeUInt32LE(svc.length);pts.push(sl,Buffer.from(svc,'ascii'));
    const ml=Buffer.alloc(4);ml.writeUInt32LE(m.length);pts.push(ml,Buffer.from(m,'ascii'));
    pts.push(p);
    const msg=Buffer.concat(pts);
    return new Promise((res,rej)=>{
      const rq=http.request({hostname:this.host,port:this.port,path:'/bin',method:'POST',
        headers:{'Accept':'application/octet-stream','Content-Type':'application/binary','Accept-Encoding':'identity','User-Agent':'RemObjects SDK','Cache-Control':'no-cache','Content-Length':msg.length},
        timeout:60000},(r)=>{
          const ch=[];r.on('data',c=>ch.push(c));
          r.on('end',()=>{
            let b=Buffer.concat(ch);
            if(!b.subarray(0,5).equals(Buffer.from('RO107'))){rej(new Error('Invalid'));return;}
            if(b.includes(Buffer.from('Exception'))){const i=b.indexOf(Buffer.from('Exception'));rej(new Error(b.subarray(i,i+300).toString('ascii')));return;}
            if(b.length>28&&b[5]===0x01){try{b=Buffer.concat([b.subarray(0,5),Buffer.from([0x00]),b.subarray(6,28),zlib.inflateSync(b.subarray(28))]);}catch(e){}}
            res(b);
          });
        });
      rq.on('error',rej);rq.on('timeout',()=>{rq.destroy();rej(new Error('timeout'));});
      rq.write(msg);rq.end();
    });
  }
  _getCds(r){let o=28;if(o+4>r.length)return Buffer.alloc(0);const s=r.readUInt32LE(o);o+=4+s;if(o+4>r.length)return Buffer.alloc(0);const m=r.readUInt32LE(o);o+=4+m;return r.subarray(o);}
  async ss(sv,ag){await this._call('SetSession',Buffer.concat([this._ws(sv),this._ws(ag)]));}
  async q(sql){
    const pts=[this._ws('prvQuery')];
    const n=Buffer.alloc(4);n.writeInt32LE(-1);pts.push(n);
    const o=Buffer.alloc(4);o.writeUInt32LE(1);pts.push(o);
    pts.push(this._ws(sql));
    pts.push(Buffer.from([1,4,0,0,0,1,0,0,0,0,0,0,0]));
    const r=await this._call('AS_GetRecords',Buffer.concat(pts));
    return this._parseCds(r);
  }
  _parseCds(resp){
    const d=this._getCds(resp);if(d.length<50)return[];
    const f=[];let p=0x28;
    const sk=new Set(['WIDTH','DECIMALS','DEFAULT_ORDER','CHANGE_LOG','SERVER_CALC','LCID','SUBTYPE','UNITS']);
    while(p<Math.min(d.length,2000)){
      const nl=d[p];
      if(nl>=1&&nl<=30&&p+1+nl<d.length){
        const nb=d.subarray(p+1,p+1+nl);
        if([...nb].every(b=>b>0x20&&b<0x7f)){
          const n=nb.toString('ascii');
          if(!sk.has(n)){f.push(n);p+=1+nl;continue;}
        }
      }
      p++;
    }
    if(!f.length)return[];
    let rs=-1;
    for(let i=0x28;i<Math.min(d.length-4,2000);i++){
      if(d[i]===0&&d[i+1]===0&&d[i+2]===0&&d[i+3]===0&&i+4<d.length&&d[i+4]>0&&d[i+4]<200){rs=i+4;break;}
    }
    if(rs===-1)return[];
    const rows=[];p=rs;const nf=f.length;
    while(p<d.length&&rows.length<50000){
      const fs=[];let ok=true;
      for(let i=0;i<nf;i++){
        if(p>=d.length){ok=false;break;}
        const fl=d[p];p++;
        if(fl===0){fs.push('');continue;}
        if(p+fl>d.length){ok=false;break;}
        fs.push(d.subarray(p,p+fl).toString('utf16le'));
        p+=fl;
      }
      if(ok&&fs.length===nf){
        const row={};for(let i=0;i<nf;i++)row[f[i]]=fs[i];
        rows.push(row);
        if(p+2<=d.length&&d[p]===0&&d[p+1]===0)p+=2;
      } else break;
    }
    return rows;
  }
}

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
  // ItemID를 5자리로 zero-pad
  const idStr = itemId.toString();
  if (idStr.length > 5) {
    // ItemID가 5자리 넘으면 prefix 줄이기
    // prefix 6자리 + ItemID 6자리 = 12자리
    const p6 = prefix7.substring(0, 6);
    const id6 = idStr.padStart(6, '0');
    if (id6.length > 6) {
      // ItemID가 6자리도 넘으면 prefix 5자리
      const p5 = prefix7.substring(0, 5);
      const id7 = idStr.padStart(7, '0');
      const d12 = p5 + id7;
      return d12 + ean13Check(d12);
    }
    const d12 = p6 + id6;
    return d12 + ean13Check(d12);
  }
  const d12 = prefix7 + idStr.padStart(5, '0');
  return d12 + ean13Check(d12);
}

const ACCOUNTS = [
  { ip: '211.253.39.67', sv: 'midas11.dsds.co.kr', asp: 'm7itsit', label: 'm7itsit', needAC: false, prefix: '2886000' },
  { ip: '211.251.239.87', sv: 'midas06.dsds.co.kr', asp: 'm7hvvintage', label: '홍대빈티지', needAC: false, prefix: '2000000' },
  { ip: '211.43.12.45', sv: 'midas05.dsds.co.kr', asp: 'm7hdsalon', label: '리마인', needAC: true, prefix: '2886000' },
  { ip: '211.43.12.45', sv: 'midas05.dsds.co.kr', asp: 'm7dmvintage', label: '디엠빈티지', needAC: true, prefix: '2000000' },
];

async function rebuild(acc) {
  console.log('\n═══ ' + acc.label + ' (prefix ' + acc.prefix + ') ═══');
  const c = new C(acc.ip, 8201);
  await c.ss(acc.sv, acc.asp);
  if (acc.needAC) await c.q('SET autocommit=1');

  // 공장 스타일
  const styles = await c.q("SELECT CONCAT(StyleID,'') as d FROM StyleMt WHERE StyleName LIKE '공장.%'");
  const styleIds = styles.map(s => (s.d || '').trim()).filter(Boolean).join(',');

  // 공장 상품 전체 (ItemID + 현재 EANCode)
  const items = await c.q(`SELECT CONCAT(ItemID,'@',EANCode) as d FROM ItemMt WHERE StyleID IN (${styleIds})`);
  console.log('  공장 상품: ' + items.length + '개');

  // 샘플 1개로 기존 바코드 규칙 검증 (기존 작동 상품)
  const existing = await c.q(`SELECT CONCAT(ItemID,'@',EANCode) as d FROM ItemMt WHERE StyleID IN (${styleIds}) AND EANCode != '' AND EANCode IS NOT NULL LIMIT 5`);
  console.log('  기존 바코드 패턴 검증:');
  for (const e of existing) {
    const [id, code] = (e.d || '').split('@');
    if (!id) continue;
    const expected = makeBarcode(acc.prefix, parseInt(id));
    const actual = (code || '').trim();
    console.log(`    ItemID=${id.trim()} 실제="${actual}" 예상="${expected}" ${actual === expected ? '✅' : '⚠️'}`);
  }

  // 전체 재생성
  let updated = 0;
  for (const it of items) {
    const [id, oldCode] = (it.d || '').split('@');
    if (!id) continue;
    const itemId = parseInt(id.trim());
    if (isNaN(itemId)) continue;
    const newCode = makeBarcode(acc.prefix, itemId);

    if (newCode !== (oldCode || '').trim()) {
      await c.q(`UPDATE ItemMt SET EANCode='${newCode}' WHERE ItemID=${itemId}`);
      updated++;
      if (updated % 500 === 0) {
        if (acc.needAC) await c.q('COMMIT');
        process.stdout.write(`\r  ${updated}/${items.length}`);
      }
    }
  }
  if (acc.needAC) await c.q('COMMIT');
  console.log(`\r  ✅ 재생성: ${updated}개`);
}

async function main() {
  for (const acc of ACCOUNTS) await rebuild(acc);
}

main().catch(e => console.error('Error:', e.message));
