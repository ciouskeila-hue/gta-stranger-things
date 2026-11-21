// Create a disposable mailbox that Tripo will accept, and persist it.
//   node mk_mail.js <outfile> [provider]
//
// mail.tm's only open domain (fldubai.com) is refused by Tripo's signup
// validator, so guerrillamail is the working default. Guerrilla Mail gives a
// session token instead of a bearer; both shapes are normalised to
// {address, token, kind} so the reader can stay generic.
const fs = require('fs');

const OUT = process.argv[2] || 'dl/mail.json';
const PROVIDER = process.argv[3] || 'guerrilla';

async function guerrilla() {
  const r = await fetch('https://api.guerrillamail.com/ajax.php?f=get_email_address&lang=en');
  const j = await r.json();
  // guerrilla's API takes the session as a query param on every call
  return {
    kind: 'guerrilla',
    address: j.email_addr,
    sid: j.sid_token,
    created: new Date().toISOString(),
  };
}

async function mailtm() {
  const doms = await (await fetch('https://api.mail.tm/domains?page=1')).json();
  const domain = (doms['hydra:member'] || [])[0].domain;
  const address = 'gta' + Math.random().toString(36).slice(2, 8) + '@' + domain;
  const password = 'Tp!' + Math.random().toString(36).slice(2, 12) + '#a';
  const acc = await fetch('https://api.mail.tm/accounts', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ address, password }),
  });
  if (!acc.ok) throw new Error('account ' + acc.status);
  const tok = await fetch('https://api.mail.tm/token', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ address, password }),
  });
  const { token } = await tok.json();
  return { kind: 'mailtm', address, password, token, created: new Date().toISOString() };
}

(async () => {
  const box = PROVIDER === 'mailtm' ? await mailtm() : await guerrilla();
  console.log(JSON.stringify(box, null, 1));
  fs.mkdirSync(require('path').dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(box, null, 1));
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });