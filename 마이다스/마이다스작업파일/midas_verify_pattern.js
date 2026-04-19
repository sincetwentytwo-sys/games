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

function ean13(d12) {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = parseInt(d12[i]);
    sum += (i % 2 === 0) ? d : d * 3;
  }
  const mod = sum % 10;
  return mod === 0 ? 0 : 10 - mod;
}

async function analyze(ip, sv, asp, label) {
  const c = new C(ip, 8201);
  await c.ss(sv, asp);
  console.log('\n=== ' + label + ' ===');

  // 기존 상품 — 공장 외 StyleID (내가 안 건드린 것)
  // StyleID 1~50 사이에서 EANCode 있는 상품
  const old = await c.q("SELECT CONCAT(ItemID,'@',EANCode) as d FROM ItemMt WHERE StyleID BETWEEN 1 AND 50 AND EANCode REGEXP '^[0-9]{13}$' ORDER BY ItemID LIMIT 10");
  console.log('기존 상품 (StyleID 1~50):');
  for (const s of old) {
    const [id, code] = (s.d || '').split('@');
    if (!id) continue;
    const itemId = parseInt(id.trim());
    const c13 = (code || '').trim();

    // prefix 추론: 13자리 - 5자리ItemID - 1자리체크섬 = 7자리 prefix
    // 또는 6자리 ItemID 사용 가능
    const idStr5 = itemId.toString().padStart(5, '0');
    const idStr6 = itemId.toString().padStart(6, '0');
    const idStr7 = itemId.toString().padStart(7, '0');

    let match = '';
    // 7-prefix + 5-id 시도
    if (c13.length === 13) {
      const p7 = c13.substring(0, 7);
      const idPart = c13.substring(7, 12);
      const ck = c13.substring(12);
      const expCk = ean13(p7 + idPart);
      if (parseInt(idPart) === itemId && parseInt(ck) === expCk) {
        match = `prefix7="${p7}" id="${idPart}" check="${ck}"`;
      }
      // 6-prefix + 6-id
      if (!match) {
        const p6 = c13.substring(0, 6);
        const id6 = c13.substring(6, 12);
        const expCk2 = ean13(p6 + id6);
        if (parseInt(id6) === itemId && parseInt(ck) === expCk2) {
          match = `prefix6="${p6}" id="${id6}" check="${ck}"`;
        }
      }
    }

    console.log(`  ItemID=${itemId} EANCode="${c13}" ${match || '❌ 패턴 불일치'}`);
  }
}

async function main() {
  await analyze('211.253.39.67', 'midas11.dsds.co.kr', 'm7itsit', 'm7itsit');
  await analyze('211.251.239.87', 'midas06.dsds.co.kr', 'm7hvvintage', '홍대빈티지');
  await analyze('211.43.12.45', 'midas05.dsds.co.kr', 'm7hdsalon', '리마인');
  await analyze('211.43.12.45', 'midas05.dsds.co.kr', 'm7dmvintage', '디엠빈티지');
}

main().catch(e => console.error('Error:', e.message));
