// White Dragon StarCraft League: registration, tiers by MMR, random draw, scores.
// Firestore: wdsl_seasons (public, written by admins), wdsl_signups and
// wdsl_reports (anyone can send one, only admins can read them).
// Five tiers, strongest first.
// key (saved in Firestore), lowest rating on Battle.net and on ShieldBattery, name, picture.
// The two ladders use different scales.
var WDSL_TIERS = [
  ['S', 2100, 1700, 'Master', 'images/tier-master.webp'],
  ['A', 1900, 1500, 'Diamond', 'images/tier-diamond.webp'],
  ['B', 1700, 1300, 'Gold', 'images/tier-gold.webp'],
  ['C', 1500, 1100, 'Silver', 'images/tier-silver.webp'],
  ['D', 0, 0, 'Bronze', 'images/tier-bronze.webp']
];
var WDSL_SOURCES = { bnet: 'Battle.net', sb: 'ShieldBattery', unknown: 'not sure' };
var WDSL_MIN = 4, WDSL_MAX = 64;
var wdsl = { seasons: [], signups: [], reports: [], dates: {}, contacts: {}, shown: '', failed: false, ready: false, stop: null };

function wdslAutoTier(mmr, source) { var column = source === 'sb' ? 2 : 1; return WDSL_TIERS.find(function(tier) { return mmr >= tier[column]; })[0]; }
function wdslTierRange(index, column) {
  return index === 0 ? WDSL_TIERS[0][column] + ' and more' : index === WDSL_TIERS.length - 1 ? 'below ' + WDSL_TIERS[index - 1][column] : WDSL_TIERS[index][column] + ' to ' + (WDSL_TIERS[index - 1][column] - 1);
}
function wdslTierName(key) { return WDSL_TIERS.find(function(tier) { return tier[0] === key; })[3]; }
function wdslTier(player) { return WDSL_TIERS.some(function(tier) { return tier[0] === player.tier; }) ? player.tier : wdslAutoTier(player.mmr, player.source); }
function wdslTierIndex(player) { return 'SABCDEF'.indexOf(wdslTier(player)); }
function wdslPlain(text) { return String(text || '').replace(/[\[(]wd[\])]/i, '').toLowerCase().replace(/[^a-z0-9\u3131-\ud7a3]/g, ''); }
function wdslStaff() { return wdIsStaffNow(); }
function wdslRandom() { var box = new Uint32Array(1); crypto.getRandomValues(box); return box[0]; }

// ---- The draw ----
// First the qualifying round: 3 weeks, every week 5 games (best of 1) for everybody.
// With fewer than 9 players there are fewer games, so that nobody meets the same
// opponent all the time. Week 1: opponents of the same tier first, then the next
// tiers. Week 2 and 3: opponents with similar points; with the same points, the same tier first.
// With an odd number one player has a free game each time.
// Then the best 16 (8 with fewer than 24 players, 4 with fewer than 12) play the
// knockout rounds. The upper half of the table is drawn against the lower half.
var WDSL_WEEKS = 3;
function wdslGames(count) { return Math.min(5, Math.floor(2 * (count - 1) / WDSL_WEEKS)); }
function wdslGoOn(count) { return count < 12 ? 4 : count < 24 ? 8 : 16; }
// Neighbours in the list play each other. "met" counts their earlier games: as few as possible.
function wdslPairs(order, met) {
  for (var limit = 0; ; limit++) {
    var tries = 0, pairs = (function solve(rest) {
      if (!rest.length) return [];
      for (var i = 1; i < rest.length; i++) {
        if (met(rest[0], rest[i]) > limit || ++tries > 20000) continue;
        var more = solve(rest.slice(1, i).concat(rest.slice(i + 1)));
        if (more) return [{ a: rest[0], b: rest[i] }].concat(more);
      }
      return null;
    })(order);
    if (pairs) return pairs;
  }
}
function wdslSorted(ids, value) {
  return ids.map(function(id) { return { id: id, value: value(id), dice: wdslRandom() }; }).sort(function(a, b) { return a.value - b.value || a.dice - b.dice; }).map(function(entry) { return entry.id; });
}
function wdslDrawRound(season) {
  var ids = season.players.map(function(player) { return player.id; }), done = season.rounds.length, last = season.rounds[done - 1];
  if (done < WDSL_WEEKS) {
    var points = {}, met = {}, frees = {}, matches = [], free = [], pair = function(a, b) { return a < b ? a + ' ' + b : b + ' ' + a; };
    wdslSeasonPoints(season).forEach(function(row) { points[row.player.id] = row.points; });
    season.rounds.forEach(function(round) {
      round.matches.forEach(function(match) { met[pair(match.a, match.b)] = (met[pair(match.a, match.b)] || 0) + 1; });
      (round.free || []).forEach(function(id) { frees[id] = (frees[id] || 0) + 1; });
    });
    var order = wdslSorted(ids, function(id) { return (done ? -points[id] * 10 : 0) + wdslTierIndex(wdslPlayer(season, id)); });
    for (var game = 1; game <= wdslGames(ids.length); game++) {
      var out = ids.length % 2 ? wdslSorted(ids, function(id) { return frees[id] || 0; })[0] : '';
      if (out) { free.push(out); frees[out] = (frees[out] || 0) + 1; }
      wdslPairs(order.filter(function(id) { return id !== out; }), function(a, b) { return met[pair(a, b)] || 0; }).forEach(function(match) {
        met[pair(match.a, match.b)] = (met[pair(match.a, match.b)] || 0) + 1;
        matches.push({ a: match.a, b: match.b, game: game });
      });
    }
    return { size: ids.length, league: done + 1, free: free, matches: matches };
  }
  var none = function() { return 0; }, best, half;
  if (last.league) {
    best = wdslSeasonPoints(season).slice(0, wdslGoOn(ids.length)).map(function(row) { return row.player.id; }); half = best.length / 2;
    var lower = wdslSorted(best.slice(half), none);
    return { size: best.length, matches: best.slice(0, half).map(function(id, index) { return { a: id, b: lower[index] }; }) };
  }
  best = wdslSorted(last.matches.map(function(match) { return match.w; }), none);
  matches = [];
  for (var i = 0; i < best.length; i += 2) matches.push({ a: best[i], b: best[i + 1] });
  // Next to the final, the losers of the semifinals play for third place.
  if (best.length === 2) matches.push({ a: wdslLoser(last.matches[0]), b: wdslLoser(last.matches[1]), third: true });
  return { size: best.length, matches: matches };
}
function wdslRoundName(round) {
  return round.league ? 'Qualifying week ' + round.league : { 2: 'Final', 4: 'Semifinals', 8: 'Quarterfinals', 16: 'Round of 16' }[round.size];
}
// Qualifying round: best of 1. Semifinals and final: best of 5. The rest, also the match for third place: best of 3.
function wdslBestOf(round, match) { return round.league ? 1 : round.size <= 4 && !(match && match.third) ? 5 : 3; }
function wdslLoser(match) { return match.w === match.a ? match.b : match.a; }
// All rounds for a number of players: 12 -> Qualifying week 1, 2, 3, Quarterfinals, Semifinals, Final
function wdslPlan(count) {
  var plan = [];
  for (var week = 1; week <= WDSL_WEEKS; week++) plan.push({ size: count, league: week });
  for (var size = wdslGoOn(count); size > 1; size /= 2) plan.push({ size: size });
  return plan;
}
function wdslDone(round) { return round.matches.every(function(match) { return match.w; }); }
function wdslPlayer(season, id) { return season.players.find(function(player) { return player.id === id; }) || { id: id, name: '?', race: 'Random', mmr: 0, country: '' }; }

// ---- Saving ----
function wdslDb(name) { return firebase.firestore().collection(name); }
function wdslError(error) {
  alert(error && error.code === 'permission-denied' ? 'Not saved. The new Firestore rules for the White Dragon StarCraft League are missing. Please tell the webmaster.' : 'Save failed: ' + (error && error.message || error));
}
function wdslSave(season, change) { return wdslDb('wdsl_seasons').doc(season.id).set(change, { merge: true }).catch(wdslError); }
function wdslCopy(value) { return JSON.parse(JSON.stringify(value)); }

function wdslStartSeason(closing) {
  var number = wdsl.seasons.reduce(function(top, season) { return Math.max(top, season.number); }, 0) + 1;
  wdsl.shown = 's' + number;
  // The Discord names of the last season are not needed any more.
  Object.keys(wdsl.contacts).forEach(wdslDropContact);
  ['books', 'names'].forEach(function(name) { (wdsl[name] || []).forEach(function(entry) { wdslDb('wdsl_' + name).doc(entry.id).delete().catch(function() {}); }); });
  wdslDb('wdsl_seasons').doc('s' + number).set(Object.assign({ number: number, status: 'signup', players: [], rounds: [], createdAt: Date.now() }, closing)).catch(wdslError);
}
function wdslAddPlayer(season, data) {
  if (season.players.some(function(player) { return wdslPlain(player.name) === wdslPlain(data.name); })) { alert('This player is already registered.'); return null; }
  if (season.players.length >= WDSL_MAX) { alert('The season is full.'); return null; }
  var member = getFullClanMembersList().find(function(entry) { return wdslPlain(entry.name) === wdslPlain(data.name) || wdslPlain(entry.id) === wdslPlain(data.name); });
  var player = { id: 'p' + Date.now().toString(36) + (wdslRandom() % 1296).toString(36), name: member ? wdCardName(member) : data.name, race: data.race, mmr: data.mmr, source: data.source, country: data.country };
  if (member) player.memberId = member.id;
  wdslDb('wdsl_contacts').doc(season.id + '-' + player.id).set({ season: season.id, player: player.id, discord: data.discord, gameId: data.gameId || '', handle: member ? memberHandle(member) : '' }).catch(wdslError);
  return season.players.concat(player);
}
function wdslDraw(season) {
  var rounds = wdslCopy(season.rounds).concat(wdslDrawRound(season));
  return wdslSave(season, { status: 'running', rounds: rounds });
}
function wdslApply(rounds, roundIndex, matchIndex, result, files) {
  var old = rounds[roundIndex].matches[matchIndex], match = { a: old.a, b: old.b };
  ['third', 'game'].forEach(function(name) { if (old[name]) match[name] = old[name]; });
  if (old.replays || files) match.replays = (old.replays || 0) + (files || 0);
  if (result) {
    match.sa = result[0]; match.sb = result[1]; match.w = result[2] === 'b' || result[1] > result[0] ? old.b : old.a; match.date = calendarDateKey(new Date());
    if (result[2]) match.noShow = true;
  }
  rounds[roundIndex].matches[matchIndex] = match;
}
function wdslSaveRounds(season, rounds) {
  var last = rounds[rounds.length - 1], over = !last.league && last.size === 2 && wdslDone(last);
  return wdslSave(season, { rounds: rounds, status: over ? 'finished' : 'running', champion: over ? last.matches[0].w : '' });
}
function wdslSetResult(season, roundIndex, matchIndex, result, files) {
  var rounds = wdslCopy(season.rounds);
  wdslApply(rounds, roundIndex, matchIndex, result, files);
  return wdslSaveRounds(season, rounds);
}

// ---- Cards ----
function wdslTierMark(player) {
  return wdslTierSign(wdslTier(player));
}
function wdslTierSign(key) {
  var tier = WDSL_TIERS.find(function(entry) { return entry[0] === key; }), mark = wdNode('b', 'tier-mark tier-' + key.toLowerCase());
  var picture = document.createElement('img'); picture.src = tier[4]; picture.alt = ''; mark.appendChild(picture);
  mark.title = tier[3]; mark.setAttribute('role', 'img'); mark.setAttribute('aria-label', tier[3]);
  return mark;
}
// Race and flag, for every place where a player stands without a card.
function wdslRaceMark(player) {
  var race = wdCardRace(player.race), mark = wdNode('b', 'rank-race race-' + race[0]);
  mark.title = race[1]; mark.setAttribute('role', 'img'); mark.setAttribute('aria-label', race[1]);
  return mark;
}
function wdslFlag(player) {
  var member = wdslMember(player), flag = wdNode('span', 'who-flag');
  flag.innerHTML = getMemberFlag(player.country || !member ? { country: player.country || '' } : member) || '';
  return flag;
}
// With "open" the name is a button.
function wdslWho(player, open) {
  var who = wdNode('span', 'who'), marks = wdNode('span', 'who-marks'), name = wdNode('strong', 'live-name', player.name);
  if (open) { var button = wdslButton('', 'who-name', open); button.appendChild(name); name = button; }
  marks.append(wdslRaceMark(player), wdslFlag(player));
  who.append(name, marks);
  return who;
}
function wdslMember(player) { return player.memberId ? getFullClanMembersList().find(function(member) { return member.id === player.memberId; }) : null; }
// The tier says it all. Only admins see the number, while they check the tiers.
function wdslRating(player) { return player.mmr + ' MMR' + (player.source === 'sb' ? ' (SB)' : player.source === 'unknown' ? ' (?)' : ''); }
function wdslPlayerCard(player, options) {
  var member = wdslMember(player), data = Object.assign({ id: '', rank: 'Privates', avatar: '' }, member || {}, { name: player.name, race: player.race, country: player.country || member && member.country || '' });
  if (member && !player.country) data.flagKey = member.flagKey; else delete data.flagKey;
  var card = wdCard(data, Object.assign({ line: wdslTierName(wdslTier(player)), still: !member }, options || {}));
  card.querySelectorAll('.pcard-zoom').forEach(function(node) { node.remove(); });
  card.querySelector('.pcard-rank').replaceWith(wdslTierMark(player));
  return card;
}
function wdslSide(season, match, key, seeds, points) {
  var player = wdslPlayer(season, match[key]), member = wdslMember(player), side = wdNode('div', 'duel-side race-' + wdCardRace(player.race)[0]);
  if (match.w) side.classList.add(match.w === player.id ? 'is-winner' : 'is-out');
  var art = wdNode('span', 'pcard-art'), avatar = member && wdSafeImageUrl(member.avatar);
  if (avatar) { var photo = document.createElement('img'); photo.className = 'pcard-photo'; photo.src = avatar; photo.alt = ''; art.classList.add('has-photo'); art.appendChild(photo); }
  else art.appendChild(wdNode('span', 'pcard-race'));
  var line = wdNode('span', 'duel-line');
  line.append(wdslTierMark(player), wdNode('span', '', wdslTierName(wdslTier(player))));
  var origin = wdNode('span', 'duel-line');
  origin.append(wdslRaceMark(player), wdNode('span', '', wdCardRace(player.race)[1]), wdslFlag(player));
  var name = wdslButton('', 'who-name duel-name', function() { wdslPlayerWindow(season, player.id); });
  name.appendChild(wdNode('strong', 'live-name', player.name));
  side.append(art, name, origin, line);
  // The first knockout round shows how the player got there.
  if (seeds) { var seed = seeds.findIndex(function(row) { return row.player.id === player.id; }); side.appendChild(wdNode('span', 'duel-seed', 'Place ' + (seed + 1) + ', ' + seeds[seed].points + ' points')); }
  if (points) { var gain = wdslPointsMark(points); gain.textContent += Math.abs(points.value) === 1 ? ' point' : ' points'; side.appendChild(gain); }
  var contact = !match.w && season.status === 'running' && wdslContact(season, player);
  if (contact) side.appendChild(contact);
  return side;
}
function wdslButton(label, className, run) { var button = wdNode('button', className, label); button.type = 'button'; button.onclick = run; return button; }
function wdslMatchCard(season, roundIndex, matchIndex) {
  var round = season.rounds[roundIndex], match = round.matches[matchIndex], card = wdNode('article', 'duel' + (match.w ? ' is-done' : '')), middle = wdNode('div', 'duel-middle');
  var a = wdslPlayer(season, match.a), b = wdslPlayer(season, match.b), current = roundIndex === season.rounds.length - 1, key = season.id + '-' + roundIndex + '-' + matchIndex;
  middle.append(wdNode('b', '', match.w ? match.noShow ? 'w/o' : match.sa + ' – ' + match.sb : 'vs'));
  if (match.noShow) middle.appendChild(wdNode('span', '', 'No show'));
  card.setAttribute('aria-label', a.name + ' vs ' + b.name);
  var seeds = roundIndex === WDSL_WEEKS ? wdslWeeklyRows(season) : null;
  card.append(wdslSide(season, match, 'a', seeds, match.w && wdslMatchPoints(season, roundIndex, matchIndex, match.a)), middle, wdslSide(season, match, 'b', seeds, match.w && wdslMatchPoints(season, roundIndex, matchIndex, match.b)));
  if (current && !match.w) card.appendChild(wdslDayLine(season, match, key));
  var actions = wdNode('div', 'duel-actions');
  if (wdslStaff() && current) {
    wdslReportLines(season, roundIndex, matchIndex).forEach(function(row) { actions.appendChild(row); });
    actions.appendChild(wdslButton(match.w ? 'Change score' : 'Enter score', match.w ? 'league-button' : 'winter-primary', function() { wdslScoreDialog(season, roundIndex, matchIndex, false); }));
  } else if (current && !match.w && wdslMine(season, match)) {
    actions.appendChild(wdslButton('Report score', 'league-button', function() { wdslScoreDialog(season, roundIndex, matchIndex, true); }));
  }
  if (match.replays) actions.appendChild(wdslButton(match.replays === 1 ? '1 replay' : match.replays + ' replays', 'league-button', function() { openMatchReplays({ id: key, title: a.name + ' vs ' + b.name, week: 'WDSL season ' + season.number }); }));
  if (actions.childNodes.length) card.appendChild(actions);
  return card;
}
function wdslReportsFor(season, roundIndex, matchIndex) {
  var key = wdslMatchKey(season, roundIndex, matchIndex);
  return season.rounds[roundIndex].matches[matchIndex].w ? [] : wdsl.reports.filter(function(report) { return report.match === key; });
}
function wdslReportLines(season, roundIndex, matchIndex) {
  return wdslReportsFor(season, roundIndex, matchIndex).slice(0, 3).map(function(report) {
    var row = wdNode('div', 'duel-report'), text = wdNode('span');
    text.append(wdNode('span', '', 'Reported:'), ' ', wdNode('b', '', report.a + ' – ' + report.b), ' ', wdNode('span', 'live-name', '(' + report.by + ')'));
    var files = (report.replays || []).length, confirm = wdslButton('Confirm', 'league-button', function() {
      confirm.disabled = true;
      wdslFinish(season, roundIndex, matchIndex, [report.a, report.b], wdslReportFiles(report)).then(function() { confirm.disabled = false; });
    });
    if (files) text.append(', ', wdNode('span', '', files === 1 ? '1 replay' : files + ' replays'));
    row.append(text, confirm);
    return row;
  });
}
// ---- Discord names ----
// Before the draw only admins see them. From the draw to the end of the season the players see
// them too: clan members after the login, guests with the players link. A member always sees
// the own name. BattleTags stay in wdsl_contacts, which only admins can read as a whole.
function wdslDropContact(id) { wdslDb('wdsl_contacts').doc(id).delete().catch(function() {}); }
function wdslOwnPlayer(season) {
  var member = season && currentUser && wdAccountMember(currentUser);
  return member && season.players.find(function(player) { return player.memberId === member.id; }) || null;
}
// The names that were given to this player, by login or by link.
function wdslSharedNames(season) {
  if (season.status !== 'running') return null;
  return [wdsl.shared, wdsl.book].find(function(entry) { return entry && entry.season === season.id && entry.names; }) || null;
}
function wdslContact(season, player) {
  var shared = wdslSharedNames(season), discord = (wdsl.contacts[season.id + '-' + player.id] || {}).discord || shared && shared.names[player.id], line = discord && wdNode('span', 'wdsl-contact');
  if (line) line.append(wdNode('span', '', 'Discord:'), ' ', wdNode('strong', 'live-name', discord));
  return line || null;
}
// ---- The players link ----
// Guests have no account. After the draw the admins give them one secret link. Its code is the name of
// a document that holds only the Discord names of the season. Nobody can list these documents.
var WDSL_BOOK = 'wdsl_players';
function wdslReadBook(code) {
  if (wdsl.stopBook) wdsl.stopBook();
  wdsl.stopBook = null; wdsl.book = null;
  if (!/^[a-f0-9]{48}$/.test(code || '')) return;
  wdsl.stopBook = wdslDb('wdsl_books').doc(code).onSnapshot(function(doc) {
    wdsl.book = doc.exists ? doc.data() : null;
    if (wdsl.book) try { localStorage.setItem(WDSL_BOOK, code); } catch (e) {}
    wdslShow();
  }, function() {});
}
(function() {
  var code = new URLSearchParams(location.search).get('players');
  // The code does not stay in the address line, so that nobody copies it by accident.
  if (code) try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {}
  try { code = code || localStorage.getItem(WDSL_BOOK); } catch (e) {}
  if (code && typeof firebase !== 'undefined' && firebase.firestore) wdslReadBook(code);
})();
function wdslBookOf(season) { return (wdsl.books || []).find(function(book) { return book.season === season.id; }); }
function wdslBookNames(season) {
  var names = {};
  if (season.status !== 'running') return names;
  season.players.forEach(function(player) { var entry = wdsl.contacts[season.id + '-' + player.id]; if (entry && entry.discord) names[player.id] = entry.discord; });
  return names;
}
function wdslWriteBook(season, code) { return wdslDb('wdsl_books').doc(code).set({ season: season.id, names: wdslBookNames(season), updatedAt: firebase.firestore.FieldValue.serverTimestamp() }); }
// Every open admin page keeps both copies up to date: wdsl_names for the clan members who
// play, wdsl_books for the link. Before the draw and after the season they are empty.
function wdslSyncBook() {
  var season = wdsl.seasons[0], book = season && wdslBookOf(season);
  if (!season || !wdslStaff() || !wdsl.contactsReady || !wdsl.books || !wdsl.names) return;
  var names = wdslBookNames(season), given = wdsl.names.find(function(entry) { return entry.id === season.id; });
  function same(old) { var keys = Object.keys(names); return keys.length === Object.keys(old || {}).length && keys.every(function(key) { return names[key] === old[key]; }); }
  if (book && !same(book.names)) { book.names = names; wdslWriteBook(season, book.id).catch(function() {}); }
  // The handles say which accounts may read the names.
  var handles = season.status === 'running' ? season.players.map(wdslMember).filter(Boolean).map(memberHandle) : [];
  if (given ? same(given.names) && String(given.handles) === String(handles) : season.status !== 'running') return;
  // Remember it at once, so that it is written only one time.
  if (given) { given.names = names; given.handles = handles; } else wdsl.names.push({ id: season.id, season: season.id, names: names, handles: handles });
  wdslDb('wdsl_names').doc(season.id).set({ season: season.id, names: names, handles: handles, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(function() {});
}
function wdslBookDialog(season) {
  var made = wdslDialog('Players link', season, null), box = wdNode('div', 'book-link'), actions = wdNode('div', 'notice-actions'), input = document.createElement('input');
  made.card.querySelector('.score-names').remove();
  input.readOnly = true; input.setAttribute('aria-label', 'Players link'); input.onfocus = function() { input.select(); };
  var copy = wdslButton('Copy link', 'winter-primary', function() {
    var done = function() { copy.textContent = 'Copied'; setTimeout(function() { copy.textContent = 'Copy link'; }, 2000); };
    input.focus(); input.select();
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(input.value).then(done, function() { if (document.execCommand('copy')) done(); });
    else if (document.execCommand('copy')) done();
  });
  function make() {
    var old = wdslBookOf(season), code = Array.from(crypto.getRandomValues(new Uint8Array(24)), function(part) { return part.toString(16).padStart(2, '0'); }).join('');
    input.value = ''; copy.disabled = true;
    return wdslWriteBook(season, code).then(function() {
      input.value = 'https://whitedragonclan.com/?players=' + code + '#wdsl'; copy.disabled = false;
      if (old) return wdslDb('wdsl_books').doc(old.id).delete();
    }).catch(function(error) { made.dialog.close(); wdslError(error); });
  }
  var book = wdslBookOf(season);
  if (book) input.value = 'https://whitedragonclan.com/?players=' + book.id + '#wdsl'; else make();
  actions.append(copy, wdslButton('Make a new link', 'league-button', async function() { if (await wdConfirm('Make a new link? The old link stops working for everybody.')) make(); }), wdslButton('Close', 'league-button', function() { made.dialog.close(); }));
  box.appendChild(input);
  made.card.append(wdNode('p', 'wd-form-hint', 'Guests need this link once. Everybody who opens it sees the Discord names of all players of this season. Send it only to the players, in a private message.'), box, actions);
  made.dialog.showModal();
}
// "handle" says which member a contact belongs to: the owner of the linked account may correct the
// Discord name. Contacts from before get it as soon as an admin opens the page.
var wdslLinked = {};
function wdslLinkContacts() {
  var season = wdsl.seasons[0];
  if (!season || !wdsl.contactsReady || !wdslStaff() || season.status === 'finished') return;
  season.players.forEach(function(player) {
    var id = season.id + '-' + player.id, member = wdslMember(player);
    if (!member || wdslLinked[id] || (wdsl.contacts[id] || {}).handle === memberHandle(member)) return;
    wdslLinked[id] = true;
    wdslDb('wdsl_contacts').doc(id).set({ season: season.id, player: player.id, handle: memberHandle(member) }, { merge: true }).catch(function() {});
  });
}
// Admins correct everything, a member the own Discord name.
function wdslEditDialog(season, player) {
  var staff = wdslStaff(), open = staff && season.status === 'signup', id = season.id + '-' + player.id, entry = wdsl.contacts[id] || {}, inputs = {};
  var made = wdslDialog(staff ? 'Edit player' : 'Edit Discord name', season, null), form = wdNode('form', 'wd-form day-form'), fields = wdNode('div', 'wd-fields');
  made.card.querySelector('.score-names').replaceChildren(wdNode('strong', 'live-name', player.name));
  function field(name, label, input, value, half) {
    var cell = wdNode('div', half ? '' : 'is-full'), text = wdNode('label', '', label);
    input.id = 'wdsl-edit-' + name; text.htmlFor = input.id; input.value = value; inputs[name] = input;
    cell.append(text, input); fields.appendChild(cell); return input;
  }
  function box(limit) { var input = document.createElement('input'); input.maxLength = limit; input.autocomplete = 'off'; return input; }
  function choice(options) { var select = document.createElement('select'); options.forEach(function(option) { select.append(new Option(option[1], option[0])); }); return select; }
  field('discord', 'Discord name', box(100), entry.discord || '').required = !staff;
  if (staff) field('gameid', 'BattleTag or ShieldBattery name', box(60), entry.gameId || '');
  if (open) {
    field('race', 'Race', choice(['Terran', 'Protoss', 'Zerg', 'Random'].map(function(race) { return [race, race]; })), player.race);
    var mmr = document.createElement('input'); mmr.type = 'number'; mmr.min = 0; mmr.max = 4000; mmr.step = 1; mmr.required = true;
    field('mmr', 'MMR or rating', mmr, player.mmr, true);
    field('source', 'Rating from', choice([['bnet', 'Battle.net'], ['sb', 'ShieldBattery'], ['unknown', 'I am not sure']]), player.source, true);
  }
  var save = wdNode('button', 'winter-primary', 'Save'), actions = wdNode('div', 'notice-actions');
  save.type = 'submit'; actions.append(save, wdslButton('Cancel', 'league-button', function() { made.dialog.close(); }));
  form.append(fields, wdNode('p', 'wd-form-hint', staff ? 'After the draw all players of this season see the Discord name. Only admins see the BattleTag or ShieldBattery name.' : 'After the draw all players of this season see your Discord name, so that they can agree on match days with you.'), actions);
  made.card.appendChild(form);
  form.onsubmit = function(event) {
    event.preventDefault();
    var discord = inputs.discord.value.trim(), place = wdslDb('wdsl_contacts').doc(id), work;
    if (!staff && !discord) return;
    save.disabled = true;
    if (staff) {
      var member = wdslMember(player);
      work = place.set({ season: season.id, player: player.id, discord: discord, gameId: inputs.gameid.value.trim(), handle: member ? memberHandle(member) : '' }, { merge: true });
      var fresh = wdsl.seasons.find(function(item) { return item.id === season.id; }) || season;
      if (open && fresh.status === 'signup') {
        var change = { race: inputs.race.value, mmr: Number(inputs.mmr.value), source: inputs.source.value };
        if (Object.keys(change).some(function(key) { return change[key] !== player[key]; })) work = work.then(function() {
          return wdslDb('wdsl_seasons').doc(season.id).set({ players: fresh.players.map(function(item) { return item.id === player.id ? Object.assign({}, item, change) : item; }) }, { merge: true });
        });
      }
    } else work = place.update({ discord: discord });
    work.then(function() { made.dialog.close(); alert('Saved.'); }, function(error) {
      save.disabled = false;
      if (staff || !/permission-denied|not-found/.test(error && error.code)) wdslError(error); else alert('Not saved. Please send your Discord name to a clan admin.');
    });
  };
  made.dialog.showModal();
}
function wdslDropReports(key) {
  wdsl.reports.filter(function(report) { return report.match === key; }).forEach(function(report) { wdslDb('wdsl_reports').doc(report.id).delete().catch(function() {}); });
}

// ---- Score window ----
function wdslScoreDialog(season, roundIndex, matchIndex, report) {
  var round = season.rounds[roundIndex], match = round.matches[matchIndex], wins = (wdslBestOf(round, match) + 1) / 2, a = wdslPlayer(season, match.a), b = wdslPlayer(season, match.b);
  var dialog = document.createElement('dialog'), card = wdNode('div', 'notice-card score-card'), choices = wdNode('div', 'score-choices'), chosen = null, options = [], picker = wdslReplayPicker(report, wins === 1);
  for (var lost = 0; lost < wins; lost++) options.push([wins, lost]);
  for (lost = wins - 1; lost >= 0; lost--) options.push([lost, wins]);
  dialog.className = 'wd-notice'; dialog.setAttribute('aria-labelledby', 'score-title');
  var title = wdNode('h3', '', report ? 'Report score' : 'Enter score'), names = wdNode('p', 'score-names'), save = wdslButton(report ? 'Send report' : 'Save score', 'winter-primary', function() {
    if (!chosen) return;
    var files = picker.files();
    if (report && !files.length) { alert(wins === 1 ? 'Please add the replay of this game.' : 'Please add the replays of this match.'); return; }
    save.disabled = true;
    if (!report) { wdslFinish(season, roundIndex, matchIndex, chosen, files).then(function() { dialog.close(); }); return; }
    wdslPackReplays(files).then(function(replays) {
      return wdslDb('wdsl_reports').add({ season: season.id, match: wdslMatchKey(season, roundIndex, matchIndex), a: chosen[0], b: chosen[1], replays: replays, by: wdAccountName(currentUser).slice(0, 80), uid: firebase.auth().currentUser.uid, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
    }).then(function() { wdslSentReport(wdslMatchKey(season, roundIndex, matchIndex), true); dialog.close(); wdslShow(); alert('Score sent. An admin confirms it.'); }, function(error) { save.disabled = false; wdslError(error); });
  });
  title.id = 'score-title';
  names.append(wdNode('strong', 'live-name', a.name), ' ', wdNode('span', '', 'vs'), ' ', wdNode('strong', 'live-name', b.name));
  save.disabled = true;
  function choice(label, value, wide) {
    var button = wdslButton(label, wide ? 'is-wide' : '', function() {
      chosen = value; save.disabled = false;
      choices.querySelectorAll('button').forEach(function(node) { node.setAttribute('aria-pressed', String(node === button)); });
    });
    var same = match.w && (value[2] ? match.noShow && match.w === match[value[2]] : !match.noShow && match.sa === value[0] && match.sb === value[1]);
    button.setAttribute('aria-pressed', String(Boolean(same)));
    choices.appendChild(button);
  }
  options.forEach(function(value) { choice(wins === 1 ? (value[0] ? a.name : b.name) + ' won' : value[0] + ' – ' + value[1], value, wins === 1); });
  if (!report) { choice(b.name + ' did not show up', [0, 0, 'a'], true); choice(a.name + ' did not show up', [0, 0, 'b'], true); }
  var actions = wdNode('div', 'notice-actions');
  actions.append(save, wdslButton('Cancel', 'league-button', function() { dialog.close(); }));
  if (match.w && !report) actions.append(wdslButton('Clear score', 'league-button is-danger', function() { dialog.close(); wdslSetResult(season, roundIndex, matchIndex, null); }));
  card.append(title, names, choices, picker.node, actions); dialog.appendChild(card); document.body.appendChild(dialog);
  dialog.addEventListener('keydown', function(event) { event.stopPropagation(); });
  dialog.addEventListener('close', function() { dialog.remove(); });
  dialog.showModal();
}

// ---- Page ----
function wdslHead(title, note) {
  var head = wdNode('div', 'wdsl-head');
  head.appendChild(wdNode('h3', '', title));
  if (note) head.appendChild(wdNode('p', '', note));
  return head;
}
// Before the draw: the way to the final, without buttons.
function wdslSteps(season) {
  var count = season.players.length;
  if (count < WDSL_MIN) return null;
  var list = wdNode('ol', 'wdsl-steps');
  function add(name, note) {
    var step = wdNode('li');
    step.appendChild(wdNode('strong', '', name));
    if (note) step.appendChild(wdNode('span', '', note));
    list.appendChild(step);
  }
  add('Qualifying round', WDSL_WEEKS + ' weeks');
  wdslPlan(count).slice(WDSL_WEEKS).forEach(function(round) { add(wdslRoundName(round)); });
  return list;
}
// ---- One view at a time ----
// A view is the number of a round, 'weekly', 'points' or 'players'. Without a choice the
// page shows the newest round, or the standings as soon as a qualifying week is
// finished. After the next draw everybody sees the new round first.
function wdslView(season) {
  var view = wdsl.view, last = season.rounds[season.rounds.length - 1];
  return view && view.season === season.id && view.rounds === season.rounds.length ? view.at : last.league && wdslDone(last) ? 'weekly' : season.rounds.length - 1;
}
function wdslOpenView(season, at, label) {
  wdsl.view = { season: season.id, rounds: season.rounds.length, at: at }; wdslShow();
  // The buttons are new after every change, so the keyboard goes back to the same one.
  var button = Array.from(document.querySelectorAll('#wdsl-root [data-view]')).find(function(entry) { return entry.dataset.view === label; });
  if (button) button.focus({ preventScroll: true });
}
function wdslViewButton(season, at, text, pressed, group) {
  var label = group + at, button = wdslButton(text, '', function() { wdslOpenView(season, at, label); });
  button.dataset.view = label; button.setAttribute('aria-pressed', String(pressed));
  return button;
}
function wdslViews(season) {
  var view = wdslView(season), count = season.players.length, box = wdNode('div', 'wdsl-views'), list = wdNode('ol', 'wdsl-steps is-tabs'), more = wdNode('div', 'race-filter');
  var weeks = season.rounds.filter(function(round) { return round.league; }), newest = season.rounds.length - 1;
  function add(name, note, at, pressed, done) {
    var item = wdNode('li', done ? 'is-done' : at === newest || at === 'weekly' && newest < WDSL_WEEKS ? 'is-now' : ''), button = wdslViewButton(season, at, '', pressed, 'round-');
    button.appendChild(wdNode('strong', '', name));
    if (note) button.appendChild(wdNode('span', '', note));
    button.disabled = at !== 'weekly' && !season.rounds[at];
    item.appendChild(button); list.appendChild(item);
  }
  var inWeeks = view === 'weekly' || typeof view === 'number' && view < weeks.length, allWeeks = weeks.length === WDSL_WEEKS && weeks.every(wdslDone);
  add('Qualifying round', allWeeks ? 'finished' : 'Week ' + weeks.length + ' of ' + WDSL_WEEKS, 'weekly', inWeeks, allWeeks);
  wdslPlan(count).slice(WDSL_WEEKS).forEach(function(round, index) {
    var at = WDSL_WEEKS + index, played = season.rounds[at], open = played ? played.matches.filter(function(match) { return !match.w; }).length : 0;
    add(wdslRoundName(round), !played ? 'not drawn yet' : open ? open + (open === 1 ? ' match open' : ' matches open') : 'finished', at, view === at, played && !open);
  });
  more.setAttribute('role', 'group'); more.setAttribute('aria-label', 'More about this season');
  // During the qualifying round both tables would show the same numbers.
  if (season.rounds.length > WDSL_WEEKS || wdsl.seasons.filter(function(entry) { return entry.status !== 'signup'; }).length > 1) more.append(wdslViewButton(season, 'points', 'League points', view === 'points', ''));
  more.append(wdslViewButton(season, 'players', count + ' players', view === 'players', ''));
  box.append(list, more);
  return box;
}
function wdslWeekPills(season, view) {
  var weeks = season.rounds.filter(function(round) { return round.league; }), pills = wdNode('div', 'race-filter');
  pills.setAttribute('role', 'group'); pills.setAttribute('aria-label', 'Qualifying round');
  pills.appendChild(wdslViewButton(season, 'weekly', 'Standings', view === 'weekly', 'week-'));
  weeks.forEach(function(round, index) { pills.appendChild(wdslViewButton(season, index, 'Week ' + (index + 1), index === view, 'week-')); });
  return pills;
}
function wdslRoundView(season, index) {
  var entry = season.rounds[index];
  if (entry.league) return wdslQualifying(season, index);
  var open = entry.matches.filter(function(match) { return !match.w; }).length, section = wdNode('section', 'wdsl-round'), deck = wdNode('div', 'duel-deck'), limit = open && wdslRoundLine(season, index);
  if (entry.matches.some(function(match) { return match.third; })) {
    // Final and third place side by side, each with its own heading.
    entry.matches.forEach(function(match, matchIndex) {
      var cell = wdNode('div');
      cell.append(wdslHead(match.third ? 'Match for third place' : 'Final'), wdslMatchCard(season, index, matchIndex));
      deck.appendChild(cell);
    });
    section.classList.add('is-last');
  } else {
    section.appendChild(wdslHead(wdslRoundName(entry), open ? open + (open === 1 ? ' match open' : ' matches open') : 'finished'));
    entry.matches.forEach(function(match, matchIndex) { deck.appendChild(wdslMatchCard(season, index, matchIndex)); });
  }
  if (limit) section.appendChild(limit);
  section.appendChild(deck);
  return section;
}
// Deadline of a knockout round, with the button for admins.
function wdslRoundLine(season, index) {
  var until = wdslUntil(season.rounds[index]), staff = wdslStaff() && index === season.rounds.length - 1, line = wdNode('p', 'quali-day');
  if (until) line.appendChild(until);
  if (staff) line.appendChild(wdslButton('Deadline', 'league-button', function() { wdslRoundDialog(season, index); }));
  return until || staff ? line : null;
}
function wdslPlayersByTier(season) {
  var box = wdNode('div', 'wdsl-tiers'), admin = wdslStaff() && season.status !== 'finished', staff = admin && season.status === 'signup', me = currentUser && !wdslStaff() && season.status !== 'finished' ? wdAccountMember(currentUser) : null;
  WDSL_TIERS.forEach(function(tier, index) {
    var players = season.players.filter(function(player) { return wdslTier(player) === tier[0]; }).sort(function(a, b) { return b.mmr - a.mmr; });
    if (!players.length) return;
    var row = wdNode('section', 'wdsl-tier'), head = wdNode('div', 'wdsl-tier-head'), deck = wdNode('div', 'deck');
    head.append(wdslTierSign(tier[0]), wdNode('strong', '', tier[3]));
    if (season.status === 'signup') head.append(wdslTierLimits(index));
    row.setAttribute('aria-label', tier[3]);
    players.forEach(function(player) {
      var card = wdslPlayerCard(player, staff ? { line: wdslRating(player), removeFrom: 'White Dragon StarCraft League', onRemove: async function() {
        if (await wdConfirm('Remove ' + player.name + ' from this season?')) { wdslDropContact(season.id + '-' + player.id); wdslSave(season, { players: season.players.filter(function(entry) { return entry.id !== player.id; }) }); }
      } } : null);
      var cell = wdNode('div', 'wdsl-cell'), select = document.createElement('select'), contact = season.status !== 'finished' && wdslContact(season, player);
      if (!admin && !(me && player.memberId === me.id)) {
        if (!contact) { deck.appendChild(card); return; }
        cell.append(card, contact); deck.appendChild(cell); return;
      }
      if (!contact) { contact = wdNode('span', 'wdsl-contact is-missing'); contact.append(wdNode('span', '', 'Discord:'), ' ', wdNode('strong', '', 'missing')); }
      var edit = wdslButton(admin ? 'Edit player' : 'Edit Discord name', 'league-button', function() { wdslEditDialog(season, player); });
      if (!staff) { cell.append(card, contact, edit); deck.appendChild(cell); return; }
      select.setAttribute('aria-label', 'Tier of ' + player.name);
      WDSL_TIERS.forEach(function(entry) { select.appendChild(new Option(entry[3], entry[0])); });
      select.value = wdslTier(player);
      select.onchange = function() {
        wdslSave(season, { players: season.players.map(function(entry) {
          if (entry.id !== player.id) return entry;
          var copy = Object.assign({}, entry); delete copy.tier;
          if (select.value !== wdslAutoTier(entry.mmr, entry.source)) copy.tier = select.value;
          return copy;
        }) });
      };
      cell.append(card, select, contact, edit); deck.appendChild(cell);
    });
    row.append(head, deck); box.appendChild(row);
  });
  return box;
}
function wdslSignupList(season) {
  var waiting = wdsl.signups.filter(function(entry) { return entry.season === season.id; }), box = wdNode('div', 'admin-card wdsl-waiting');
  box.appendChild(wdNode('h3', '', 'Waiting for confirmation (' + waiting.length + ')'));
  if (!waiting.length) box.appendChild(wdNode('p', 'wd-form-hint', 'New registrations appear here.'));
  waiting.forEach(function(entry) {
    var row = wdNode('div', 'waiting-row'), text = wdNode('div'), actions = wdNode('div', 'waiting-actions');
    text.append(wdNode('strong', 'live-name', entry.name), wdNode('span', '', [entry.race, entry.country].join(', ')), wdNode('span', '', entry.mmr + ' MMR, ' + WDSL_SOURCES[entry.source]), wdNode('span', 'live-name', 'Discord: ' + entry.discord));
    if (entry.gameId) text.appendChild(wdNode('span', 'live-name', (entry.source === 'sb' ? 'ShieldBattery: ' : entry.source === 'bnet' ? 'Battle.net: ' : 'ID: ') + entry.gameId));
    var drop = function() { wdslDb('wdsl_waiting').doc(entry.id).delete().catch(function() {}); return wdslDb('wdsl_signups').doc(entry.id).delete().catch(wdslError); };
    actions.append(
      wdslButton('Confirm', 'winter-primary', function() { var players = wdslAddPlayer(season, entry); if (players) wdslSave(season, { players: players }).then(drop); }),
      wdslButton('Decline', 'league-button is-danger', async function() { if (await wdConfirm('Delete the registration of ' + entry.name + '?')) drop(); }));
    row.append(wdslTierMark(entry), text, actions); box.appendChild(row);
  });
  return box;
}
// The podium: the winner with a crown in the middle, silver left, bronze right.
var WDSL_CROWN = '<svg viewBox="0 0 120 84" aria-hidden="true"><defs><linearGradient id="crown-a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF0AE"/><stop offset="1" stop-color="#E09F1F"/></linearGradient></defs><g stroke="#5A3A00" stroke-width="4" stroke-linejoin="round"><path d="M14 66L6 22l27 19L60 8l27 33 27-19-8 44z" fill="url(#crown-a)"/><path d="M14 64h92v13H14z" fill="#F4C04A"/><circle cx="6" cy="19" r="6" fill="#FFE48F"/><circle cx="60" cy="8" r="6" fill="#FFE48F"/><circle cx="114" cy="19" r="6" fill="#FFE48F"/></g><path d="M60 40l9 11-9 11-9-11z" fill="#C4202F" stroke="#5A3A00" stroke-width="3"/><circle cx="32" cy="54" r="5" fill="#2C66C9" stroke="#5A3A00" stroke-width="2.500"/><circle cx="88" cy="54" r="5" fill="#2C66C9" stroke="#5A3A00" stroke-width="2.500"/></svg>';
function wdslMedal(place) {
  var tone = place === 2 ? ['#F7FAFD', '#9EADC0', '#38465A'] : ['#F6C59B', '#B8703A', '#4A2408'];
  return '<svg viewBox="0 0 72 88" aria-hidden="true"><g stroke="' + tone[2] + '" stroke-width="3" stroke-linejoin="round"><path d="M14 4h18l8 30-14 8z" fill="#2C66C9"/><path d="M58 4H40l-8 30 14 8z" fill="#C4202F"/><circle cx="36" cy="58" r="26" fill="' + tone[1] + '"/><circle cx="36" cy="58" r="19" fill="' + tone[0] + '" stroke-width="2"/></g><text x="36" y="68" text-anchor="middle" font-family="Archivo,sans-serif" font-weight="800" font-size="27" fill="' + tone[2] + '">' + place + '</text></svg>';
}
function wdslPodium(season) {
  var last = season.rounds[season.rounds.length - 1], final = last.matches[0], third = last.matches[1], box = wdNode('div', 'wdsl-podium');
  [final.w, wdslLoser(final), third && third.w].forEach(function(id, index) {
    if (!id) return;
    var place = index + 1, cell = wdNode('div', 'podium-cell podium-' + place), sign = wdNode('span', 'podium-sign'), step = wdNode('div', 'podium-step');
    sign.innerHTML = place === 1 ? WDSL_CROWN : wdslMedal(place);
    step.append(wdNode('strong', '', ['1st place', '2nd place', '3rd place'][index]));
    cell.append(sign, wdslPlayerCard(wdslPlayer(season, id)), step);
    box.appendChild(cell);
  });
  return box;
}
function wdslShow() {
  var root = document.getElementById('wdsl-root'), form = document.getElementById('wdsl-signup');
  if (!root) return;
  wdslAdminListeners(); wdslContactListener(); wdslOverview();
  var staff = wdslStaff(), season = wdsl.seasons.find(function(entry) { return entry.id === wdsl.shown; }) || wdsl.seasons[0], newest = season === wdsl.seasons[0], nodes = [];
  document.getElementById('wdsl-lead').textContent = !season ? 'Our own 1v1 tournament. Guests are welcome.' : wdslOpen(season) ? 'Registration is open. Members and guests can play.' : season.status === 'signup' ? 'Registration is closed. The draw follows soon.' : season.status === 'running' ? 'The tournament is running.' : 'Final results';
  document.getElementById('wdsl-title').textContent = season ? 'White Dragon StarCraft League season ' + season.number : 'White Dragon StarCraft League';
  // After the last day only admins can still add players.
  form.hidden = !(season && newest && season.status === 'signup' && (staff || wdslOpen(season)));
  document.getElementById('wdsl-lead').after(wdslClosingLine(season));
  wdslClosingTimer(wdsl.seasons[0]);
  var pills = document.getElementById('wdsl-seasons');
  pills.replaceChildren.apply(pills, wdsl.seasons.length > 1 ? wdsl.seasons.map(function(entry) {
    var button = wdslButton('Season ' + entry.number, '', function() { wdsl.shown = entry.id; wdslShow(); });
    button.setAttribute('aria-pressed', String(entry === season)); return button;
  }) : []);
  var admin = wdNode('div', 'wdsl-admin');
  if (staff && (!season || newest && season.status === 'finished')) admin.appendChild(wdslButton('Open registration for season ' + (season ? season.number + 1 : 1), 'winter-primary', function() { wdslClosingDialog(null); }));
  if (!season) {
    nodes.push(wdNode('p', 'match-empty', wdsl.failed && staff ? 'The Firestore rules for the White Dragon StarCraft League are missing.' : wdsl.ready || wdsl.failed ? 'The next season has not started yet. Registration opens here.' : 'Loading…'));
    if (admin.childNodes.length) nodes.push(admin);
    root.replaceChildren.apply(root, nodes); return;
  }
  var count = season.players.length, steps = wdslSteps(season), round = season.rounds[season.rounds.length - 1];
  if (staff && season.status === 'signup') {
    var ready = count >= WDSL_MIN, open = wdslOpen(season), draw = wdslButton(open ? 'Close registration and draw' : 'Draw the first matches', 'winter-primary', async function() {
      if (await wdConfirm((open ? 'Close the registration and draw the first matches? ' : 'Draw the first matches? ') + count + ' players take part.')) wdslDraw(season);
    });
    draw.disabled = !ready;
    admin.append(draw, wdslButton(season.closes ? 'Change registration deadline' : 'Set registration deadline', 'league-button', function() { wdslClosingDialog(season); }), wdNode('p', 'wd-form-hint', ready ? 'You can change the tier under each card before the draw.' : 'The draw needs at least ' + WDSL_MIN + ' confirmed players.'));
    nodes.push(wdslSignupList(season));
  }
  if (staff && season.status === 'running') {
    if (wdslDone(round)) {
      var next = wdslPlan(count)[season.rounds.length];
      admin.append(wdslButton('Draw: ' + wdslRoundName(next), 'winter-primary', function() { wdslDraw(season); }), wdNode('p', 'wd-form-hint', 'Check the scores first. They cannot be changed after the draw.'));
    } else if (!round.matches.some(function(match) { return match.w; })) {
      admin.append(wdslButton('Undo this draw', 'league-button', async function() {
        if (await wdConfirm('Delete this draw? The matches of this round are removed.')) { wdslDropDays(season, season.rounds.length - 1); wdslSave(season, { rounds: season.rounds.slice(0, -1), status: season.rounds.length > 1 ? 'running' : 'signup' }); }
      }));
    }
  }
  if (staff && newest && season.status === 'running') admin.appendChild(wdslButton('Players link', 'league-button', function() { wdslBookDialog(season); }));
  if (admin.childNodes.length) nodes.push(admin);
  if (!staff && newest && wdslSharedNames(season)) nodes.push(wdNode('p', 'wdsl-tip', 'Choose the name of your opponent to see the Discord name.'));
  if (season.status !== 'signup') {
    var view = wdslView(season), newestRound = season.rounds.length - 1;
    nodes.push(wdslViews(season));
    if (view === 'weekly') nodes.push(wdslWeekPills(season, view), wdslWeeklyTable(season));
    else if (view === 'points') nodes.push(wdslPointsTable(season));
    else if (view === 'players') nodes.push(wdslHead(count + ' players'), wdslPlayersByTier(season));
    else {
      if (season.rounds[view].league) nodes.push(wdslWeekPills(season, view));
      if (season.status === 'finished' && view === newestRound) nodes.push(wdslPodium(season));
      if (season.status === 'running' && !staff && view === newestRound) nodes.push(wdNode('p', 'wdsl-tip', currentUser ? 'Your own match card has buttons for the match day, the score and the replays.' : 'Clan members: log in to enter your match days and scores. Guests: your opponent or an admin enters them for you.'));
      nodes.push(wdslRoundView(season, view));
    }
    root.replaceChildren.apply(root, nodes); return;
  }
  nodes.push(wdslHead(count === 1 ? '1 player' : count + ' players', count >= WDSL_MIN ? WDSL_WEEKS + ' weeks with ' + wdslGames(count) + ' games each. Then the best ' + wdslGoOn(count) + ' go on.' : 'The number of rounds depends on the number of players.'));
  if (steps) nodes.push(steps);
  nodes.push(count ? wdslPlayersByTier(season) : wdNode('p', 'match-empty', wdslOpen(season) ? 'No confirmed players yet. Be the first!' : 'No confirmed players yet.'));
  root.replaceChildren.apply(root, nodes);
  wdslFormState(season);
}

// ---- Registration form ----
function wdslFormData() {
  var form = document.getElementById('wdsl-signup'), value = function(name) { return form.elements[name].value.trim(); }, mmr = value('mmr');
  return { name: value('player').replace(/\s*[\[(]wd[\])]\s*$/i, ''), race: value('race'), mmr: /^\d{1,4}$/.test(mmr) ? Number(mmr) : null, source: value('source'), country: value('country'), discord: value('discord'), gameId: value('gameid') };
}
function wdslFormPreview() {
  var data = wdslFormData();
  var known = getFullClanMembersList().find(function(member) { return data.name && wdslPlain(member.name) === wdslPlain(data.name); });
  var card = wdslPlayerCard({ name: data.name || 'Your name', race: data.race || 'Random', mmr: data.mmr || 0, source: data.source, country: data.country, memberId: known ? known.id : '' }, data.mmr === null ? { line: 'Tier by MMR', still: true } : null);
  if (data.mmr === null) { var mark = card.querySelector('.tier-mark'); mark.textContent = '?'; mark.className = 'tier-mark'; mark.title = ''; mark.setAttribute('aria-label', 'Tier by MMR'); }
  document.getElementById('wdsl-preview').replaceChildren(card);
}
function wdslSent(season) { try { return localStorage.getItem('wdsl_sent') === season.id; } catch (e) { return false; } }
var wdslFilled = '';
function wdslFormState(season) {
  var form = document.getElementById('wdsl-signup'), staff = wdslStaff(), sent = !staff && wdslSent(season), member = currentUser && !staff ? wdAccountMember(currentUser) : null;
  document.getElementById('wdsl-form-title').textContent = staff ? 'Add a player' : 'Register for season ' + season.number;
  document.getElementById('wdsl-send').textContent = staff ? 'Add player' : 'Register';
  document.getElementById('wdsl-fields').hidden = sent; document.getElementById('wdsl-sent').hidden = !sent;
  document.getElementById('wdsl-private').hidden = staff; form.elements.discord.required = !staff; form.elements.consent.required = !staff;
  // Members do not have to type what the clan already knows.
  if (member && wdslFilled !== member.id && !form.elements.player.value) {
    wdslFilled = member.id;
    form.elements.player.value = wdCardName(member);
    if (/^(Terran|Protoss|Zerg|Random)$/.test(member.race)) form.elements.race.value = member.race;
    if (member.country && member.country !== 'Global') form.elements.country.value = member.country;
  }
  wdslFormPreview();
}
(function() {
  var form = document.getElementById('wdsl-signup');
  if (!form) return;
  form.addEventListener('input', wdslFormPreview); form.addEventListener('change', wdslFormPreview);
  form.addEventListener('submit', function(event) {
    event.preventDefault();
    var season = wdsl.seasons[0], data = wdslFormData(), button = document.getElementById('wdsl-send');
    if (!season || season.status !== 'signup' || !wdslStaff() && !wdslOpen(season)) { wdslShow(); alert('The registration is closed.'); return; }
    if (form.elements.website.value) return;
    if (data.mmr === null) { alert('Enter your MMR as a number, for example 1850.'); return; }
    button.disabled = true;
    var done = function() { button.disabled = false; };
    if (wdslStaff()) {
      var players = wdslAddPlayer(season, data);
      if (!players) { done(); return; }
      wdslDb('wdsl_seasons').doc(season.id).set({ players: players }, { merge: true }).then(function() { form.reset(); wdslFormPreview(); alert('Player saved.'); }).catch(wdslError).then(done);
      return;
    }
    if (season.players.some(function(player) { return wdslPlain(player.name) === wdslPlain(data.name); })) { alert('This player is already registered.'); done(); return; }
    wdslDb('wdsl_signups').add({ season: season.id, name: data.name, race: data.race, mmr: data.mmr, source: data.source, country: data.country, discord: data.discord, gameId: data.gameId, consent: true, createdAt: firebase.firestore.FieldValue.serverTimestamp() }).then(function(sent) {
      // A public note without any personal data. It tells the Discord program that somebody is waiting.
      wdslDb('wdsl_waiting').doc(sent.id).set({ season: season.id, createdAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(function() {});
      try { localStorage.setItem('wdsl_sent', season.id); } catch (e) {}
      form.reset(); wdslShow();
    }).catch(function(error) {
      alert(error && error.code === 'permission-denied' ? 'The registration is not available yet. Please contact a clan admin on Discord.' : 'Your registration could not be sent. Please try again later.');
    }).then(done);
  });
  document.getElementById('wdsl-again').onclick = function() { try { localStorage.removeItem('wdsl_sent'); } catch (e) {} wdslShow(); };
})();

// ---- Results count for the 1v1 record of our members ----
function wdslMatchRecords() {
  var records = [];
  wdsl.seasons.forEach(function(season) {
    season.rounds.forEach(function(round, index) {
      round.matches.forEach(function(match, number) {
        if (!match.w || match.noShow) return;
        var side = function(id) { var player = wdslPlayer(season, id), member = wdslMember(player); return member ? member.name : player.name.replace(/\|/g, ' ') + ' (guest)'; };
        var a = wdslPlayer(season, match.a), b = wdslPlayer(season, match.b);
        if (!a.memberId && !b.memberId) return;
        records.push({ id: 'wdsl-' + season.id + '-' + index + '-' + number, category: 'White Dragon StarCraft League', title: 'WDSL season ' + season.number, week: match.date, resultType: 'WIN',
          sets: ['1v1 | ' + (match.third ? 'Third place' : wdslRoundName(round)) + ' | ' + side(match.a) + ' ' + match.sa + ' - ' + match.sb + ' ' + side(match.b)] });
      });
    });
  });
  return records;
}

// ---- Listening ----
// Admins read all contacts. A clan member who plays reads the own contact, and after the draw
// the Discord names of the season.
function wdslContactListener() {
  var user = currentReplayUser(), staff = wdslStaff(), season = wdsl.seasons[0], me = !staff && user && isClanWriter(user) && wdslOwnPlayer(season), running = me && season.status === 'running';
  var reader = staff ? 'staff' : me ? season.id + '-' + me.id + (running ? ' running' : '') : '';
  if (reader === (wdsl.reader || '')) return;
  (wdsl.stopContacts || []).forEach(function(stop) { stop(); });
  wdsl.reader = reader; wdsl.stopContacts = []; wdsl.contacts = {}; wdsl.contactsReady = false; wdsl.shared = null;
  if (staff) wdsl.stopContacts.push(wdslDb('wdsl_contacts').onSnapshot(function(snapshot) {
    wdsl.contacts = {}; snapshot.docs.forEach(function(doc) { wdsl.contacts[doc.id] = doc.data(); });
    wdsl.contactsReady = true; wdslLinkContacts(); wdslSyncBook();
    wdslShow();
  }, function() {}));
  if (me) wdsl.stopContacts.push(wdslDb('wdsl_contacts').doc(season.id + '-' + me.id).onSnapshot(function(doc) {
    wdsl.contacts = {}; if (doc.exists) wdsl.contacts[doc.id] = doc.data();
    wdslShow();
  }, function() {}));
  if (running) wdsl.stopContacts.push(wdslDb('wdsl_names').doc(season.id).onSnapshot(function(doc) {
    wdsl.shared = doc.exists ? doc.data() : null;
    wdslShow();
  }, function() {}));
}
// Admins see on every page how many registrations are waiting.
function wdslWaitingMarks() {
  var count = wdslStaff() ? wdsl.signups.length : 0;
  document.querySelectorAll('#btn-tab-bwcl, .wd-league-nav button[onclick*="wdsl"]').forEach(function(button) {
    var mark = button.querySelector('.wait-count');
    if (!count) { if (mark) mark.remove(); return; }
    if (!mark) { mark = wdNode('span', 'wait-count'); button.appendChild(mark); }
    mark.textContent = String(count); mark.title = wdslWaitingText(count);
  });
}
function wdslWaitingText(count) { return count === 1 ? '1 registration is waiting' : count + ' registrations are waiting'; }
function wdslAdminListeners() {
  var staff = wdslStaff();
  if (staff === Boolean(wdsl.stop)) return;
  if (!staff) { wdsl.stop.forEach(function(stop) { stop(); }); wdsl.stop = null; wdsl.signups = []; wdsl.reports = []; wdsl.books = null; wdsl.names = null; wdslWaitingMarks(); return; }
  wdsl.stop = ['signups', 'reports', 'books', 'names'].map(function(name) {
    return wdslDb('wdsl_' + name).onSnapshot(function(snapshot) {
      wdsl[name] = snapshot.docs.map(function(doc) { return Object.assign({}, doc.data(), { id: doc.id }); });
      if (name === 'books' || name === 'names') wdslSyncBook();
      wdslShow(); wdslWaitingMarks();
    }, function() {});
  });
}
(function() {
  if (typeof firebase === 'undefined' || !firebase.firestore) return;
  wdslDb('wdsl_seasons').onSnapshot(function(snapshot) {
    wdsl.seasons = snapshot.docs.map(function(doc) { var data = doc.data(); return Object.assign({}, data, { id: doc.id, players: data.players || [], rounds: data.rounds || [] }); }).sort(function(a, b) { return b.number - a.number; });
    wdsl.ready = true; wdsl.failed = false;
    wdslSyncBook();
    wdslShow(); renderClanCalendar(); renderOverviewPointsRanking(); refreshOpenDossierStats();
  }, function() { wdsl.failed = true; wdslShow(); });
  wdslDb('wdsl_dates').onSnapshot(function(snapshot) {
    wdsl.dates = {}; snapshot.docs.forEach(function(doc) { wdsl.dates[doc.id] = doc.data(); });
    wdslShow(); renderClanCalendar();
  }, function() {});
  wdslShow();
})();
