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

async function check(ip, sv, asp, label) {
  const c = new C(ip, 8201);
  await c.ss(sv, asp);
  console.log('\n=== ' + label + ' ===');

  // 중복 카운트
  const cnt = await c.q("SELECT CONCAT(COUNT(*),'') as d FROM (SELECT EANCode FROM ItemMt WHERE EANCode!='' AND EANCode IS NOT NULL GROUP BY EANCode HAVING COUNT(*)>1) t");
  const dupCount = parseInt((cnt[0] || {}).d || '0');
  console.log('중복 종류: ' + dupCount);

  if (dupCount === 0) {
    console.log('  ✅ 중복 없음');
    return;
  }

  // 내가 부여한 범위(MAX+1000 이상)에서 중복 수
  // m7itsit 기존 MAX = 2886000940082
  // 홍대빈 MAX = 2000001006718 (대략)
  // 등등... 원래 MAX를 모르니 임계값을 여러개 테스트

  // 중복 바코드 + 해당 상품 개수 가져오기 (텍스트 1필드로)
  const details = await c.q("SELECT CONCAT(EANCode,'@',COUNT(*)) as d FROM ItemMt WHERE EANCode!='' AND EANCode IS NOT NULL GROUP BY EANCode HAVING COUNT(*)>1");
  for (const r of details) {
    const [code, num] = (r.d || '').split('@');
    if (!code) continue;
    console.log('  중복: "' + code.trim() + '" (' + (num || '').trim() + '개)');

    // 해당 바코드 상품 조회 (단일 필드)
    const items = await c.q("SELECT CONCAT(ItemName,'@',StyleID) as d FROM ItemMt WHERE EANCode='" + code.trim() + "'");
    for (const it of items) {
      const [nm, sid] = (it.d || '').split('@');
      console.log('    → 이름:"' + (nm || '').trim() + '" StyleID:' + (sid || '').trim());
    }
  }
}

async function main() {
  await check('211.253.39.67', 'midas11.dsds.co.kr', 'm7itsit', 'm7itsit');
  await check('211.251.239.87', 'midas06.dsds.co.kr', 'm7hvvintage', '홍대빈티지');
  await check('211.43.12.45', 'midas05.dsds.co.kr', 'm7hdsalon', '리마인');
  await check('211.43.12.45', 'midas05.dsds.co.kr', 'm7dmvintage', '디엠빈티지');
}

main().catch(e => console.error('Error:', e.message));
