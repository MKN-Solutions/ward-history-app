// A stand-in for a ward's Apps Script web app, for local development only. Same actions and answers as
// backend/src/main.ts, kept in memory; uploaded photos are written to .fake-ward/ for a look.
//   node tools/fake-ward.mjs            then   npm run dev:fake
//   http://localhost:8787/admin         lists devices, with Approve / Block links
// Any deployment ID works: open http://localhost:5173/?w=FakeWardDeployment01
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';

const PORT = 8787;
const OUT = new URL('../.fake-ward/', import.meta.url);
mkdirSync(OUT, { recursive: true });

const settings = {
  wardName: 'Mesa 5th Ward',
  stakeName: 'Mesa Arizona Stake',
  unitNumber: '',
  color: '#1f5f8b',
  activityTypes: ['Sacrament Meeting', 'Ward Activity', 'Baptism', 'Youth Activity', 'Service Project', 'Other'],
  logo: '',
  // FAKE_APPROVE=no: new phones wait for /admin, like a ward with approveNewPhones = no
  approveNewPhones: process.env.FAKE_APPROVE !== 'no',
  version: '1/fake',
};
const users = new Map(); // token -> { name, device, status, uploads }
const log = new Set(); // item IDs
const videos = new Map(); // item ID -> { name, size, parts: Buffer[], received }
const CHUNK = 4 * 1024 * 1024;
const UUID = /^[0-9a-f-]{36}$/i;
// Set FAKE_FAIL=0.3 to make 30% of uploads time out after saving (tests the duplicate path).
const FAIL = Number(process.env.FAKE_FAIL || 0);

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function handle(d) {
  const user = users.get(d.token);
  switch (d.action) {
    case 'register': {
      if (!UUID.test(d.token || '') || !String(d.name || '').trim()) return { ok: false, err: 'invalid' };
      if (user) {
        user.name = d.name;
        return { ok: true, status: user.status };
      }
      const status = settings.approveNewPhones ? 'approved' : 'pending';
      users.set(d.token, { name: String(d.name).slice(0, 60), device: String(d.device || ''), status, uploads: 0 });
      console.log(`register: ${d.name} (${d.device}) is ${status}: change it at http://localhost:${PORT}/admin`);
      return { ok: true, status };
    }
    case 'status':
      return user ? { ok: true, status: user.status } : { ok: false, err: 'auth' };
    case 'upload': {
      if (!user) return { ok: false, err: 'auth' };
      if (user.status !== 'approved') return { ok: false, err: user.status };
      if (!UUID.test(d.id || '') || !settings.activityTypes.includes(d.activity)) return { ok: false, err: 'invalid' };
      if (log.has(d.id)) return { ok: false, err: 'duplicate' };
      const bytes = Buffer.from(String(d.photo || ''), 'base64');
      if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return { ok: false, err: 'invalid' };
      const name = `${d.date}_${d.activity.replace(/[^A-Za-z0-9]+/g, '')}_${String(log.size + 1).padStart(3, '0')}.jpg`;
      writeFileSync(new URL(name, OUT), bytes);
      log.add(d.id);
      user.uploads++;
      console.log(`upload: ${name} (${Math.round(bytes.length / 1024)} KB) from ${user.name}, ${d.consent}, notes: ${d.notes || '-'}`);
      return { ok: true };
    }
    case 'videoStart': {
      if (!user) return { ok: false, err: 'auth' };
      if (user.status !== 'approved') return { ok: false, err: user.status };
      if (!UUID.test(d.id || '') || !settings.activityTypes.includes(d.activity)) return { ok: false, err: 'invalid' };
      if (log.has(d.id)) return { ok: false, err: 'duplicate' };
      if (!/^video\/(mp4|quicktime|webm)/.test(String(d.mime || '')) || !(d.size > 0)) return { ok: false, err: 'invalid' };
      if (d.size > 100 * 1024 * 1024 || Number(d.seconds || 0) > 125) return { ok: false, err: 'too_large' };
      const v = videos.get(d.id);
      if (v) return { ok: true, next: v.received };
      const ext = String(d.mime).includes('quicktime') ? 'mov' : String(d.mime).includes('webm') ? 'webm' : 'mp4';
      const name = `${d.date}_${d.activity.replace(/[^A-Za-z0-9]+/g, '')}_${String(log.size + videos.size + 1).padStart(3, '0')}.${ext}`;
      videos.set(d.id, { name, size: d.size, parts: [], received: 0, user, consent: d.consent, notes: d.notes });
      console.log(`videoStart: ${name}, ${(d.size / 1048576).toFixed(1)} MB, ${d.seconds || '?'} s`);
      return { ok: true, next: 0 };
    }
    case 'videoChunk': {
      if (!user) return { ok: false, err: 'auth' };
      const v = videos.get(d.id);
      if (!v) return log.has(d.id) ? { ok: false, err: 'duplicate' } : { ok: false, err: 'server' };
      const bytes = Buffer.from(String(d.data || ''), 'base64');
      if (Number(d.offset) !== v.received) return { ok: true, next: v.received }; // as Drive: carry on from here
      if (v.received + bytes.length !== v.size && bytes.length !== CHUNK) return { ok: false, err: 'invalid' };
      v.parts.push(bytes);
      v.received += bytes.length;
      if (v.received < v.size) return { ok: true, next: v.received };
      writeFileSync(new URL(v.name, OUT), Buffer.concat(v.parts));
      videos.delete(d.id);
      log.add(d.id);
      user.uploads++;
      console.log(`video: ${v.name} (${(v.size / 1048576).toFixed(1)} MB) from ${user.name}, ${v.consent}, notes: ${v.notes || '-'}`);
      return { ok: true, done: true };
    }
    default:
      return { ok: false, err: 'invalid' };
  }
}

function admin(url) {
  const t = url.searchParams.get('token');
  const s = url.searchParams.get('set');
  if (t && users.has(t) && ['approved', 'blocked', 'pending'].includes(s)) users.get(t).status = s;
  const rows = [...users.entries()]
    .map(([tok, u]) => `<tr><td>${u.name}</td><td>${u.device}</td><td>${u.status}</td><td>${u.uploads}</td>
      <td><a href="?token=${tok}&set=approved">Approve</a> <a href="?token=${tok}&set=blocked">Block</a></td></tr>`)
    .join('');
  return `<!doctype html><meta name=viewport content="width=device-width"><h3>Fake ward: Users</h3>
    <table border=1 cellpadding=6><tr><th>Name<th>Device<th>Status<th>Uploads<th></tr>${rows}</table>
    <p>${log.size} photo(s) in the Log.</p>`;
}

createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === '/admin') return send(res, 200, admin(url), 'text/html');
  if (!/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname)) return send(res, 404, 'not found', 'text/plain');
  if (req.method === 'GET') {
    return send(res, 200, url.searchParams.get('action') === 'info' ? { ok: true, ...settings } : { ok: false, err: 'invalid' });
  }
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    let d;
    try {
      d = JSON.parse(body);
    } catch {
      return send(res, 200, { ok: false, err: 'invalid' });
    }
    const answer = handle(d);
    if (FAIL && (d.action === 'upload' || d.action === 'videoChunk') && Math.random() < FAIL) {
      console.log('upload: answer dropped on purpose (FAKE_FAIL)');
      return req.socket.destroy();
    }
    setTimeout(() => send(res, 200, answer), 400); // Apps Script is never instant
  });
}).listen(PORT, () => console.log(`fake ward on http://localhost:${PORT} (admin: /admin)`));
