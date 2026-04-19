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

async function main(){
  const c = new C('211.251.239.87'); // 홍대빈티지
  await c.ss('midas06.dsds.co.kr', 'm7hvvintage');

  // 바코드 관련 테이블 전체 조회
  console.log('[1] 바코드 관련 테이블 검색...');
  const tables = await c.q("SELECT CONCAT(TABLE_NAME,'') as tn FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND (TABLE_NAME LIKE '%bar%' OR TABLE_NAME LIKE '%ean%' OR TABLE_NAME LIKE '%scan%' OR TABLE_NAME LIKE '%code%')");
  for (const t of tables) console.log('  ' + (t.tn || '').trim());

  // 기존 작동하는 상품의 바코드 패턴 확인
  console.log('\n[2] 기존 상품 바코드 샘플 (여러 스타일)...');
  const samples = await c.q("SELECT CONCAT(ItemName,'@',BarCode,'@',EANCode,'@',StyleID) as d FROM ItemMt WHERE BarCode!='' AND EANCode!='' AND StyleID IN (1,2,3,5,6,7) LIMIT 10");
  for (const s of samples) {
    const [nm,bc,ec,sid] = (s.d||'').split('@');
    console.log(`  "${(nm||'').trim()}" StyleID=${(sid||'').trim()} BarCode="${(bc||'').trim()}" EANCode="${(ec||'').trim()}"`);
  }

  // 바코드 prefix 분포 확인
  console.log('\n[3] EANCode prefix 분포 (첫 7자리)...');
  const prefixDist = await c.q("SELECT CONCAT(prefix,'@',cnt) as d FROM (SELECT SUBSTRING(EANCode,1,7) as prefix, COUNT(*) as cnt FROM ItemMt WHERE EANCode REGEXP '^[0-9]{13}$' GROUP BY SUBSTRING(EANCode,1,7) ORDER BY cnt DESC LIMIT 10) t");
  for (const p of prefixDist) {
    const [px, cn] = (p.d || '').split('@');
    console.log(`  ${(px||'').trim()}: ${(cn||'').trim()}개`);
  }

  // BarCode prefix
  console.log('\n[4] BarCode prefix 분포...');
  const bcDist = await c.q("SELECT CONCAT(prefix,'@',cnt) as d FROM (SELECT SUBSTRING(BarCode,1,3) as prefix, COUNT(*) as cnt FROM ItemMt WHERE BarCode REGEXP '^[0-9]{13}$' GROUP BY SUBSTRING(BarCode,1,3) ORDER BY cnt DESC LIMIT 10) t");
  for (const p of bcDist) {
    const [px, cn] = (p.d || '').split('@');
    console.log(`  ${(px||'').trim()}: ${(cn||'').trim()}개`);
  }

  // BarCode도 스캔용일 수 있음. 내가 할당한 상품에는 BarCode가 비어있는지 확인
  console.log('\n[5] 공장 상품 BarCode 현황...');
  const factoryBC = await c.q("SELECT CONCAT(hasBC,'@',cnt) as d FROM (SELECT CASE WHEN BarCode IS NULL OR BarCode='' THEN 'NULL' ELSE 'HAS' END as hasBC, COUNT(*) as cnt FROM ItemMt WHERE StyleID IN (SELECT StyleID FROM StyleMt WHERE StyleName LIKE '공장.%') GROUP BY hasBC) t");
  for (const r of factoryBC) {
    const [k, v] = (r.d || '').split('@');
    console.log(`  BarCode ${(k||'').trim()}: ${(v||'').trim()}개`);
  }
}

main().catch(e => console.error('Error:', e.message));
