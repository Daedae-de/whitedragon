// WD Star League: rules window, match days, replays, league points.
// Overview: the league box and the BWCL table.
// Firestore: wdsl_dates (public, written by clan members and admins).

// ---- League points ----
// One place for the numbers: the rules window and the table both read them.
var WDSL_POINTS = { win: 3, loss: 1, noShow: -3, free: 3, upset: 1, upsetMax: 3, slipMax: 2, places: [20, 10, 5] };
var WDSL_MOVES = 2;
function wdslPersonKey(player) { return player.memberId ? 'm:' + player.memberId : 'n:' + wdslPlain(player.name); }
function wdslSeasonPoints(season) {
  var rows = season.players.map(function(player) { return { player: player, key: wdslPersonKey(player), wins: 0, losses: 0, upsets: 0, slips: 0, games: 0, rivals: [], strength: 0, place: 0, points: 0 }; });
  var row = function(id) { return rows.find(function(entry) { return entry.player.id === id; }); };
  season.rounds.forEach(function(round) {
    if (round.free && row(round.free)) row(round.free).points += WDSL_POINTS.free;
    round.matches.forEach(function(match) {
      var winner = match.w && row(match.w), loser = match.w && row(wdslLoser(match));
      if (!winner || !loser) return;
      winner.wins++; winner.points += WDSL_POINTS.win; loser.losses++;
      winner.rivals.push(loser); loser.rivals.push(winner);
      if (match.noShow) { loser.points += WDSL_POINTS.noShow; return; }
      loser.points += WDSL_POINTS.loss;
      winner.games += Math.abs(match.sa - match.sb); loser.games -= Math.abs(match.sa - match.sb);
      // The lower tier wins: one point for each tier between the players, up for the winner,
      // down for the loser. Both have a limit per season: two
      // wins stay ahead of one win without a bonus.
      var tiers = Math.max(0, wdslTierIndex(winner.player) - wdslTierIndex(loser.player)) * WDSL_POINTS.upset;
      var up = Math.min(tiers, WDSL_POINTS.upsetMax - winner.upsets), down = Math.min(tiers, WDSL_POINTS.slipMax - loser.slips);
      winner.upsets += up; winner.points += up; loser.slips += down; loser.points -= down;
    });
  });
  if (season.status === 'finished') {
    var last = season.rounds[season.rounds.length - 1], final = last.matches[0], third = last.matches[1];
    [final.w, wdslLoser(final), third && third.w].forEach(function(id, index) { var entry = id && row(id); if (entry) { entry.place = index + 1; entry.points += WDSL_POINTS.places[index]; } });
  }
  rows.forEach(function(entry) { entry.strength = entry.rivals.reduce(function(sum, rival) { return sum + rival.points; }, 0); });
  return wdslSortPoints(rows);
}
function wdslSortPoints(rows) {
  return rows.sort(function(a, b) { return b.points - a.points || (a.place || 9) - (b.place || 9) || b.wins - a.wins || (b.games || 0) - (a.games || 0) || (b.strength || 0) - (a.strength || 0) || a.losses - b.losses || a.player.name.localeCompare(b.player.name); });
}
function wdslAllPoints() {
  var people = {};
  wdsl.seasons.forEach(function(season) {
    if (season.status === 'signup') return;
    wdslSeasonPoints(season).forEach(function(row) {
      var sum = people[row.key] || (people[row.key] = { player: row.player, key: row.key, wins: 0, losses: 0, place: 0, points: 0 });
      ['wins', 'losses', 'points'].forEach(function(name) { sum[name] += row[name]; });
      if (row.place) sum.place = Math.min(sum.place || 9, row.place);
    });
  });
  return wdslSortPoints(Object.keys(people).map(function(key) { return people[key]; }));
}
var wdslAllTime = false;
function wdslPointsTable(season) {
  var several = wdsl.seasons.filter(function(entry) { return entry.status !== 'signup'; }).length > 1, box = wdNode('section', 'wdsl-points');
  var head = wdslHead('League points'), rows = several && wdslAllTime ? wdslAllPoints() : wdslSeasonPoints(season);
  head.appendChild(wdslButton('How points work', 'ov-link', function() { wdslRules('points'); }));
  box.appendChild(head);
  if (several) {
    var pills = wdNode('div', 'race-filter');
    [['This season', false], ['All seasons', true]].forEach(function(entry) {
      var button = wdslButton(entry[0], '', function() { wdslAllTime = entry[1]; wdslShow(); });
      button.setAttribute('aria-pressed', String(wdslAllTime === entry[1])); pills.appendChild(button);
    });
    box.appendChild(pills);
  }
  // During the points phase the table shows who goes on.
  var last = season.rounds[season.rounds.length - 1], limit = last && last.league && !wdslAllTime ? wdslGoOn(season.players.length) : 0;
  if (limit) box.appendChild(wdNode('p', 'points-limit', 'The best ' + limit + ' reach the ' + (limit === 8 ? 'quarterfinals.' : 'semifinals.')));
  box.appendChild(wdTable(['Place', 'Player', 'Won', 'Lost', 'Points'], rows.map(function(row, index) {
    var name = wdNode('span', 'table-name');
    name.append(wdslTierMark(row.player), wdNode('strong', 'live-name', row.player.name));
    return { own: false, goes: index < limit && rows[0].wins > 0, cells: [String(index + 1), name, String(row.wins), String(row.losses), wdNode('strong', '', String(row.points).replace('-', '−'))] };
  }), 'points-table'));
  return box;
}
function wdTable(titles, rows, className) {
  var table = wdNode('table', 'wd-table ' + className), head = wdNode('tr'), body = wdNode('tbody'), top = wdNode('thead');
  titles.forEach(function(title) { var cell = wdNode('th', '', title); cell.scope = 'col'; head.appendChild(cell); });
  rows.forEach(function(row) {
    var line = wdNode('tr', row.own ? 'is-own' : row.goes ? 'goes-on' : '');
    row.cells.forEach(function(value) { var cell = wdNode('td'); cell.append(value); line.appendChild(cell); });
    body.appendChild(line);
  });
  top.appendChild(head); table.append(top, body);
  return table;
}

// ---- Rules window ----
var WDSL_ICONS = {
  tiers: 'M4 20V11M9.500 20V4M15 20v-7M20.500 20V8',
  draw: 'M3 7h3.500l10 10H21M3 17h3.500l3-3M13.500 10l3-3H21M18.500 4.500L21 7l-2.500 2.500M18.500 14.500L21 17l-2.500 2.500',
  cup: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v3M8.500 20h7M9.500 20a2.500 2.500 0 0 1 5 0',
  day: 'M4 6h16v14H4zM4 10.500h16M8 3.500V8M16 3.500V8M9 15l2 2 4-4',
  move: 'M20 11a8 8 0 1 0-2.300 6.300M20 5v6h-6M12 8v4.500l3 1.800',
  place: 'M3 5h18v11H3zM8.500 20h7M12 16v4',
  manners: 'M12 20S4 15 4 9.200A4.200 4.200 0 0 1 12 7a4.200 4.200 0 0 1 8 2.200C20 15 12 20 12 20z',
  fair: 'M12 3l7.500 3v5.500c0 4.700-3.200 7.900-7.500 9.500-4.300-1.600-7.500-4.800-7.500-9.500V6zM9 9.500l6 6M15 9.500l-6 6',
  replay: 'M4 5h16v14H4zM10 9l5 3-5 3z'
};
function wdslRuleCard(tone, icon, title, text) {
  var card = wdNode('div', 'pcard dcard is-' + tone), face = wdNode('div', 'pcard-face'), art = wdNode('span', 'match-art'), copy = wdNode('span', 'mcard-text');
  art.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + WDSL_ICONS[icon] + '"/></svg>';
  copy.append(wdNode('strong', 'dcard-title', title), wdNode('span', 'dcard-line is-full', text));
  face.append(art, copy); card.appendChild(face);
  return card;
}
function wdslTierLimits(index) {
  var list = wdNode('dl', 'tier-limits');
  [['Battle.net', 1], ['ShieldBattery', 2]].forEach(function(entry) {
    var row = wdNode('div'); row.append(wdNode('dt', '', entry[0]), wdNode('dd', '', wdslTierRange(index, entry[1]))); list.appendChild(row);
  });
  return list;
}
function wdslRules(part) {
  var dialog = wdNode('dialog', 'wd-notice rule-window'), sheet = wdNode('div', 'notice-card rule-sheet'), head = wdNode('div', 'rule-head'), icon = document.createElement('img');
  var close = wdslButton('✕', 'profile-close', function() { dialog.close(); }), title = wdNode('h2', '', 'League rules');
  icon.src = 'images/wdsl.webp'; icon.alt = ''; title.id = 'rule-title'; close.setAttribute('aria-label', 'Close');
  dialog.setAttribute('aria-labelledby', 'rule-title');
  var words = wdNode('div'); words.append(title, wdNode('p', '', 'WD Star League'));
  head.append(icon, words);

  var tiers = wdNode('section', 'rule-panel'), ladder = wdNode('ol', 'tier-ladder');
  tiers.append(wdNode('h3', '', 'Five dragon tiers'), wdNode('p', '', 'Your MMR decides your tier. Battle.net and ShieldBattery count differently, so each has its own limits. An admin checks the tier before the draw and can correct it.'));
  WDSL_TIERS.forEach(function(tier, index) {
    var step = wdNode('li');
    step.append(wdslTierSign(tier[0]), wdNode('strong', '', tier[3]), wdslTierLimits(index));
    ladder.appendChild(step);
  });
  tiers.appendChild(ladder);

  var deck = wdNode('div', 'deck rule-deck');
  deck.append(
    wdslRuleCard('violet', 'draw', 'Points phase', 'Everybody plays 3 matches, or 2 with fewer than 8 players. Your first opponent has your tier. After that you meet players with similar points.'),
    wdslRuleCard('gold', 'cup', 'The best go on', 'The best 8 reach the quarterfinals. With fewer than 12 players, the best 4 reach the semifinals. The upper half of the table is drawn against the lower half.'),
    wdslRuleCard('loss', 'move', 'Best of 3, then 5', 'Semifinals and final are best of 5, all other matches best of 3. The semifinal losers play for third place.'),
    wdslRuleCard('blue', 'day', 'Match day', 'Agree on a day with your opponent. Enter it on the match card, or write it on our Discord. You can move it two times.'),
    wdslRuleCard('violet', 'place', 'Battle.net or ShieldBattery', 'The two players decide together where they play.'),
    wdslRuleCard('gold', 'manners', 'Good manners', 'Be friendly and fair, win or lose. No insults.'),
    wdslRuleCard('loss', 'fair', 'No cheating', 'No hacks and no programs that help you in the game.'),
    wdslRuleCard('win', 'replay', 'Score with replays', 'After the match, enter the score on the match card and add the replays. An admin confirms it.'));

  var points = wdNode('section', 'rule-panel'), list = wdNode('ul', 'point-list');
  points.id = 'rule-points';
  points.append(wdNode('h3', '', 'League points'), wdNode('p', '', 'With the same points, more wins are ahead, then the better game score, then the stronger opponents. With an odd number of players, one player has a free round and gets 3 points.'));
  [['Match won', WDSL_POINTS.win], ['Match lost', WDSL_POINTS.loss], ['Did not show up', WDSL_POINTS.noShow, 'penalty'], ['Win against a higher tier', WDSL_POINTS.upset, 'for each tier, up to 3 points a season'], ['Loss against a lower tier', -WDSL_POINTS.upset, 'for each tier, up to 2 points a season'], ['1st place', WDSL_POINTS.places[0]], ['2nd place', WDSL_POINTS.places[1]], ['3rd place', WDSL_POINTS.places[2]]].forEach(function(entry) {
    var item = wdNode('li');
    item.append(wdNode('b', entry[1] < 0 ? 'is-minus' : '', entry[1] < 0 ? '−' + -entry[1] : '+' + entry[1]), wdNode('strong', '', entry[0]));
    if (entry[2]) item.appendChild(wdNode('span', '', entry[2]));
    list.appendChild(item);
  });
  points.appendChild(list);

  var body = wdNode('div', 'rule-body');
  body.append(tiers, deck, points);
  sheet.append(close, head, body); dialog.appendChild(sheet); document.body.appendChild(dialog);
  dialog.addEventListener('keydown', function(event) { event.stopPropagation(); });
  dialog.addEventListener('click', function(event) { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', function() { dialog.remove(); });
  dialog.showModal();
  if (part === 'points') body.scrollTop = points.offsetTop - body.offsetTop;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    sheet.animate([{ transform: 'perspective(1600px) rotateY(-80deg)' }, { transform: 'perspective(1600px) rotateY(0deg)' }], { duration: 340, easing: 'cubic-bezier(.15,.75,.25,1)' });
  }
}

// ---- Who may do what on a match card ----
function wdslMatchKey(season, roundIndex, matchIndex) { return season.id + '-' + roundIndex + '-' + matchIndex; }
// Members: only their own matches. Guests with a login: matches with a guest.
function wdslMine(season, match) {
  if (!currentUser) return false;
  var member = wdAccountMember(currentUser), sides = [wdslPlayer(season, match.a), wdslPlayer(season, match.b)];
  return sides.some(function(player) { return member ? player.memberId === member.id : !player.memberId; });
}

// ---- Match days ----
function wdslDay(key) { return wdsl.dates && wdsl.dates[key] || null; }
function wdslWhen(plan) {
  var date = parseClanDate(plan.date), dual = wdMatchDualTime(plan.date, plan.time, plan.tz);
  return { day: date ? date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long' }) : plan.date, time: dual ? dual.combined : plan.time + ' ' + plan.tz, local: dual ? wdLocalTime(dual.instant) : '', instant: dual ? dual.instant : 0 };
}
function wdslDayLine(season, match, key) {
  var plan = wdslDay(key), box = wdNode('div', 'duel-day'), staff = wdslStaff();
  if (plan) {
    var when = wdslWhen(plan);
    box.append(wdNode('strong', '', when.day), wdNode('span', '', when.time));
    if (when.local) { var own = wdNode('span'); own.append(wdNode('span', '', 'Your time'), ' ', wdNode('span', '', when.local)); box.appendChild(own); }
    if (plan.moves) box.appendChild(wdNode('span', 'duel-moves', 'Moved ' + plan.moves + ' of ' + WDSL_MOVES + ' times'));
  } else box.appendChild(wdNode('span', '', 'No match day yet'));
  var writer = staff || wdslMine(season, match) && isClanWriter(currentReplayUser());
  if (writer && (staff || !plan || plan.moves < WDSL_MOVES)) box.appendChild(wdslButton(plan ? 'Change day' : 'Enter match day', 'league-button', function() { wdslDayDialog(season, match, key); }));
  return box;
}
function wdslDialog(titleText, season, match) {
  var dialog = wdNode('dialog', 'wd-notice'), card = wdNode('div', 'notice-card score-card'), title = wdNode('h3', '', titleText), names = wdNode('p', 'score-names');
  title.id = 'score-title'; dialog.setAttribute('aria-labelledby', 'score-title');
  names.append(wdNode('strong', 'live-name', wdslPlayer(season, match.a).name), ' ', wdNode('span', '', 'vs'), ' ', wdNode('strong', 'live-name', wdslPlayer(season, match.b).name));
  card.append(title, names); dialog.appendChild(card); document.body.appendChild(dialog);
  dialog.addEventListener('keydown', function(event) { event.stopPropagation(); });
  dialog.addEventListener('close', function() { dialog.remove(); });
  return { dialog: dialog, card: card };
}
function wdslDayDialog(season, match, key) {
  var plan = wdslDay(key), staff = wdslStaff(), made = wdslDialog(plan ? 'Change match day' : 'Enter match day', season, match), form = wdNode('form', 'wd-form day-form'), fields = wdNode('div', 'wd-fields'), inputs = {};
  function field(name, label, input, value) {
    var cell = wdNode('div', name === 'date' ? 'is-full' : ''), text = wdNode('label', '', label);
    input.id = 'wdsl-day-' + name; text.htmlFor = input.id; input.required = true; input.value = value; inputs[name] = input;
    cell.append(text, input); fields.appendChild(cell);
  }
  var date = document.createElement('input'), time = document.createElement('input'), zone = document.createElement('select');
  date.type = 'date'; time.type = 'time';
  zone.append(new Option('CET', 'CET'), new Option('EST', 'EST'));
  field('date', 'Date', date, plan ? plan.date : ''); field('time', 'Time', time, plan ? plan.time : ''); field('tz', 'Time zone', zone, plan ? plan.tz : 'CET');
  var hint = wdNode('p', 'wd-form-hint'), actions = wdNode('div', 'notice-actions'), save = wdNode('button', 'winter-primary', 'Save match day');
  hint.setAttribute('role', 'status');
  function preview() {
    var result = date.value && time.value ? wdResolveMatchTime(date.value, time.value, zone.value) : null;
    hint.textContent = result ? result.error || result.combined : !plan ? 'Agree on the day with your opponent first.' : staff ? 'You are an admin: this does not count as a change.' : plan.moves ? 'This is the last change.' : 'You can change the day two times.';
    return result;
  }
  form.addEventListener('input', preview); preview();
  save.type = 'submit';
  actions.append(save, wdslButton('Cancel', 'league-button', function() { made.dialog.close(); }));
  if (plan && staff) actions.append(wdslButton('Delete day', 'league-button is-danger', function() { made.dialog.close(); wdslDb('wdsl_dates').doc(key).delete().catch(wdslError); }));
  form.append(fields, hint, actions); made.card.appendChild(form);
  form.onsubmit = function(event) {
    event.preventDefault();
    var result = preview();
    if (!result || result.error) return;
    if (plan && plan.date === date.value && plan.time === time.value && plan.tz === zone.value) { made.dialog.close(); return; }
    save.disabled = true;
    wdslDb('wdsl_dates').doc(key).set({ season: season.id, date: date.value, time: time.value, tz: zone.value, moves: plan ? plan.moves + (staff ? 0 : 1) : 0, uid: firebase.auth().currentUser.uid, updatedAt: firebase.firestore.FieldValue.serverTimestamp() })
      .then(function() { made.dialog.close(); alert('Match day saved.'); }, function(error) { save.disabled = false; wdslError(error); });
  };
  made.dialog.showModal();
}
function wdslDropDays(season, roundIndex) {
  Object.keys(wdsl.dates || {}).forEach(function(key) { if (key.indexOf(season.id + '-' + roundIndex + '-') === 0) wdslDb('wdsl_dates').doc(key).delete().catch(function() {}); });
}

// ---- Replays ----
// Players send them with the score; they wait in wdsl_reports until an admin
// confirms. Then they move to the replay archive and are linked to the match.
var WDSL_REPLAY_FILES = 5, WDSL_REPLAY_BYTES = 900 * 1024;
function wdslReplayPicker(required) {
  var box = wdNode('div', 'replay-pick'), input = document.createElement('input'), label = wdNode('label', '', required ? 'Replays' : 'Replays (optional)'), list = wdNode('p', 'wd-form-hint'), files = [];
  input.type = 'file'; input.multiple = true; input.accept = '.rep,.zip'; input.id = 'score-replays'; label.htmlFor = input.id; list.setAttribute('role', 'status');
  var note = 'Add the .rep files of all games, up to 5 files.';
  list.textContent = note;
  input.onchange = function() {
    var chosen = Array.from(input.files), size = chosen.reduce(function(sum, file) { return sum + file.size; }, 0);
    var problem = !chosen.length ? note : chosen.some(function(file) { return !/\.(rep|zip)$/i.test(file.name) || !file.size; }) ? 'Only .rep and .zip files are possible.' : chosen.length > WDSL_REPLAY_FILES ? 'Choose 5 files at most.' : size > WDSL_REPLAY_BYTES ? 'The files are too large. Together they can have 900 KB.' : '';
    files = problem ? [] : chosen;
    if (problem) { input.value = ''; list.className = 'wd-form-hint'; list.textContent = problem; }
    else { list.className = 'wd-form-hint live-name'; list.textContent = files.map(function(file) { return file.name; }).join(', '); }
    box.dispatchEvent(new Event('ready'));
  };
  box.append(label, input, list);
  return { node: box, files: function() { return files; } };
}
function wdslPackReplays(files) {
  return Promise.all(files.map(function(file) {
    return file.arrayBuffer().then(function(data) { return { name: file.name.slice(0, 120), data: firebase.firestore.Blob.fromUint8Array(new Uint8Array(data)) }; });
  }));
}
async function wdslPublishReplays(season, roundIndex, matchIndex, files) {
  var round = season.rounds[roundIndex], match = round.matches[matchIndex], a = wdslPlayer(season, match.a).name, b = wdslPlayer(season, match.b).name;
  var before = match.replays || 0, title = 'WDSL season ' + season.number + ', ' + (match.third ? 'Match for third place' : wdslRoundName(round));
  for (var index = 0; index < files.length; index++) {
    await publishReplayToFirestore(files[index], { title: title + ', game ' + (before + index + 1), players: a + ' vs ' + b, map: 'Unknown', mode: '1v1', matchId: wdslMatchKey(season, roundIndex, matchIndex), matchTitle: a + ' vs ' + b });
  }
}
// Saves replays first, so that a confirmed score never points to missing files.
function wdslFinish(season, roundIndex, matchIndex, result, files) {
  return wdslPublishReplays(season, roundIndex, matchIndex, files).then(function() {
    var fresh = wdsl.seasons.find(function(entry) { return entry.id === season.id; }) || season;
    return wdslSetResult(fresh, roundIndex, matchIndex, result, files.length);
  }).then(function() { wdslDropReports(wdslMatchKey(season, roundIndex, matchIndex)); }, wdslError);
}
function wdslReportFiles(report) {
  return (report.replays || []).map(function(entry) { return new File([entry.data.toUint8Array()], entry.name); });
}

// ---- Overview: WD Star League ----
function wdslOverview() {
  var box = document.getElementById('ov-wdsl');
  if (!box) return;
  var season = wdsl.seasons[0];
  box.hidden = !season || season.status !== 'signup' && season.status !== 'running';
  if (box.hidden) { box.replaceChildren(); return; }
  var card = wdNode('div', 'ov-league'), icon = document.createElement('img'), copy = wdNode('div', 'ov-league-copy'), actions = wdNode('div', 'ov-league-actions'), open = season.status === 'signup';
  icon.src = 'images/wdsl.webp'; icon.alt = '';
  copy.append(wdNode('h2', '', 'WD Star League season ' + season.number));
  if (open) {
    copy.append(wdNode('p', 'ov-league-state', 'Registration is open'), wdNode('p', '', 'Our own 1v1 tournament for all levels. Members and guests can play.'));
    if (season.players.length) copy.append(wdNode('p', 'ov-league-count', season.players.length === 1 ? '1 player' : season.players.length + ' players'));
  } else {
    var index = season.rounds.length - 1, round = season.rounds[index], left = round.matches.filter(function(match) { return !match.w; }).length;
    copy.append(wdNode('p', 'ov-league-state', 'The tournament is running'));
    var line = wdNode('p'); line.append(wdNode('strong', '', wdslRoundName(round)), ', ', wdNode('span', '', left ? left + (left === 1 ? ' match open' : ' matches open') : 'finished')); copy.appendChild(line);
    var next = round.matches.map(function(match, number) { return { match: match, plan: wdslDay(wdslMatchKey(season, index, number)) }; }).filter(function(entry) { return entry.plan && !entry.match.w; })
      .map(function(entry) { entry.when = wdslWhen(entry.plan); return entry; }).sort(function(a, b) { return a.when.instant - b.when.instant; }).slice(0, 3);
    if (next.length) {
      var list = wdNode('ul', 'ov-league-days');
      next.forEach(function(entry) {
        var item = wdNode('li');
        item.append(wdNode('strong', 'live-name', wdslPlayer(season, entry.match.a).name + ' vs ' + wdslPlayer(season, entry.match.b).name), wdNode('span', '', entry.when.day), wdNode('span', '', entry.when.time));
        list.appendChild(item);
      });
      copy.appendChild(list);
    }
  }
  actions.append(wdslButton(open ? 'Register now' : 'Show the tournament', 'winter-primary', function() {
    wdsl.shown = season.id; switchTab('wdsl'); wdslShow();
    if (open) document.getElementById('wdsl-signup').scrollIntoView({ block: 'start' });
  }), wdslButton('League rules', 'league-button', function() { wdslRules(); }));
  card.append(icon, copy, actions); box.replaceChildren(card);
}

// ---- Overview: BWCL table ----
// Shows the current season as soon as its clans are entered, before that the last final table.
function wdOverviewLeague() {
  var box = document.getElementById('overview-bwcl');
  if (!box) return;
  var seasons = wdBwclSeasons(), entered = function(season) { return season.divisions.some(function(division) { return division.teams.length > 1; }); };
  var season = entered(seasons[0]) ? seasons[0] : seasons.find(entered) || seasons[0], current = season === seasons[0], nodes = [];
  document.getElementById('ov-bwcl-h').textContent = 'BWCL season ' + season.season;
  nodes.push(wdNode('p', 'ov-meta', current ? 'Current standings' : 'Final standings'));
  season.divisions.forEach(function(division) {
    var teams = wdBwclTeams(division), started = teams.some(function(team) { return typeof team.points === 'number' && team.points !== 0; });
    if (!current && division.teams.length < 2) return;
    nodes.push(wdNode('h3', '', 'Division ' + division.name));
    nodes.push(wdTable(['Place', 'Clan', 'Points'], teams.map(function(team, index) {
      var own = wdBwclOwn(team.name), squad = own && team.name.match(/[\s-]([abc])$/i), name = wdNode('span', 'table-name');
      name.append(wdTeamLogo({ name: team.name, logo: squad ? WD_SQUAD_LOGOS['WD-' + squad[1].toUpperCase()] : own ? 'images/crest.png' : wdClanLogoPath(team.name) }), wdNode('strong', 'live-name', team.name));
      var points = typeof team.points === 'number';
      return { own: own, cells: [started && points ? String(index + 1) : '–', name, wdNode('strong', '', points ? String(team.points).replace('-', '−') : '–')] };
    }), 'bwcl-table'));
  });
  if (!current) nodes.push(wdNode('p', 'ov-meta', 'Next: season ' + seasons[0].season + ' in ' + seasons[0].divisions.map(function(division) { return 'Division\u00a0' + division.name; }).join(' and ') + '.'));
  box.replaceChildren.apply(box, nodes);
}
if (window.wdBwclSeasons) wdOverviewLeague();
