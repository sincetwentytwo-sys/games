/**
 * Safe RO107 query tool for Windows PowerShell environments.
 *
 * Why this exists:
 * - Running `node -` with inline heredoc from PowerShell can mangle non-ASCII SQL.
 * - This tool reads SQL from UTF-8 text or base64 to keep Korean literals intact.
 *
 * Usage examples:
 *   node midas_query_tool.js --account m7itsit --sql "SELECT CONCAT(COUNT(*),'') as c FROM StyleMt"
 *   node midas_query_tool.js --account m7itsit --sql-file query.sql
 *   node midas_query_tool.js --account m7itsit --sql-b64 <base64-utf8-sql> --out result.json
 */
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const zlib = require('zlib');

const ACCOUNTS = {
  m7itsit: { ip: '211.253.39.67', server: 'midas11.dsds.co.kr', asp: 'm7itsit' },
  m7hvvintage: { ip: '211.251.239.87', server: 'midas06.dsds.co.kr', asp: 'm7hvvintage' },
  m7hdsalon: { ip: '211.43.12.45', server: 'midas05.dsds.co.kr', asp: 'm7hdsalon' },
  m7dmvintage: { ip: '211.43.12.45', server: 'midas05.dsds.co.kr', asp: 'm7dmvintage' },
};

class Midas7Client {
  constructor(host, port = 8201) {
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
    const parts = [Buffer.from('RO107\x00'), Buffer.alloc(6), this.clientId];
    const svcLen = Buffer.alloc(4);
    svcLen.writeUInt32LE(svc.length);
    parts.push(svcLen, Buffer.from(svc, 'ascii'));
    const methLen = Buffer.alloc(4);
    methLen.writeUInt32LE(method.length);
    parts.push(methLen, Buffer.from(method, 'ascii'));
    parts.push(params);
    const msg = Buffer.concat(parts);

    return new Promise((resolve, reject) => {
      const req = http.request({
        hostname: this.host,
        port: this.port,
        path: '/bin',
        method: 'POST',
        headers: {
          Accept: 'application/octet-stream',
          'Content-Type': 'application/binary',
          'Accept-Encoding': 'identity',
          'User-Agent': 'RemObjects SDK',
          'Cache-Control': 'no-cache',
          'Content-Length': msg.length,
        },
        timeout: 60000,
      }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          let body = Buffer.concat(chunks);
          if (!body.subarray(0, 5).equals(Buffer.from('RO107'))) {
            reject(new Error('Invalid response header'));
            return;
          }
          if (body.includes(Buffer.from('Exception'))) {
            const idx = body.indexOf(Buffer.from('Exception'));
            reject(new Error(body.subarray(idx, idx + 300).toString('ascii')));
            return;
          }
          if (body.length > 28 && body[5] === 0x01) {
            try {
              body = Buffer.concat([
                body.subarray(0, 5),
                Buffer.from([0x00]),
                body.subarray(6, 28),
                zlib.inflateSync(body.subarray(28)),
              ]);
            } catch (_) {
              // Keep original body if decompression is not applicable.
            }
          }
          resolve(body);
        });
      });
      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('timeout'));
      });
      req.write(msg);
      req.end();
    });
  }

  _getCds(resp) {
    let off = 28;
    if (off + 4 > resp.length) return Buffer.alloc(0);
    const sl = resp.readUInt32LE(off);
    off += 4 + sl;
    if (off + 4 > resp.length) return Buffer.alloc(0);
    const ml = resp.readUInt32LE(off);
    off += 4 + ml;
    return resp.subarray(off);
  }

  async setSession(server, aspGroup) {
    await this._call('SetSession', Buffer.concat([this._ws(server), this._ws(aspGroup)]));
  }

  async query(sql) {
    const parts = [this._ws('prvQuery')];
    const neg1 = Buffer.alloc(4);
    neg1.writeInt32LE(-1);
    parts.push(neg1);
    const one = Buffer.alloc(4);
    one.writeUInt32LE(1);
    parts.push(one);
    parts.push(this._ws(sql));
    parts.push(Buffer.from([1, 4, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]));
    const resp = await this._call('AS_GetRecords', Buffer.concat(parts));
    return this._parseCds(resp);
  }

  _parseCds(resp) {
    const data = this._getCds(resp);
    if (data.length < 50) return [];

    const fields = [];
    let pos = 0x28;
    const skip = new Set(['WIDTH', 'DECIMALS', 'DEFAULT_ORDER', 'CHANGE_LOG', 'SERVER_CALC', 'LCID', 'SUBTYPE', 'UNITS']);
    while (pos < Math.min(data.length, 2000)) {
      const nl = data[pos];
      if (nl >= 1 && nl <= 30 && pos + 1 + nl < data.length) {
        const nb = data.subarray(pos + 1, pos + 1 + nl);
        if ([...nb].every((b) => b > 0x20 && b < 0x7f)) {
          const n = nb.toString('ascii');
          if (!skip.has(n)) {
            fields.push(n);
            pos += 1 + nl;
            continue;
          }
        }
      }
      pos++;
    }
    if (!fields.length) return [];

    let rs = -1;
    for (let i = 0x28; i < Math.min(data.length - 4, 2000); i++) {
      if (
        data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 0 && data[i + 3] === 0
        && i + 4 < data.length && data[i + 4] > 0 && data[i + 4] < 200
      ) {
        rs = i + 4;
        break;
      }
    }
    if (rs === -1) return [];

    const rows = [];
    pos = rs;
    const nf = fields.length;
    while (pos < data.length && rows.length < 50000) {
      const fs2 = [];
      let ok = true;
      for (let f = 0; f < nf; f++) {
        if (pos >= data.length) {
          ok = false;
          break;
        }
        const fl = data[pos];
        pos += 1;
        if (fl === 0) {
          fs2.push('');
          continue;
        }
        if (pos + fl > data.length) {
          ok = false;
          break;
        }
        fs2.push(data.subarray(pos, pos + fl).toString('utf16le'));
        pos += fl;
      }
      if (!ok || fs2.length !== nf) break;
      const row = {};
      for (let i = 0; i < nf; i++) row[fields[i]] = fs2[i];
      rows.push(row);
      if (pos + 2 <= data.length && data[pos] === 0 && data[pos + 1] === 0) pos += 2;
    }
    return rows;
  }
}

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
    args[key] = val;
  }
  return args;
}

function readSql(args) {
  if (args['sql-b64']) return Buffer.from(args['sql-b64'], 'base64').toString('utf8');
  if (args['sql-file']) return fs.readFileSync(args['sql-file'], 'utf8');
  if (args.sql) return args.sql;
  return '';
}

async function main() {
  const args = parseArgs(process.argv);
  const account = args.account || 'm7itsit';
  const conf = ACCOUNTS[account];
  if (!conf) throw new Error(`Unknown account: ${account}`);

  const sql = readSql(args).trim();
  if (!sql) throw new Error('Provide one of --sql, --sql-file, --sql-b64');

  const client = new Midas7Client(conf.ip, 8201);
  await client.setSession(conf.server, conf.asp);
  const rows = await client.query(sql);

  const payload = {
    account,
    rowCount: rows.length,
    rows,
  };
  const json = JSON.stringify(payload, null, 2);
  if (args.out) {
    fs.writeFileSync(args.out, json, 'utf8');
  } else {
    process.stdout.write(json + '\n');
  }
}

main().catch((e) => {
  process.stderr.write(`ERROR: ${e.message}\n`);
  process.exit(1);
});
