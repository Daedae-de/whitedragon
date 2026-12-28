// WD Star League: registration, tiers by MMR, random draw, scores.
// Firestore: wdsl_seasons (public, written by admins), wdsl_signups and
// wdsl_reports (anyone can send one, only admins can read them).
// Seven dragon tiers, strongest first: key (saved in Firestore), lowest rating on
// Battle.net and on ShieldBattery, name, icon. The two ladders use different scales.
var WDSL_TIERS = [
  ['S', 2244, 2100, 'Elder Dragon', 'M4 18.500h16V21H4zM4 16.500L2.300 7l5.500 4L12 3.500l4.200 7.500 5.500-4L20 16.500z'],
  ['A', 2028, 1650, 'Storm Dragon', 'M14 1.500L4.500 13.500h6L8.500 22.500l11-13h-6.500z'],
  ['B', 1742, 1400, 'Fire Drake', 'M12.500 1.500c.800 4 6 6.500 6 12.700a6.500 6.500 0 0 1-13 0c0-3 1.500-4.700 2.700-6.700.400 1.700 1 2.600 2.100 3.100-.300-3.200.300-6.200 2.200-9.100zM12 21c1.900 0 3-1.300 3-3 0-1.900-1.700-2.700-2.600-4.600C11 15 9 16 9 18c0 1.700 1.200 3 3 3z'],
  ['C', 1561, 1200, 'Wyvern', 'M1.500 4.500c6.500-1 11.500 1 14 5 2-2.200 4.200-3.200 7-3.200-2.300 3-3 7-2.700 12.700-1.500-2.700-3.500-3.500-5.300-2.300-.400-2.500-2.500-3.700-4.700-2.500C9.500 11 7.500 9.500 4.700 9.800 4.200 7.700 3.200 6 1.500 4.500z'],
  ['D', 1397, 1050, 'Whelp', 'M5.500 2.500C8 9 7.800 15.500 4 21.500c5.700-5 6.200-13 1.500-19zM12 2.500c2.500 6.500 2.300 13-1.500 19 5.700-5 6.200-13 1.500-19zM18.500 2.500c2.500 6.500 2.300 13-1.500 19 5.700-5 6.200-13 1.500-19z'],
  ['E', 1163, 850, 'Hatchling', 'M4.500 12.500l2.700 2 2.400-2 2.400 2 2.400-2 2.400 2 2.700-2c.700 5.700-2.700 9.500-7.500 9.500s-8.200-3.800-7.500-9.500zM12 1.800c3.600 0 5.700 2.800 5.700 6.200 0 .900-.100 1.600-.300 2.300l-.700.600-2.300-2-2.400 2-2.400-2-2.300 2-.700-.600c-.200-.700-.300-1.400-.300-2.300 0-3.400 2.100-6.200 5.700-6.200zM9.700 5.300a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 0 0 0-2.400zM14.300 5.300a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 0 0 0-2.400z'],
  ['F', 0, 0, 'Dragon Egg', 'M12 1.500c4.500 0 7.800 6.700 7.800 12a7.800 7.800 0 0 1-15.600 0c0-5.300 3.300-12 7.800-12zM10 6a1.900 1.900 0 1 0 0 3.800A1.900 1.900 0 0 0 10 6zM15 10.500a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM9.500 14a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600z']
];
var WDSL_SOURCES = { bnet: 'Battle.net', sb: 'ShieldBattery', unknown: 'not sure' };
var WDSL_MIN = 4, WDSL_MAX = 64;
var wdsl = { seasons: [], signups: [], reports: [], dates: {}, shown: '', failed: false, ready: false, stop: null };

function wdslAutoTier(mmr, source) { var column = source === 'sb' ? 2 : 1; return WDSL_TIERS.find(function(tier) { return mmr >= tier[column]; })[0]; }
function wdslTierRange(index, column) {
  return index === 0 ? WDSL_TIERS[0][column] + ' and more' : index === WDSL_TIERS.length - 1 ? 'below ' + WDSL_TIERS[index - 1][column] : WDSL_TIERS[index][column] + ' to ' + (WDSL_TIERS[index - 1][column] - 1);
}
function wdslTierName(key) { return WDSL_TIERS.find(function(tier) { return tier[0] === key; })[3]; }
function wdslTier(player) { return player.tier || wdslAutoTier(player.mmr, player.source); }
function wdslTierIndex(player) { return 'SABCDEF'.indexOf(wdslTier(player)); }
function wdslPlain(text) { return String(text || '').replace(/[\[(]wd[\])]/i, '').toLowerCase().replace(/[^a-z0-9\u3131-\ud7a3]/g, ''); }
function wdslStaff() { return wdIsStaffNow(); }
function wdslRandom() { var box = new Uint32Array(1); crypto.getRandomValues(box); return box[0]; }

// ---- The draw ----
// Everybody is sorted by tier. The order inside a tier is random, then neighbours
// play each other: same tier first, and only the odd one out meets the next tier.
// From the quarterfinals on (but never in the first draw) all tiers are mixed.
// If the number of players is not 4, 8, 16 ..., the lower tiers play a first round
// and the others wait for them.
function wdslDrawRound(players, first) {
  var mixed = !first && players.length <= 8;
  var order = players.map(function(player) { return { player: player, tier: mixed ? 0 : wdslTierIndex(player), dice: wdslRandom() }; })
    .sort(function(a, b) { return a.tier - b.tier || a.dice - b.dice; }).map(function(entry) { return entry.player; });
  var goal = 1;
  while (goal * 2 <= order.length) goal *= 2;
  var playing = goal === order.length ? order : order.slice(order.length - 2 * (order.length - goal)), matches = [];
  for (var i = 0; i < playing.length; i += 2) matches.push({ a: playing[i].id, b: playing[i + 1].id });
  return { size: order.length, byes: order.slice(0, order.length - playing.length).map(function(player) { return player.id; }), matches: matches };
}
function wdslRoundName(round) {
  if (round.byes.length) return 'First round';
  return { 2: 'Final', 4: 'Semifinals', 8: 'Quarterfinals' }[round.size] || 'Round of ' + round.size;
}
// Semifinals and final: best of 5. Everything else, also the match for third place: best of 3.
function wdslBestOf(round, match) { return !round.byes.length && round.size <= 4 && !(match && match.third) ? 5 : 3; }
function wdslLoser(match) { return match.w === match.a ? match.b : match.a; }
// All rounds for a number of players: 12 -> First round, Quarterfinals, Semifinals, Final
function wdslPlan(count) {
  var goal = 1, plan = [];
  while (goal * 2 <= count) goal *= 2;
  if (goal !== count) plan.push({ size: count, byes: [1] });
  for (; goal > 1; goal /= 2) plan.push({ size: goal, byes: [] });
  return plan;
}
function wdslDone(round) { return round.matches.every(function(match) { return match.w; }); }
function wdslPlayer(season, id) { return season.players.find(function(player) { return player.id === id; }) || { id: id, name: '?', race: 'Random', mmr: 0, country: '' }; }
function wdslNextPlayers(season) {
  var last = season.rounds[season.rounds.length - 1];
  return last ? last.byes.concat(last.matches.map(function(match) { return match.w; })).map(function(id) { return wdslPlayer(season, id); }) : season.players;
}

// ---- Saving ----
function wdslDb(name) { return firebase.firestore().collection(name); }
function wdslError(error) {
  alert(error && error.code === 'permission-denied' ? 'Not saved. The new Firestore rules for the WD Star League are missing. Please tell the webmaster.' : 'Save failed: ' + (error && error.message || error));
}
function wdslSave(season, change) { return wdslDb('wdsl_seasons').doc(season.id).set(change, { merge: true }).catch(wdslError); }
function wdslCopy(value) { return JSON.parse(JSON.stringify(value)); }

function wdslStartSeason() {
  var number = wdsl.seasons.reduce(function(top, season) { return Math.max(top, season.number); }, 0) + 1;
  wdsl.shown = 's' + number;
  wdslDb('wdsl_seasons').doc('s' + number).set({ number: number, status: 'signup', players: [], rounds: [], createdAt: Date.now() }).catch(wdslError);
}
function wdslAddPlayer(season, data) {
  if (season.players.some(function(player) { return wdslPlain(player.name) === wdslPlain(data.name); })) { alert('This player is already registered.'); return null; }
  if (season.players.length >= WDSL_MAX) { alert('The season is full.'); return null; }
  var member = getFullClanMembersList().find(function(entry) { return wdslPlain(entry.name) === wdslPlain(data.name) || wdslPlain(entry.id) === wdslPlain(data.name); });
  var player = { id: 'p' + Date.now().toString(36) + (wdslRandom() % 1296).toString(36), name: member ? wdCardName(member) : data.name, race: data.race, mmr: data.mmr, source: data.source, country: data.country };
  if (member) player.memberId = member.id;
  return season.players.concat(player);
}
function wdslDraw(season) {
  var players = wdslNextPlayers(season), round = wdslDrawRound(players, !season.rounds.length), before = season.rounds[season.rounds.length - 1];
  // Next to the final, the losers of the semifinals play for third place.
  if (round.size === 2 && before && before.matches.length === 2) round.matches.push({ a: wdslLoser(before.matches[0]), b: wdslLoser(before.matches[1]), third: true });
  var rounds = wdslCopy(season.rounds).concat(round);
  return wdslSave(season, { status: 'running', rounds: rounds });
}
function wdslSetResult(season, roundIndex, matchIndex, result, files) {
  var rounds = wdslCopy(season.rounds), old = rounds[roundIndex].matches[matchIndex], match = old.third ? { a: old.a, b: old.b, third: true } : { a: old.a, b: old.b }, change = { rounds: rounds };
  if (old.replays || files) match.replays = (old.replays || 0) + (files || 0);
  if (result) {
    match.sa = result[0]; match.sb = result[1]; match.w = result[2] === 'b' || result[1] > result[0] ? old.b : old.a; match.date = calendarDateKey(new Date());
    if (result[2]) match.noShow = true;
  }
  rounds[roundIndex].matches[matchIndex] = match;
  var last = rounds[rounds.length - 1], over = !last.byes.length && last.size === 2 && wdslDone(last);
  change.status = over ? 'finished' : 'running'; change.champion = over ? last.matches[0].w : '';
  return wdslSave(season, change);
}

// ---- Cards ----
function wdslTierMark(player) {
  return wdslTierSign(wdslTier(player));
}
function wdslTierSign(key) {
  var tier = WDSL_TIERS.find(function(entry) { return entry[0] === key; }), mark = wdNode('b', 'tier-mark tier-' + key.toLowerCase());
  mark.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="' + tier[4] + '"/></svg>';
  mark.title = tier[3]; mark.setAttribute('role', 'img'); mark.setAttribute('aria-label', tier[3]);
  return mark;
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
function wdslSide(season, match, key) {
  var player = wdslPlayer(season, match[key]), member = wdslMember(player), side = wdNode('div', 'duel-side race-' + wdCardRace(player.race)[0]);
  if (match.w) side.classList.add(match.w === player.id ? 'is-winner' : 'is-out');
  var art = wdNode('span', 'pcard-art'), avatar = member && wdSafeImageUrl(member.avatar);
  if (avatar) { var photo = document.createElement('img'); photo.className = 'pcard-photo'; photo.src = avatar; photo.alt = ''; art.classList.add('has-photo'); art.appendChild(photo); }
  else art.appendChild(wdNode('span', 'pcard-race'));
  var line = wdNode('span', 'duel-line');
  line.append(wdslTierMark(player), wdNode('span', '', wdslTierName(wdslTier(player))));
  side.append(art, wdNode('strong', 'duel-name', player.name), line);
  return side;
}
function wdslButton(label, className, run) { var button = wdNode('button', className, label); button.type = 'button'; button.onclick = run; return button; }
function wdslMatchCard(season, roundIndex, matchIndex) {
  var round = season.rounds[roundIndex], match = round.matches[matchIndex], card = wdNode('article', 'duel' + (match.w ? ' is-done' : '')), middle = wdNode('div', 'duel-middle');
  var a = wdslPlayer(season, match.a), b = wdslPlayer(season, match.b), current = roundIndex === season.rounds.length - 1, key = season.id + '-' + roundIndex + '-' + matchIndex;
  middle.append(wdNode('b', '', match.w ? match.noShow ? 'w/o' : match.sa + ' – ' + match.sb : 'vs'));
  if (match.noShow) middle.appendChild(wdNode('span', '', 'No show'));
  card.setAttribute('aria-label', a.name + ' vs ' + b.name);
  card.append(wdslSide(season, match, 'a'), middle, wdslSide(season, match, 'b'));
  if (current && !match.w) card.appendChild(wdslDayLine(season, match, key));
  var actions = wdNode('div', 'duel-actions');
  if (wdslStaff() && current) {
    wdsl.reports.filter(function(report) { return report.match === key && !match.w; }).slice(0, 3).forEach(function(report) {
      var row = wdNode('div', 'duel-report'), text = wdNode('span');
      text.append(wdNode('span', '', 'Reported:'), ' ', wdNode('b', '', report.a + ' – ' + report.b), ' ', wdNode('span', 'live-name', '(' + report.by + ')'));
      var files = (report.replays || []).length, confirm = wdslButton('Confirm', 'league-button', function() {
        confirm.disabled = true;
        wdslFinish(season, roundIndex, matchIndex, [report.a, report.b], wdslReportFiles(report)).then(function() { confirm.disabled = false; });
      });
      if (files) text.append(', ', wdNode('span', '', files === 1 ? '1 replay' : files + ' replays'));
      row.append(text, confirm);
      actions.appendChild(row);
    });
    actions.appendChild(wdslButton(match.w ? 'Change score' : 'Enter score', match.w ? 'league-button' : 'winter-primary', function() { wdslScoreDialog(season, roundIndex, matchIndex, false); }));
  } else if (current && !match.w && wdslMine(season, match)) {
    actions.appendChild(wdslButton('Report score', 'league-button', function() { wdslScoreDialog(season, roundIndex, matchIndex, true); }));
  }
  if (match.replays) actions.appendChild(wdslButton(match.replays === 1 ? '1 replay' : match.replays + ' replays', 'league-button', function() { openMatchReplays({ id: key, title: a.name + ' vs ' + b.name, week: 'WDSL season ' + season.number }); }));
  if (actions.childNodes.length) card.appendChild(actions);
  return card;
}
function wdslDropReports(key) {
  wdsl.reports.filter(function(report) { return report.match === key; }).forEach(function(report) { wdslDb('wdsl_reports').doc(report.id).delete().catch(function() {}); });
}

// ---- Score window ----
function wdslScoreDialog(season, roundIndex, matchIndex, report) {
  var round = season.rounds[roundIndex], match = round.matches[matchIndex], wins = (wdslBestOf(round, match) + 1) / 2, a = wdslPlayer(season, match.a), b = wdslPlayer(season, match.b);
  var dialog = document.createElement('dialog'), card = wdNode('div', 'notice-card score-card'), choices = wdNode('div', 'score-choices'), chosen = null, options = [], picker = wdslReplayPicker(report);
  for (var lost = 0; lost < wins; lost++) options.push([wins, lost]);
  for (lost = wins - 1; lost >= 0; lost--) options.push([lost, wins]);
  dialog.className = 'wd-notice'; dialog.setAttribute('aria-labelledby', 'score-title');
  var title = wdNode('h3', '', report ? 'Report score' : 'Enter score'), names = wdNode('p', 'score-names'), save = wdslButton(report ? 'Send report' : 'Save score', 'winter-primary', function() {
    if (!chosen) return;
    var files = picker.files();
    if (report && !files.length) { alert('Please add the replays of this match.'); return; }
    save.disabled = true;
    if (!report) { wdslFinish(season, roundIndex, matchIndex, chosen, files).then(function() { dialog.close(); }); return; }
    wdslPackReplays(files).then(function(replays) {
      return wdslDb('wdsl_reports').add({ season: season.id, match: wdslMatchKey(season, roundIndex, matchIndex), a: chosen[0], b: chosen[1], replays: replays, by: wdAccountName(currentUser).slice(0, 80), uid: firebase.auth().currentUser.uid, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
    }).then(function() { dialog.close(); alert('Score sent. An admin confirms it.'); }, function(error) { save.disabled = false; wdslError(error); });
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
  options.forEach(function(value) { choice(value[0] + ' – ' + value[1], value); });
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
function wdslSteps(season) {
  var plan = season.rounds.length ? wdslPlan(season.rounds[0].size) : season.players.length >= WDSL_MIN ? wdslPlan(season.players.length) : [];
  var list = wdNode('ol', 'wdsl-steps');
  plan.forEach(function(round, index) {
    var played = season.rounds[index], step = wdNode('li', played ? wdslDone(played) ? 'is-done' : 'is-now' : '');
    step.append(wdNode('strong', '', wdslRoundName(round)));
    if (played && !wdslDone(played)) step.setAttribute('aria-current', 'step');
    list.appendChild(step);
  });
  return plan.length ? list : null;
}
function wdslPlayersByTier(season) {
  var box = wdNode('div', 'wdsl-tiers'), staff = wdslStaff() && season.status === 'signup';
  WDSL_TIERS.forEach(function(tier, index) {
    var players = season.players.filter(function(player) { return wdslTier(player) === tier[0]; }).sort(function(a, b) { return b.mmr - a.mmr; });
    if (!players.length) return;
    var row = wdNode('section', 'wdsl-tier'), head = wdNode('div', 'wdsl-tier-head'), deck = wdNode('div', 'deck');
    head.append(wdslTierSign(tier[0]), wdNode('strong', '', tier[3]));
    if (season.status === 'signup') head.append(wdslTierLimits(index));
    row.setAttribute('aria-label', tier[3]);
    players.forEach(function(player) {
      var card = wdslPlayerCard(player, staff ? { line: wdslRating(player), removeFrom: 'WD Star League', onRemove: async function() {
        if (await wdConfirm('Remove ' + player.name + ' from this season?')) wdslSave(season, { players: season.players.filter(function(entry) { return entry.id !== player.id; }) });
      } } : null);
      if (!staff) { deck.appendChild(card); return; }
      var cell = wdNode('div', 'wdsl-cell'), select = document.createElement('select');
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
      cell.append(card, select); deck.appendChild(cell);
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
    var drop = function() { return wdslDb('wdsl_signups').doc(entry.id).delete().catch(wdslError); };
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
  wdslAdminListeners(); wdslOverview();
  var staff = wdslStaff(), season = wdsl.seasons.find(function(entry) { return entry.id === wdsl.shown; }) || wdsl.seasons[0], newest = season === wdsl.seasons[0], nodes = [];
  document.getElementById('wdsl-lead').textContent = !season ? 'Our own 1v1 tournament. Guests are welcome.' : season.status === 'signup' ? 'Registration is open. Members and guests can play.' : season.status === 'running' ? 'The tournament is running.' : 'Final results';
  document.getElementById('wdsl-title').textContent = season ? 'WD Star League season ' + season.number : 'WD Star League';
  form.hidden = !(season && newest && season.status === 'signup');
  var pills = document.getElementById('wdsl-seasons');
  pills.replaceChildren.apply(pills, wdsl.seasons.length > 1 ? wdsl.seasons.map(function(entry) {
    var button = wdslButton('Season ' + entry.number, '', function() { wdsl.shown = entry.id; wdslShow(); });
    button.setAttribute('aria-pressed', String(entry === season)); return button;
  }) : []);
  var admin = wdNode('div', 'wdsl-admin');
  if (staff && (!season || newest && season.status === 'finished')) admin.appendChild(wdslButton('Open registration for season ' + (season ? season.number + 1 : 1), 'winter-primary', wdslStartSeason));
  if (!season) {
    nodes.push(wdNode('p', 'match-empty', wdsl.failed && staff ? 'The Firestore rules for the WD Star League are missing.' : wdsl.ready || wdsl.failed ? 'The next season has not started yet. Registration opens here.' : 'Loading…'));
    if (admin.childNodes.length) nodes.push(admin);
    root.replaceChildren.apply(root, nodes); return;
  }
  var count = season.players.length, steps = wdslSteps(season), round = season.rounds[season.rounds.length - 1];
  if (season.status === 'finished') nodes.push(wdslPodium(season));
  if (staff && season.status === 'signup') {
    var ready = count >= WDSL_MIN, draw = wdslButton('Close registration and draw', 'winter-primary', async function() {
      if (await wdConfirm('Close the registration and draw the first matches? ' + count + ' players take part.')) wdslDraw(season);
    });
    draw.disabled = !ready;
    admin.append(draw, wdNode('p', 'wd-form-hint', ready ? 'You can change the tier under each card before the draw.' : 'The draw needs at least ' + WDSL_MIN + ' confirmed players.'));
    nodes.push(wdslSignupList(season));
  }
  if (staff && season.status === 'running') {
    if (wdslDone(round)) {
      var next = { size: wdslNextPlayers(season).length, byes: [] };
      admin.append(wdslButton('Draw: ' + wdslRoundName(next), 'winter-primary', function() { wdslDraw(season); }), wdNode('p', 'wd-form-hint', 'Check the scores first. They cannot be changed after the draw.'));
    } else if (!round.matches.some(function(match) { return match.w; })) {
      admin.append(wdslButton('Undo this draw', 'league-button', async function() {
        if (await wdConfirm('Delete this draw? The matches of this round are removed.')) { wdslDropDays(season, season.rounds.length - 1); wdslSave(season, { rounds: season.rounds.slice(0, -1), status: season.rounds.length > 1 ? 'running' : 'signup' }); }
      }));
    }
  }
  if (admin.childNodes.length) nodes.push(admin);
  if (season.status !== 'signup') {
    if (steps) nodes.push(steps);
    if (season.status === 'running' && !staff) nodes.push(wdNode('p', 'wdsl-tip', currentUser ? 'Your own match card has buttons for the match day, the score and the replays.' : 'Players: log in to enter your match day and your score, or tell an admin on Discord.'));
    season.rounds.map(function(entry, index) { return index; }).reverse().forEach(function(index) {
      var entry = season.rounds[index], open = entry.matches.filter(function(match) { return !match.w; }).length, section = wdNode('section', 'wdsl-round'), deck = wdNode('div', 'duel-deck');
      if (entry.matches.some(function(match) { return match.third; })) {
        // Final and third place side by side, each with its own heading.
        entry.matches.forEach(function(match, matchIndex) {
          var cell = wdNode('div');
          cell.append(wdslHead(match.third ? 'Match for third place' : 'Final'), wdslMatchCard(season, index, matchIndex));
          deck.appendChild(cell);
        });
        section.classList.add('is-last'); section.appendChild(deck); nodes.push(section); return;
      }
      section.appendChild(wdslHead(wdslRoundName(entry), open ? open + (open === 1 ? ' match open' : ' matches open') : 'finished'));
      entry.matches.forEach(function(match, matchIndex) { deck.appendChild(wdslMatchCard(season, index, matchIndex)); });
      section.appendChild(deck);
      if (entry.byes.length) {
        var wait = wdNode('p', 'wdsl-byes');
        wait.append(wdNode('span', '', 'Already in the next round:'), ' ', wdNode('b', 'live-name', entry.byes.map(function(id) { return wdslPlayer(season, id).name; }).join(', ')));
        section.appendChild(wait);
      }
      nodes.push(section);
    });
  }
  if (season.status !== 'signup') nodes.push(wdslPointsTable(season));
  nodes.push(wdslHead(count === 1 ? '1 player' : count + ' players', season.status !== 'signup' ? '' : count >= WDSL_MIN ? count + ' matches in ' + wdslPlan(count).length + ' rounds' : 'The number of rounds depends on the number of players.'));
  if (season.status === 'signup' && steps) nodes.push(steps);
  nodes.push(count ? wdslPlayersByTier(season) : wdNode('p', 'match-empty', 'No confirmed players yet. Be the first!'));
  root.replaceChildren.apply(root, nodes);
  wdslFormState(season);
}

// ---- Registration form ----
function wdslFormData() {
  var form = document.getElementById('wdsl-signup'), value = function(name) { return form.elements[name].value.trim(); }, mmr = value('mmr');
  return { name: value('player').replace(/\s*[\[(]wd[\])]\s*$/i, ''), race: value('race'), mmr: /^\d{1,4}$/.test(mmr) ? Number(mmr) : null, source: value('source'), country: value('country'), discord: value('discord') };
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
    if (!season || season.status !== 'signup') { alert('The registration is closed.'); return; }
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
    wdslDb('wdsl_signups').add({ season: season.id, name: data.name, race: data.race, mmr: data.mmr, source: data.source, country: data.country, discord: data.discord, consent: true, createdAt: firebase.firestore.FieldValue.serverTimestamp() }).then(function() {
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
        records.push({ id: 'wdsl-' + season.id + '-' + index + '-' + number, category: 'WD Star League', title: 'WDSL season ' + season.number, week: match.date, resultType: 'WIN',
          sets: ['1v1 | ' + (match.third ? 'Third place' : wdslRoundName(round)) + ' | ' + side(match.a) + ' ' + match.sa + ' - ' + match.sb + ' ' + side(match.b)] });
      });
    });
  });
  return records;
}

// ---- Listening ----
function wdslAdminListeners() {
  var staff = wdslStaff();
  if (staff === Boolean(wdsl.stop)) return;
  if (!staff) { wdsl.stop.forEach(function(stop) { stop(); }); wdsl.stop = null; wdsl.signups = []; wdsl.reports = []; return; }
  wdsl.stop = ['signups', 'reports'].map(function(name) {
    return wdslDb('wdsl_' + name).onSnapshot(function(snapshot) {
      wdsl[name] = snapshot.docs.map(function(doc) { return Object.assign({}, doc.data(), { id: doc.id }); });
      wdslShow();
    }, function() {});
  });
}
(function() {
  if (typeof firebase === 'undefined' || !firebase.firestore) return;
  wdslDb('wdsl_seasons').onSnapshot(function(snapshot) {
    wdsl.seasons = snapshot.docs.map(function(doc) { var data = doc.data(); return Object.assign({}, data, { id: doc.id, players: data.players || [], rounds: data.rounds || [] }); }).sort(function(a, b) { return b.number - a.number; });
    wdsl.ready = true; wdsl.failed = false;
    wdslShow(); renderOverviewPointsRanking(); refreshOpenDossierStats();
  }, function() { wdsl.failed = true; wdslShow(); });
  wdslDb('wdsl_dates').onSnapshot(function(snapshot) {
    wdsl.dates = {}; snapshot.docs.forEach(function(doc) { wdsl.dates[doc.id] = doc.data(); });
    wdslShow();
  }, function() {});
  wdslShow();
})();
