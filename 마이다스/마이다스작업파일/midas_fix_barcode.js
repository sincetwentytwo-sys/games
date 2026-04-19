/**
 * EAN-13 바코드 체크섬 재계산
 * 내가 할당한 바코드의 마지막 자리를 유효한 체크섬으로 수정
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
          const ch=[];
          r.on('data',c=>ch.push(c));
          r.on('end',()=>{
            let b=Buffer.concat(ch);
            if(!b.subarray(0,5).equals(Buffer.from('RO107'))){rej(new Error('Invalid'));return;}
            if(b.includes(Buffer.from('Exception'))){const i=b.indexOf(Buffer.from('Exception'));rej(new Error(b.subarray(i,i+300).toString('ascii')));return;}
            if(b.length>28&&b[5]===0x01){try{b=Buffer.concat([b.subarray(0,5),Buffer.from([0x00]),b.subarray(6,28),zlib.inflateSync(b.subarray(28))]);}catch(e){}}
            res(b);
          });
        });
      rq.on('error',rej);
      rq.on('timeout',()=>{rq.destroy();rej(new Error('timeout'));});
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
    const d=this._getCds(resp);
    if(d.length<50)return[];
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
        const row={};
        for(let i=0;i<nf;i++)row[f[i]]=fs[i];
        rows.push(row);
        if(p+2<=d.length&&d[p]===0&&d[p+1]===0)p+=2;
      } else break;
    }
    return rows;
  }
}

// EAN-13 체크섬 계산
function ean13Checksum(digits12) {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = parseInt(digits12[i]);
    sum += (i % 2 === 0) ? d : d * 3;
  }
  const mod = sum % 10;
  return mod === 0 ? 0 : 10 - mod;
}

function makeEan13(num12) {
  const s = num12.toString().padStart(12, '0');
  return s + ean13Checksum(s);
}

const ACCOUNTS = [
  { ip: '211.253.39.67', sv: 'midas11.dsds.co.kr', asp: 'm7itsit', label: 'm7itsit', needAC: false, startRange: 2886000941083n },
  { ip: '211.251.239.87', sv: 'midas06.dsds.co.kr', asp: 'm7hvvintage', label: '홍대빈티지', needAC: false, startRange: 2000001007719n },
  { ip: '211.43.12.45', sv: 'midas05.dsds.co.kr', asp: 'm7hdsalon', label: '리마인', needAC: true, startRange: 2886000196995n },
  { ip: '211.43.12.45', sv: 'midas05.dsds.co.kr', asp: 'm7dmvintage', label: '디엠빈티지', needAC: true, startRange: 2000000059658n },
];

async function fix(acc) {
  console.log('\n═══ ' + acc.label + ' ═══');
  const c = new C(acc.ip, 8201);
  await c.ss(acc.sv, acc.asp);
  if (acc.needAC) await c.q('SET autocommit=1');

  // 내가 부여한 바코드 범위 조회 (체크섬 있을/없을 혼재 가능)
  const items = await c.q(`SELECT CONCAT(ItemID,'@',EANCode) as d FROM ItemMt WHERE CAST(EANCode AS UNSIGNED) >= ${acc.startRange} ORDER BY EANCode`);
  console.log('  내 범위 바코드: ' + items.length + '개');

  // 11자리 prefix(2886000941) 기준으로 카운터 발급
  // 중복 방지용 starting 12-digit number
  let next12 = acc.startRange / 10n; // 12자리로 만들기 위해 끝자리 제거

  // 순차 발급할 때 중복 안 되도록 더 크게 시작
  next12 = (acc.startRange / 10n) + 1000n;

  let updated = 0;
  for (const it of items) {
    const [id, oldCode] = (it.d || '').split('@');
    if (!id) continue;

    const newCode = makeEan13(next12);
    if (newCode !== (oldCode || '').trim()) {
      await c.q(`UPDATE ItemMt SET EANCode='${newCode}' WHERE ItemID=${id.trim()}`);
      updated++;
    }
    next12++;

    if (updated % 500 === 0) {
      if (acc.needAC) await c.q('COMMIT');
      process.stdout.write(`\r  ${updated}/${items.length}`);
    }
  }
  if (acc.needAC) await c.q('COMMIT');

  // 검증: 샘플 바코드 체크섬 확인
  const sample = await c.q(`SELECT CONCAT(EANCode,'') as d FROM ItemMt WHERE CAST(EANCode AS UNSIGNED) >= ${acc.startRange} LIMIT 3`);
  console.log('\r  ✅ 수정: ' + updated + '개. 샘플 검증:');
  for (const s of sample) {
    const code = (s.d || '').trim();
    if (code.length === 13) {
      const prefix = code.substring(0, 12);
      const check = code.substring(12);
      const expected = ean13Checksum(prefix);
      console.log(`    ${code} → 체크섬 ${check} (기대: ${expected}) ${parseInt(check) === expected ? '✅' : '❌'}`);
    }
  }
}

async function main() {
  for (const acc of ACCOUNTS) await fix(acc);
}

main().catch(e => console.error('Error:', e.message));
