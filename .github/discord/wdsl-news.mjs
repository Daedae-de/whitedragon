// Posts news of the White Dragon StarCraft League to Discord.
// Reads only the public league data. The webhook addresses come from two GitHub secrets
// and must never be written into a file or a log:
//   DISCORD_WDSL_WEBHOOK          registration, draws, weeks, champion
//   DISCORD_WDSL_MATCHES_WEBHOOK  match days and results (without it they go to the first one)
// The race symbols are emojis of the Discord server. Their codes are in the GitHub variable
// WDSL_RACE_EMOJIS, for example: <:terran:123> <:protoss:124> <:zerg:125> <:random:126>
// What was already posted is remembered in state.json on the branch "discord-state".
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SITE = 'https://whitedragonclan.com/';
const PAGE = SITE + '#wdsl';
const DATA = 'https://firestore.googleapis.com/v1/projects/whitedragon-clan/databases/(default)/documents/';
const COLORS = { info: 0x4b4fc4, player: 0x2c66c9, draw: 0x8a63c2, day: 0x3a8fb7, score: 0x14734d, gold: 0xd9a22b, late: 0xb3403f };
// The country names of the website with their codes, for the flags.
const COUNTRIES = JSON.parse(readFileSync(new URL('./countries.json', import.meta.url), 'utf8'));
const RACES = ['Terran', 'Protoss', 'Zerg'], RACE_COLORS = { Terran: 0x2c66c9, Protoss: 0xd9a22b, Zerg: 0x8a63c2 };

// ---- Reading ----
function plain(value) {
  if ('mapValue' in value) return fields(value.mapValue.fields);
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(plain);
  if ('integerValue' in value) return Number(value.integerValue);
  if ('nullValue' in value) return null;
  return Object.values(value)[0];
}
function fields(list = {}) { return Object.fromEntries(Object.entries(list).map(([key, value]) => [key, plain(value)])); }
async function collection(name) {
  const found = {};
  let page = '';
  do {
    const answer = await fetch(DATA + name + '?pageSize=300' + (page && '&pageToken=' + encodeURIComponent(page)));
    if (!answer.ok) throw new Error('Reading ' + name + ' failed: ' + answer.status);
    const body = await answer.json();
    for (const doc of body.documents || []) found[doc.name.split('/').pop()] = fields(doc.fields);
    page = body.nextPageToken || '';
  } while (page);
  return found;
}

// ---- Names and texts ----
// 'Canada' -> the flag as an emoji and the name.
const country = name => (/^[A-Z]{2}$/.test(COUNTRIES[name] || '') ? String.fromCodePoint(...[...COUNTRIES[name]].map(letter => letter.charCodeAt(0) + 127397)) + ' ' : '') + clean(name);
const roundName = round => round.league ? 'Qualifying week ' + round.league : { 2: 'Final', 4: 'Semifinals', 8: 'Quarterfinals', 16: 'Round of 16' }[round.size];
// The race in front of a name: the emoji of the server, or a dot in the colour of the race.
const DOTS = { Terran: '🔵', Protoss: '🟡', Zerg: '🟣', Random: '🎲' };
const EMOJIS = Object.fromEntries([...(process.env.WDSL_RACE_EMOJIS || '').matchAll(/<a?:(\w+):\d+>/g)].flatMap(([code, word]) => Object.keys(DOTS).filter(race => word.toLowerCase().includes(race.toLowerCase())).map(race => [race, code])));
const symbol = race => EMOJIS[race] || DOTS[race] || DOTS.Random;
const LEGEND = Object.keys(DOTS).some(race => !EMOJIS[race]) ? ['', Object.keys(DOTS).map(race => symbol(race) + ' ' + race).join('   ')] : [];
// Player names and maps are typed in by people: no formatting, no links, no pings.
const clean = text => String(text ?? '').replace(/[\\*_~`|>#[\]()<@:]/g, sign => '\\' + sign).slice(0, 80);
const stamp = (ms, style) => '<t:' + Math.floor(ms / 1000) + ':' + style + '>';
const day = value => new Date(value + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' });
const plural = (count, word) => count + ' ' + word + (count === 1 ? '' : 's');
// The exact moment of a date and time in Germany or on the US East coast.
export function moment(date, time, zone) {
  const place = zone === 'EST' ? 'America/New_York' : 'Europe/Berlin', wall = Date.parse(date + 'T' + time + ':00Z');
  const clock = instant => {
    const part = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: place, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(instant).map(entry => [entry.type, entry.value]));
    return Date.parse(part.year + '-' + part.month + '-' + part.day + 'T' + part.hour + ':' + part.minute + ':00Z');
  };
  return [wall - 864e5, wall + 864e5].map(near => wall - (clock(near) - near)).find(instant => clock(instant) === wall) ?? wall - 36e5;
}

// ---- What is new? ----
// The state only holds what is needed to notice a change.
export function snapshot(seasons, dates, before = {}, now = Date.now()) {
  const state = { seasons: {}, dates: {} };
  for (const [id, season] of Object.entries(seasons)) {
    state.seasons[id] = {
      status: season.status, closesAt: season.closesAt || 0, players: (season.players || []).map(player => player.id),
      // A reminder is sent once, and again only when the deadline has moved.
      reminded: before.seasons?.[id]?.closesAt === (season.closesAt || 0) && before.seasons[id].reminded || Boolean(season.closesAt && season.closesAt - now < 864e5),
      closed: Boolean(season.closesAt && season.closesAt <= now),
      rounds: (season.rounds || []).map(round => ({
        pairs: round.matches.map(match => match.a + ' ' + match.b).join(), week: [round.from || '', round.until || '', ...(round.maps || [])].join('|'),
        scores: round.matches.map(match => match.w ? [match.w, match.sa, match.sb, match.noShow ? 1 : 0].join() : '')
      }))
    };
  }
  for (const [key, plan] of Object.entries(dates)) state.dates[key] = [plan.date, plan.time, plan.tz].join(' ');
  return state;
}
export function news(old, state, seasons, dates, now = Date.now()) {
  const posts = [];
  const add = (title, lines, color, extra) => posts.push({ title, url: PAGE, color, description: [].concat(lines).join('\n'), ...extra });
  const newest = Object.entries(seasons).sort((a, b) => b[1].number - a[1].number).slice(0, 1);
  for (const [id, season] of newest) {
    const was = old.seasons[id], is = state.seasons[id], head = 'WDSL season ' + season.number, players = season.players || [], rounds = season.rounds || [];
    const player = key => players.find(entry => entry.id === key) || { name: '?' }, shown = key => symbol(player(key).race) + ' ' + clean(player(key).name), name = key => symbol(player(key).race) + ' **' + clean(player(key).name) + '**';
    const until = season.closesAt ? 'Register until ' + stamp(season.closesAt - 60000, 'F') + ' (' + stamp(season.closesAt, 'R') + ').' : '';
    const open = season.status === 'signup' && !is.closed;
    if (!was) add(head + ': registration is open!', ['Our own 1v1 tournament for all levels. Members and guests can play, guests need no account.', until, '[Register now](' + PAGE + ')'].filter(Boolean), COLORS.gold);
    else if (season.status === 'signup') {
      if (is.closed && !was.closed) add('Registration is closed', plural(players.length, 'player') + ' will play in season ' + season.number + '. The draw follows soon.', COLORS.late);
      else if (open && is.closesAt !== was.closesAt) add(is.closesAt ? 'Registration deadline' : 'No registration deadline any more', until || 'You can still register.', COLORS.info);
      else if (open && is.reminded && !was.reminded) add('Last chance to register!', [until, '[Register now](' + PAGE + ')'], COLORS.late);
    }
    const fresh = players.filter(entry => !(was?.players || []).includes(entry.id));
    if (fresh.length && (was || season.status === 'signup')) {
      const total = plural(players.length, 'player') + ' in season ' + season.number;
      if (fresh.length > 1) add(fresh.length + ' new players', total + '.' + (fresh.length > 9 ? '\n\n' + fresh.map(entry => symbol(entry.race) + ' **' + clean(entry.name) + '** – ' + country(entry.country)).join('\n') + LEGEND.map(line => '\n' + line).join('') : ''), COLORS.player);
      // A card for each player: the race symbol, the ID, race and country.
      if (fresh.length < 10) fresh.forEach(entry => posts.push({
        author: { name: String(entry.name).slice(0, 80), url: PAGE, ...(RACES.includes(entry.race) ? { icon_url: SITE + 'images/race-' + entry.race.toLowerCase() + '.webp' } : {}) },
        description: (RACES.includes(entry.race) ? '' : '🎲 ') + '**' + entry.race + '**\n' + country(entry.country), color: RACE_COLORS[entry.race] || COLORS.score,
        ...(fresh.length === 1 ? { footer: { text: 'New player, ' + total } } : {})
      }));
    }

    rounds.forEach((round, index) => {
      const before = was?.rounds[index], after = is.rounds[index], drawn = !before || before.pairs !== after.pairs;
      if (drawn) {
        const lines = [];
        if (round.league) {
          for (let game = 1; game <= Math.max(...round.matches.map(match => match.game)); game++) {
            const free = (round.free || [])[game - 1];
            lines.push((lines.length ? '\n' : '') + '**Game ' + game + '**' + ((round.maps || [])[game - 1] ? ' on ' + clean(round.maps[game - 1]) : ''), ...round.matches.filter(match => match.game === game).map(match => shown(match.a) + ' vs ' + shown(match.b)), ...(free ? ['Free game: ' + shown(free)] : []));
          }
        } else round.matches.forEach(match => lines.push((match.third ? 'Third place: ' : '') + name(match.a) + ' vs ' + name(match.b) + (round.size > 4 || match.third ? ' (best of 3)' : ' (best of 5)')));
        lines.push('', 'Contact your opponent, agree on a day and enter it on the [website](' + PAGE + ').', ...LEGEND);
        add('Draw: ' + roundName(round), lines, COLORS.draw);
      }
      if (round.until && (drawn || before.week !== after.week)) add(roundName(round) + (round.league ? ': week and maps' : ': deadline'), [round.from ? day(round.from) + ' to **' + day(round.until) + '**' : 'Play until **' + day(round.until) + '**', ...(round.maps || []).map((map, game) => map && 'Game ' + (game + 1) + ': ' + clean(map)).filter(Boolean)], COLORS.info);

      const results = round.matches.filter((match, number) => match.w && (drawn || before.scores[number] !== after.scores[number]));
      if (results.length) add((results.length === 1 ? 'Result: ' : 'Results: ') + roundName(round), results.map(match => {
        const lost = match.w === match.a ? match.b : match.a, high = Math.max(match.sa, match.sb), low = Math.min(match.sa, match.sb);
        const place = match.third ? 'Third place: ' : '';
        return place + (match.noShow ? name(match.w) + ' wins, ' + shown(lost) + ' did not show up' : round.league ? name(match.w) + ' beat ' + shown(lost) : name(match.w) + ' ' + high + ' – ' + low + ' ' + shown(lost));
      }), COLORS.score, { channel: 'matches' });
    });

    // Match days that are new or have moved, only for open matches of the round that is played now.
    const days = Object.keys(dates).filter(key => key.startsWith(id + '-') && old.dates[key] !== state.dates[key]).map(key => {
      const [, round, number] = key.split('-').map(Number), match = rounds[round]?.matches[number];
      return match && !match.w && round === rounds.length - 1 ? { match, moved: Boolean(old.dates[key]), at: moment(dates[key].date, dates[key].time, dates[key].tz) } : null;
    }).filter(entry => entry && entry.at > now).sort((a, b) => a.at - b.at);
    if (days.length) add(days.length === 1 ? 'Match day' : 'Match days', days.map(entry => name(entry.match.a) + ' vs ' + name(entry.match.b) + '\n' + stamp(entry.at, 'F') + (entry.moved ? ' (moved)' : '')), COLORS.day, { channel: 'matches' });

    if (season.status === 'finished' && was && was.status !== 'finished') {
      const [final, third] = rounds[rounds.length - 1].matches;
      add('🏆 ' + clean(player(season.champion).name) + ' wins ' + head + '!', ['🥇 ' + name(final.w), '🥈 ' + name(final.w === final.a ? final.b : final.a), third?.w && '🥉 ' + name(third.w), '', 'Congratulations, and thank you all for playing!'].filter(line => line !== undefined && line !== false), COLORS.gold, { thumbnail: { url: SITE + 'images/crest.png' } });
    }
  }
  return posts;
}

// ---- Sending ----
// Discord allows 10 cards and 6000 characters in one message, 4096 in one card.
export function messages(posts) {
  return ['news', 'matches'].flatMap(channel => pack(posts.filter(post => (post.channel || 'news') === channel).map(({ channel: unused, ...post }) => post)).map(message => ({ channel, message })));
}
function pack(posts) {
  const parts = posts.flatMap(post => {
    const chunks = [''];
    for (const line of post.description.split('\n')) {
      if ((chunks.at(-1) + '\n' + line).length > 3800) chunks.push('');
      chunks[chunks.length - 1] += (chunks.at(-1) ? '\n' : '') + line;
    }
    return chunks.map((description, index) => ({ ...post, ...(post.title ? { title: post.title.slice(0, 230) + (index ? ' (' + (index + 1) + ')' : '') } : {}), description }));
  });
  const list = [];
  let size = Infinity;
  for (const part of parts) {
    const length = (part.title || '').length + part.description.length + (part.author?.name || '').length + (part.footer?.text || '').length;
    if (size + length > 5500 || list.at(-1).embeds.length === 10) { list.push({ username: 'White Dragon StarCraft League', avatar_url: SITE + 'images/crest.png', allowed_mentions: { parse: [] }, embeds: [] }); size = 0; }
    list.at(-1).embeds.push(part); size += length;
  }
  return list;
}
async function send(hook, message) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const answer = await fetch(hook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(message) }).catch(() => null);
    if (answer?.ok) return;
    if (answer && answer.status !== 429 && answer.status < 500) throw new Error('Discord refused the message: ' + answer.status);
    const wait = answer?.status === 429 ? Number((await answer.json().catch(() => ({}))).retry_after) || 5 : 5;
    await new Promise(done => setTimeout(done, Math.min(wait, 60) * 1000));
  }
  throw new Error('Discord did not answer.');
}

// ---- Memory: state.json on its own branch, so that the website is not rebuilt ----
const BRANCH = 'discord-state';
async function github(path, options = {}) {
  return fetch('https://api.github.com/repos/' + process.env.GITHUB_REPOSITORY + path, { ...options, headers: { Authorization: 'Bearer ' + process.env.GITHUB_TOKEN, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' } });
}
async function load() {
  const answer = await github('/contents/state.json?ref=' + BRANCH);
  if (answer.status === 404) return { sha: null, state: null };
  if (!answer.ok) throw new Error('Reading the state failed: ' + answer.status);
  const file = await answer.json();
  return { sha: file.sha, state: JSON.parse(Buffer.from(file.content, 'base64').toString('utf8')) };
}
async function save(state, sha) {
  if (!sha && (await github('/git/ref/heads/' + BRANCH)).status === 404) {
    const made = await github('/git/refs', { method: 'POST', body: JSON.stringify({ ref: 'refs/heads/' + BRANCH, sha: process.env.GITHUB_SHA }) });
    if (!made.ok) throw new Error('Creating the state branch failed: ' + made.status);
  }
  const answer = await github('/contents/state.json', { method: 'PUT', body: JSON.stringify({ message: 'WDSL news state', branch: BRANCH, content: Buffer.from(JSON.stringify(state)).toString('base64'), ...(sha ? { sha } : {}) }) });
  if (!answer.ok) throw new Error('Saving the state failed: ' + answer.status);
}

function hooks() {
  const read = name => {
    const hook = (process.env[name] || '').trim();
    if (hook && !/^https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(hook)) throw new Error(name + ' is not a Discord webhook address.');
    return hook;
  };
  const news = read('DISCORD_WDSL_WEBHOOK');
  return { news, matches: read('DISCORD_WDSL_MATCHES_WEBHOOK') || news };
}
async function run() {
  const hook = hooks();
  if (!hook.news) { console.log('The secret DISCORD_WDSL_WEBHOOK is not set yet. Nothing to do.'); return; }
  const [seasons, dates, memory] = await Promise.all([collection('wdsl_seasons'), collection('wdsl_dates'), load()]);
  const state = snapshot(seasons, dates, memory.state || {}), first = !memory.state;
  // The first run introduces the season and does not repeat old results.
  const known = first ? { seasons: Object.fromEntries(Object.entries(state.seasons).filter(([, season]) => season.status !== 'signup')), dates: state.dates } : memory.state;
  const list = [...(memory.state?.pending || []), ...messages(news(known, state, seasons, dates))];
  // What cannot be posted now waits for the next run. The other channel goes on.
  const waiting = [], failed = {};
  for (const entry of list) {
    if (failed[entry.channel]) { waiting.push(entry); continue; }
    try { await send(hook[entry.channel], entry.message); } catch (error) { failed[entry.channel] = error.message; waiting.push(entry); }
  }
  if (waiting.length) state.pending = waiting.slice(-20);
  if (JSON.stringify(state) !== JSON.stringify(memory.state)) await save(state, memory.sha);
  console.log('Messages sent: ' + (list.length - waiting.length) + ', waiting: ' + waiting.length);
  if (waiting.length) throw new Error(Object.entries(failed).map(entry => entry.join(': ')).join(' / '));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run().catch(error => { console.error(error.message); process.exitCode = 1; });
