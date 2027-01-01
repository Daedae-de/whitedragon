// Searches the WDSL server for the players of the open season and saves their Discord user IDs
// in Firestore, wdsl_contacts/profiles. The log of this program is public: numbers only, no names.
import { createSign } from 'node:crypto';

const SERVER = '1587920890447011902', PROJECT = 'whitedragon-clan';
const DATA = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/`;
const AGENT = 'DiscordBot (https://whitedragonclan.com, 1.0)';
const token = (process.env.DISCORD_BOT_TOKEN || '').trim().replace(/^Bot\s+/i, ''), key = (process.env.FIREBASE_KEY || '').trim();
const wait = ms => new Promise(done => setTimeout(done, ms));
const stop = text => { console.log(text); process.exit(1); };

// ---- Discord ----
async function discord(path, secret = token) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const answer = await fetch('https://discord.com/api/v10' + path, { headers: { Authorization: 'Bot ' + secret, 'User-Agent': AGENT } });
    const body = await answer.json().catch(() => ({}));
    if (answer.status !== 429) return { status: answer.status, code: body.code, body };
    await wait(Math.min(Number(body.retry_after) || 5, 20) * 1000);
  }
  return { status: 429 };
}
// The username is unique. A display name only counts when one single member has it.
async function findMember(text) {
  const typed = String(text || '').trim(), number = /(?:^|\/|@)(\d{17,20})(?:>|\/)?$/.exec(typed);
  if (number) return number[1];
  const look = typed.replace(/^@/, '').replace(/#\d{1,4}$/, '').trim(), same = value => String(value || '').toLowerCase() === look.toLowerCase();
  if (look.length < 2) return '';
  const answer = await discord(`/guilds/${SERVER}/members/search?limit=100&query=${encodeURIComponent(look)}`);
  if (answer.status !== 200) throw new Error(`Discord answers ${answer.status} (${answer.code ?? 'no code'}).`);
  const members = answer.body.filter(member => member.user && !member.user.bot), exact = members.find(member => same(member.user.username));
  if (exact) return exact.user.id;
  const shown = members.filter(member => same(member.nick) || same(member.user.global_name));
  return shown.length === 1 ? shown[0].user.id : '';
}

// ---- Firestore ----
function plain(value) {
  if ('mapValue' in value) return fields(value.mapValue.fields);
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(plain);
  if ('integerValue' in value) return Number(value.integerValue);
  if ('nullValue' in value) return null;
  return Object.values(value)[0];
}
function fields(list = {}) { return Object.fromEntries(Object.entries(list).map(([name, value]) => [name, plain(value)])); }
async function login() {
  let account;
  try { account = JSON.parse(key); } catch { stop('Firebase: FIREBASE_KEY is not complete. Paste the whole content of the key file.'); }
  if (account.project_id !== PROJECT || !account.private_key) stop('Firebase: this key belongs to another project.');
  const part = value => Buffer.from(JSON.stringify(value)).toString('base64url'), now = Math.floor(Date.now() / 1000), url = 'https://oauth2.googleapis.com/token';
  const claim = part({ alg: 'RS256', typ: 'JWT' }) + '.' + part({ iss: account.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: url, iat: now, exp: now + 600 });
  const signature = createSign('RSA-SHA256').update(claim).sign(account.private_key, 'base64url');
  const answer = await fetch(url, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: claim + '.' + signature }) });
  if (!answer.ok) stop(`Firebase: Google does not accept the key (${answer.status}).`);
  return (await answer.json()).access_token;
}
let access = '';
async function store(path, options = {}) {
  const answer = await fetch(DATA + path, { ...options, headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' } });
  if (answer.status === 404) return null;
  if (!answer.ok) throw new Error(`Firebase answers ${answer.status}.`);
  return answer.json();
}
// The same key as on the website: the member, or the name of a guest.
const personKey = player => player.memberId ? 'm:' + player.memberId : 'n:' + String(player.name || '').replace(/[[(]wd[\])]/i, '').toLowerCase().replace(/[^a-z0-9\u3131-\ud7a3]/g, '');

// ---- Run ----
// Without a token this only checks whether Discord accepts programs from here: 401 means yes.
if (!token) {
  const answer = await discord(`/guilds/${SERVER}`, 'test');
  console.log(`1. Discord: answers ${answer.status} (${answer.code ?? 'no code'}). ` + (answer.status === 401 ? 'The way is open, DISCORD_BOT_TOKEN is missing.' : 'Blocked.'));
  process.exit(0);
}
const server = await discord(`/guilds/${SERVER}`);
if (server.status === 401) stop('1. Discord: does not accept the DISCORD_BOT_TOKEN.');
if (server.status !== 200) stop(`1. Discord: answers ${server.status} (${server.code ?? 'no code'}). ` + ([10004, 50001].includes(server.code) ? 'The bot is not on the WDSL server.' : ''));
console.log('1. Discord: works.');
if (!key) { console.log('2. Firebase: FIREBASE_KEY is missing.'); process.exit(0); }
access = await login();
const seasons = ((await store('wdsl_seasons?pageSize=300'))?.documents || []).map(doc => ({ id: doc.name.split('/').pop(), ...fields(doc.fields) }));
console.log('2. Firebase: works.');
const season = seasons.filter(entry => entry.status !== 'finished').sort((a, b) => b.number - a.number)[0];
if (!season) { console.log('3. There is no open season.'); process.exit(0); }
const players = season.players || [], saved = await store('wdsl_contacts/profiles'), { ids = {}, names = {} } = saved ? fields(saved.fields) : {};
const before = { ...ids }, change = { ids: {}, names: {} }, contacts = {};
for (const player of players) {
  const person = personKey(player), contact = await store(`wdsl_contacts/${season.id}-${player.id}`);
  contacts[player.id] = contact && fields(contact.fields);
  const name = String(contact && fields(contact.fields).discord || '').trim();
  // An ID that an admin has removed is saved as an empty text. It stays removed.
  if (ids[person] === '') continue;
  // "names" holds the Discord name of the last search. A corrected name is searched again.
  const moved = names[person] !== undefined && names[person] !== name;
  if (!ids[person] || moved) {
    const number = await findMember(name);
    if (number !== (ids[person] || '')) { change.ids[person] = number || undefined; if (number) ids[person] = number; else delete ids[person]; }
    await wait(300);
  }
  if (names[person] !== name) change.names[person] = name;
}
// Only the changed entries are written, everything else in the document stays. An entry without a value is deleted.
const paths = Object.entries(change).flatMap(([part, list]) => Object.keys(list).map(person => [part, person]));
if (paths.length) {
  const mask = paths.map(([part, person]) => 'updateMask.fieldPaths=' + encodeURIComponent(part + '.`' + person.replace(/[\\`]/g, '\\$&') + '`')).join('&');
  const map = list => ({ mapValue: { fields: Object.fromEntries(Object.entries(list).filter(([, value]) => value !== undefined).map(([person, value]) => [person, { stringValue: value }])) } });
  await store('wdsl_contacts/profiles?' + mask, { method: 'PATCH', body: JSON.stringify({ fields: { ids: map(change.ids), names: map(change.names) } }) });
}
// "onServer" tells the website who still needs the note "Join the WDSL Discord". A member reads it in the own
// contact, a guest behind the own guest code. An ID that an admin has removed brings no note.
const mark = async (path, old, player) => {
  const found = ids[personKey(player)] !== undefined;
  if (old.onServer === found) return;
  await store(path + '?updateMask.fieldPaths=onServer&currentDocument.exists=true', { method: 'PATCH', body: JSON.stringify({ fields: { onServer: { booleanValue: found } } }) });
};
try {
  for (const player of players) if (contacts[player.id]) await mark(`wdsl_contacts/${season.id}-${player.id}`, contacts[player.id], player);
  for (const doc of (await store('wdsl_guests?pageSize=300'))?.documents || []) {
    const guest = fields(doc.fields), player = guest.season === season.id && players.find(entry => entry.id === guest.player);
    if (player) await mark('wdsl_guests/' + doc.name.split('/').pop(), guest, player);
  }
} catch (error) { console.log('The notes for the players were not saved. ' + error.message); }
const fresh = Object.keys(change.ids).filter(person => change.ids[person]).length, gone = Object.keys(change.ids).filter(person => before[person] && !change.ids[person]).length;
console.log(`3. New profiles: ${fresh}. Removed after a corrected name: ${gone}. Players with a link: ${players.filter(player => ids[personKey(player)]).length} of ${players.length}.`);
