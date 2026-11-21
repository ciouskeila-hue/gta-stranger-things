// Poll a disposable inbox for the newest message and print its text + code.
//   node mail_tail.js <mailjson> [waitSeconds]
// Handles both mailbox shapes written by mk_mail.js (guerrilla / mail.tm).
const fs = require('fs');
const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const WAIT = +(process.argv[3] || 90);
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function guerrillaLatest() {
  const u = 'https://api.guerrillamail.com/ajax.php?f=check_email&seq=0&sid_token=' + cfg.sid;
  const j = await (await fetch(u)).json();
  const list = j.list || [];
  if (!list.length) return null;
  const id = list[0].mail_id;
  const r = await fetch(`https://api.guerrillamail.com/ajax.php?f=fetch_email&email_id=${id}&sid_token=${cfg.sid}`);
  const m = await r.json();
  return { subject: m.mail_subject, from: m.mail_from, body: (m.mail_body || '') };
}

async function mailtmLatest() {
  const H = { authorization: 'Bearer ' + cfg.token };
  const list = await (await fetch('https://api.mail.tm/messages?page=1', { headers: H })).json();
  const msgs = list['hydra:member'] || [];
  if (!msgs.length) return null;
  const m = await (await fetch('https://api.mail.tm/messages/' + msgs[0].id, { headers: H })).json();
  return { subject: m.subject, from: m.from?.address, body: (m.text || '') + (m.html || []).join(' ') };
}

(async () => {
  const deadline = Date.now() + WAIT * 1000;
  let seen = null;
  while (Date.now() < deadline) {
    const m = cfg.kind === 'mailtm' ? await mailtmLatest() : await guerrillaLatest();
    if (m && m.subject !== seen) {
      seen = m.subject;
      console.log('SUBJECT:', m.subject);
      console.log('FROM:', m.from);
      const clean = m.body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      console.log('TEXT:', clean.slice(0, 800));
      const codes = clean.match(/\b(\d{4,6})\b/g);
      console.log('CODES:', codes ? [...new Set(codes)].join(',') : 'none');
      if (codes) return;
    }
    await sleep(4000);
  }
  console.log('no mail within', WAIT, 's');
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });