// White Dragon StarCraft League: rules window, match days, replays, league points.
// Overview: the league box and the BWCL table.
// Firestore: wdsl_dates (public, written by clan members and admins).

// ---- League points ----
// One place for the numbers: the rules window and the table both read them.
// The bonus stays at 2 a season on purpose: a win is worth 2 points more than a loss,
// so the player with more wins is always ahead in the qualifying round.
var WDSL_POINTS = { win: 3, loss: 1, noShow: -3, noShowGame: -1, free: 3, upset: 1, upsetMax: 2, places: [30, 20, 10] };
var WDSL_MOVES = 2;
function wdslPersonKey(player) { return player.memberId ? 'm:' + player.memberId : 'n:' + wdslPlain(player.name); }
function wdslSeasonPoints(season) {
  var rows = season.players.map(function(player) { return { player: player, key: wdslPersonKey(player), wins: 0, losses: 0, upsets: 0, games: 0, rivals: [], strength: 0, place: 0, points: 0, log: [] }; });
  var row = function(id) { return rows.find(function(entry) { return entry.player.id === id; }); };
  // The log keeps every change: which round, which match, how many points and why.
  var give = function(entry, round, match, value, why) { entry.points += value; entry.log.push({ round: round, match: match, value: value, why: why || '' }); };
  season.rounds.forEach(function(round, roundIndex) {
    (round.free || []).forEach(function(id, game) { if (row(id)) give(row(id), roundIndex, -1 - game, WDSL_POINTS.free); });
    round.matches.forEach(function(match, matchIndex) {
      var winner = match.w && row(match.w), loser = match.w && row(wdslLoser(match));
      if (!winner || !loser) return;
      winner.wins++; loser.losses++;
      winner.rivals.push(loser); loser.rivals.push(winner);
      if (match.noShow) { give(winner, roundIndex, matchIndex, WDSL_POINTS.win); give(loser, roundIndex, matchIndex, round.league ? WDSL_POINTS.noShowGame : WDSL_POINTS.noShow, 'Did not show up'); return; }
      winner.games += Math.abs(match.sa - match.sb); loser.games -= Math.abs(match.sa - match.sb);
      // The lower tier wins: one more point for each tier between the players, with a limit per season.
      var tiers = Math.max(0, wdslTierIndex(winner.player) - wdslTierIndex(loser.player)) * WDSL_POINTS.upset, up = Math.min(tiers, WDSL_POINTS.upsetMax - winner.upsets);
      winner.upsets += up;
      give(winner, roundIndex, matchIndex, WDSL_POINTS.win + up, up ? 'Win against a higher tier' : '');
      give(loser, roundIndex, matchIndex, WDSL_POINTS.loss);
    });
  });
  if (season.status === 'finished') {
    var last = season.rounds[season.rounds.length - 1], final = last.matches[0], third = last.matches[1];
    [final.w, wdslLoser(final), third && third.w].forEach(function(id, index) { var entry = id && row(id); if (entry) { entry.place = index + 1; give(entry, season.rounds.length - 1, 'place', WDSL_POINTS.places[index]); } });
  }
  rows.forEach(function(entry) { entry.strength = entry.rivals.reduce(function(sum, rival) { return sum + rival.points; }, 0); });
  return wdslSortPoints(rows, true);
}
// In a finished season the first three places are on top. The table of all seasons counts only points.
function wdslSortPoints(rows, byPlace) {
  var place = function(row) { return row.place || 9; };
  return rows.sort(function(a, b) { return byPlace && place(a) - place(b) || b.points - a.points || place(a) - place(b) || b.wins - a.wins || (b.games || 0) - (a.games || 0) || (b.strength || 0) - (a.strength || 0) || a.losses - b.losses || a.player.name.localeCompare(b.player.name); });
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
  box.appendChild(wdNode('p', 'points-limit', 'All points of the season, also from the knockout rounds. This table is only for the ranking.'));
  box.appendChild(wdTable(['Place', 'Player', 'Won', 'Lost', 'Points'], rows.map(function(row, index) {
    var name = wdNode('span', 'table-name');
    name.append(wdslTierMark(row.player), wdslWho(row.player, several && wdslAllTime ? null : function() { wdslPlayerWindow(season, row.player.id); }));
    return { cells: [String(index + 1), name, String(row.wins), String(row.losses), wdNode('strong', '', String(row.points).replace('-', '−'))] };
  }), 'points-table'));
  return box;
}
// ---- Weekly points ----
// Only the qualifying weeks count here: this table decides who plays the knockout rounds.
function wdslWeeklyRows(season) {
  var weeks = season.rounds.filter(function(round) { return round.league; }), rows = wdslSeasonPoints(Object.assign({}, season, { status: 'running', rounds: weeks }));
  rows.forEach(function(row) { row.weeks = weeks.map(function(round, index) { return row.log.reduce(function(sum, entry) { return entry.round === index ? sum + entry.value : sum; }, 0); }); });
  return rows;
}
function wdslSigned(value) { return value > 0 ? '+' + value : String(value).replace('-', '−'); }
// Points of one player in one match. The sums stay as long as the season does not change.
var wdslRowCache = new WeakMap();
function wdslRowsOf(season) {
  if (!wdslRowCache.has(season)) wdslRowCache.set(season, wdslSeasonPoints(season));
  return wdslRowCache.get(season);
}
function wdslMatchPoints(season, roundIndex, matchIndex, id) {
  var row = wdslRowsOf(season).find(function(entry) { return entry.player.id === id; });
  return row && row.log.find(function(entry) { return entry.round === roundIndex && entry.match === matchIndex; });
}
function wdslPointsMark(entry) {
  var mark = wdNode('b', 'match-points' + (entry.value < 0 ? ' is-minus' : entry.value > 1 ? ' is-plus' : ''), wdslSigned(entry.value));
  mark.title = entry.why || 'Points of this match';
  return mark;
}
// ---- One player: all matches of the season with the points ----
function wdslPlayerWindow(season, id) {
  var dialog = wdNode('dialog', 'wd-notice player-window'), sheet = wdNode('div', 'notice-card player-sheet'), body = wdNode('div', 'player-body');
  var close = wdslButton('✕', 'profile-close', function() { dialog.close(); }); close.setAttribute('aria-label', 'Close');
  dialog.setAttribute('aria-labelledby', 'player-title');
  function show(id) {
    var rows = wdslRowsOf(season), place = rows.findIndex(function(row) { return row.player.id === id; }), row = rows[place], player = row.player;
    var head = wdNode('div', 'player-head'), words = wdNode('div'), title = wdNode('h3', 'live-name', player.name), line = wdNode('p', 'player-line'), facts = wdNode('dl', 'player-facts');
    title.id = 'player-title';
    line.append(wdslRaceMark(player), wdNode('span', '', wdCardRace(player.race)[1]), wdslFlag(player), wdNode('span', '', wdslTierName(wdslTier(player))));
    words.append(title, line); head.append(wdslTierMark(player), words);
    [['Place', place + 1], ['Points', String(row.points).replace('-', '−')], ['Won', row.wins], ['Lost', row.losses]].forEach(function(entry) {
      var fact = wdNode('div'); fact.append(wdNode('dt', '', entry[0]), wdNode('dd', '', String(entry[1]))); facts.appendChild(fact);
    });
    var contact = season.status !== 'finished' && wdslContact(season, player), parts = contact ? [head, contact, facts] : [head, facts];
    season.rounds.map(function(round, index) { return index; }).reverse().forEach(function(index) {
      var round = season.rounds[index], log = row.log.filter(function(entry) { return entry.round === index; }), list = wdNode('ol', 'player-games'), sum = log.reduce(function(total, entry) { return total + entry.value; }, 0);
      function add(name, result, tone, entry) {
        var item = wdNode('li'), score = wdNode('span', 'player-result ' + tone); score.append.apply(score, result);
        item.append(name, score, entry ? wdslPointsMark(entry) : wdNode('span', 'match-points', '–'));
        if (entry && entry.why) item.appendChild(wdNode('span', 'player-why', entry.why));
        list.appendChild(item);
      }
      round.matches.forEach(function(match, number) {
        if (match.a !== id && match.b !== id) return;
        var first = match.a === id, rival = wdslPlayer(season, first ? match.b : match.a), entry = log.find(function(item) { return item.match === number; });
        var score = match.noShow ? 'w/o' : first ? match.sa + ' – ' + match.sb : match.sb + ' – ' + match.sa;
        add(wdslWho(rival, function() { show(rival.id); }), match.w ? [wdNode('span', '', match.w === id ? 'Won' : 'Lost'), ' ', wdNode('span', '', score)] : [wdNode('span', '', 'open')], match.w ? match.w === id ? 'is-won' : 'is-lost' : '', entry);
      });
      log.forEach(function(entry) {
        if (entry.match < 0) add(wdNode('span', '', 'Free game'), [], '', entry);
        if (entry.match === 'place') add(wdNode('strong', '', ['1st place', '2nd place', '3rd place'][row.place - 1]), [], '', entry);
      });
      if (!list.childNodes.length) return;
      var top = wdNode('div', 'player-round'); top.append(wdNode('h4', '', wdslRoundName(round)), wdNode('span', '', wdslSigned(sum) + (Math.abs(sum) === 1 ? ' point' : ' points')));
      parts.push(top, list);
    });
    body.replaceChildren.apply(body, parts); body.scrollTop = 0;
  }
  show(id);
  sheet.append(close, body); dialog.appendChild(sheet); document.body.appendChild(dialog);
  dialog.addEventListener('keydown', function(event) { event.stopPropagation(); });
  dialog.addEventListener('click', function(event) { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', function() { dialog.remove(); });
  dialog.showModal();
}
function wdslWeeklyTable(season) {
  var box = wdNode('section', 'wdsl-points'), rows = wdslWeeklyRows(season), limit = wdslGoOn(season.players.length), titles = ['Place', 'Player', 'Won'], minus = function(value) { return String(value).replace('-', '−'); };
  var weeks = season.rounds.filter(function(round) { return round.league; }), over = weeks.length === WDSL_WEEKS && weeks.every(wdslDone), head = wdslHead('Qualifying standings');
  head.appendChild(wdslButton('How points work', 'ov-link', function() { wdslRules('points'); }));
  box.append(head, wdNode('p', 'points-limit', 'The best ' + limit + ' reach the ' + { 4: 'semifinals.', 8: 'quarterfinals.', 16: 'Round of 16.' }[limit]), wdNode('p', 'points-hint', 'Choose a player to see all matches and points.'));
  for (var week = 1; week <= WDSL_WEEKS; week++) titles.push('Week ' + week);
  box.appendChild(wdTable(titles.concat('Total'), rows.map(function(row, index) {
    var name = wdNode('span', 'table-name'), cells = [String(index + 1), name, String(row.wins)];
    name.append(wdslTierMark(row.player), wdslWho(row.player, function() { wdslPlayerWindow(season, row.player.id); }));
    for (var week = 0; week < WDSL_WEEKS; week++) cells.push(week < row.weeks.length ? wdslSigned(row.weeks[week]) : '–');
    return { goes: index < limit && rows[0].wins > 0, out: over && index >= limit, cells: cells.concat(wdNode('strong', '', minus(row.points))) };
  }), 'points-table weekly-table'));
  return box;
}
function wdTable(titles, rows, className) {
  var table = wdNode('table', 'wd-table ' + className), head = wdNode('tr'), body = wdNode('tbody'), top = wdNode('thead');
  titles.forEach(function(title) { var cell = wdNode('th', '', title); cell.scope = 'col'; head.appendChild(cell); });
  rows.forEach(function(row) {
    var line = wdNode('tr', row.own ? 'is-own' : row.goes ? 'goes-on' : row.out ? 'is-out' : '');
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
  until: 'M7 3h10M7 21h10M8 3v4l4 5 4-5V3M8 21v-4l4-5 4 5v4',
  map: 'M3 6l6-2.500 6 2.500 6-2.500v14L15 20l-6-2.500L3 20zM9 3.500v14M15 6v14',
  race: 'M6 21V3M6 4h12l-3 4 3 4H6',
  plug: 'M9 3v5M15 3v5M6.500 8h11v3a5.500 5.500 0 0 1-11 0zM12 16.500V21',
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
// ---- Contact: league admins and Discord ----
// Change the invitation or the admins only here.
var WDSL_DISCORD = 'https://discord.gg/tcBZYtGJeu';
var WDSL_ADMINS = [['Cheesecake[WD]', 'https://discord.com/users/492046348946898946'], ['z’DAwgZ[WD]', 'https://discord.com/users/1363731179454468136']];
function wdslOutLink(text, href, className) {
  var link = wdNode('a', className, text); link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer';
  return link;
}
function wdslContactLine() {
  var line = wdNode('div', 'wdsl-ask'), admins = wdNode('span', 'wdsl-ask-admins');
  WDSL_ADMINS.forEach(function(admin) { admins.appendChild(wdslOutLink(admin[0], admin[1], 'live-name')); });
  line.append(wdNode('span', '', 'Questions? Write to a league admin on Discord:'), admins);
  return line;
}
function wdslRules(part) {
  var dialog = wdNode('dialog', 'wd-notice rule-window'), sheet = wdNode('div', 'notice-card rule-sheet'), head = wdNode('div', 'rule-head'), icon = document.createElement('img');
  var close = wdslButton('✕', 'profile-close', function() { dialog.close(); }), title = wdNode('h2', '', 'League rules');
  icon.src = 'images/wdsl-logo.webp'; icon.alt = ''; title.id = 'rule-title'; close.setAttribute('aria-label', 'Close');
  dialog.setAttribute('aria-labelledby', 'rule-title');
  var words = wdNode('div'); words.append(title, wdNode('p', '', 'White Dragon StarCraft League'));
  head.append(icon, words);

  var tiers = wdNode('section', 'rule-panel'), ladder = wdNode('ol', 'tier-ladder');
  tiers.append(wdNode('h3', '', 'Five tiers'), wdNode('p', '', 'Your MMR decides your tier. Battle.net and ShieldBattery count differently, so each has its own limits. An admin checks the tier before the draw and can correct it.'));
  WDSL_TIERS.forEach(function(tier, index) {
    var step = wdNode('li');
    step.append(wdslTierSign(tier[0]), wdNode('strong', '', tier[3]), wdslTierLimits(index));
    ladder.appendChild(step);
  });
  tiers.appendChild(ladder);

  var course = wdNode('section', 'rule-panel'), way = wdNode('ol', 'course');
  course.append(wdNode('h3', '', 'How a season runs'), way);
  [['Registration', '', 'Members and guests can play. Guests need no account, they get a code for the guest login. An admin checks the Discord name and the rating of every player.'],
    ['Qualifying round', 'Best of 1', '3 weeks with 5 games each. Everybody plays, nobody is out. The points decide who goes on.'],
    ['Round of 16 and quarterfinals', 'Best of 3', 'From here on: if you lose, you are out.'],
    ['Semifinals', 'Best of 5', 'The two losers play for third place, best of 3.'],
    ['Final', 'Best of 5', 'The winner is the champion of the season.']].forEach(function(entry) {
    var step = wdNode('li'); step.appendChild(wdNode('strong', '', entry[0]));
    if (entry[1]) step.appendChild(wdNode('b', '', entry[1]));
    step.appendChild(wdNode('span', '', entry[2])); way.appendChild(step);
  });
  course.append(wdTable(['Players', 'Go on', 'Next round'], [
    { cells: ['4 to 11', 'the best 4', 'Semifinals'] }, { cells: ['12 to 23', 'the best 8', 'Quarterfinals'] }, { cells: ['24 to 64', 'the best 16', 'Round of 16'] }
  ].map(function(row) { return { cells: row.cells.map(function(text) { return wdNode('span', '', text); }) }; }), 'go-table'),
    wdNode('p', 'wd-form-hint', 'With fewer than 9 players there are 2 to 4 games a week.'));

  var deck = wdNode('div', 'deck rule-deck');
  deck.append(
    wdslRuleCard('violet', 'draw', 'Your opponents', 'Week 1: your own tier first. Week 2 and 3: players with similar points, if possible not more than 2 tiers above or below you. First knockout round: the upper half of the table against the lower half. After that the draw is random.'),
    wdslRuleCard('blue', 'day', 'Match day', 'You find your opponent on the WDSL Discord. You agree on a day and enter it on this website in your own time zone. You can move it two times.'),
    wdslRuleCard('gold', 'until', 'Deadline', 'The admins set the last day of the registration, the 3 qualifying weeks and a deadline for each knockout round. An admin decides games that are not played in time.'),
    wdslRuleCard('win', 'map', 'Maps', 'Qualifying round: the admins choose the maps of each week. Knockout rounds: you agree on the first map, then the loser chooses the next one.'),
    wdslRuleCard('violet', 'race', 'Your race', 'You play the whole season with the race of your registration.'),
    wdslRuleCard('win', 'replay', 'Score and replays', 'One of you enters the score and adds the replay of every game. It counts at once. The league admins check the scores. Is one wrong? Write to a league admin.'),
    wdslRuleCard('loss', 'move', 'Late or not there', 'After 15 minutes your opponent wins. You lose 1 point for each qualifying game, or 3 points in the knockout rounds.'),
    wdslRuleCard('blue', 'plug', 'Connection lost', 'In the first 2 minutes you start the game again. After that, the player who disconnected loses.'),
    wdslRuleCard('gold', 'cup', 'Same points', 'More wins are ahead, then the better game score, then the stronger opponents.'),
    wdslRuleCard('violet', 'place', 'Battle.net or ShieldBattery', 'The two players decide together where they play.'),
    wdslRuleCard('blue', 'manners', 'Good manners', 'Be friendly and fair, win or lose. No insults.'),
    wdslRuleCard('loss', 'fair', 'No cheating', 'No hacks and no programs that help you in the game. Cheaters are out at once and banned from the next season.'));

  var points = wdNode('section', 'rule-panel'), list = wdNode('ul', 'point-list');
  points.id = 'rule-points';
  points.append(wdNode('h3', '', 'League points'), wdNode('p', '', 'The points of the qualifying round decide who goes on. In the knockout rounds only the match counts: the winner goes on. The points of these rounds are only for the league table. With an odd number of players one player has a free game and gets 3 points.'));
  [['Game or match won', WDSL_POINTS.win], ['Game or match lost', WDSL_POINTS.loss], ['Did not show up', WDSL_POINTS.noShow, '−1 for each qualifying game'], ['Win against a higher tier', WDSL_POINTS.upset, 'for each tier, up to 2 points a season'], ['1st place', WDSL_POINTS.places[0]], ['2nd place', WDSL_POINTS.places[1]], ['3rd place', WDSL_POINTS.places[2]]].forEach(function(entry) {
    var item = wdNode('li');
    item.append(wdNode('b', entry[1] < 0 ? 'is-minus' : '', entry[1] < 0 ? '−' + -entry[1] : '+' + entry[1]), wdNode('strong', '', entry[0]));
    if (entry[2]) item.appendChild(wdNode('span', '', entry[2]));
    list.appendChild(item);
  });
  points.appendChild(list);

  var body = wdNode('div', 'rule-body');
  var contact = wdNode('section', 'rule-panel rule-contact');
  contact.append(wdNode('h3', '', 'Questions and contact'), wdslContactLine(), wdslOutLink('Join the WDSL Discord', WDSL_DISCORD, 'league-button'));
  body.append(contact, course, tiers, deck, points);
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
// Players, also guests with their code: only their own matches.
function wdslMine(season, match) {
  var me = wdslMe(season);
  return Boolean(me && (match.a === me.id || match.b === me.id));
}

// ---- Match days ----
function wdslDay(key) { return wdsl.dates && wdsl.dates[key] || null; }
// The day on a card is the German day. Everybody in another time zone also sees their own day and time.
function wdslLocal(instant) {
  var clock = wdslZoneClock(instant, wdslOwnZone()), german = wdslZoneClock(instant, 'Europe/Berlin');
  if (clock.date === german.date && clock.time === german.time) return '';
  return parseClanDate(clock.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ', ' + clock.time;
}
function wdslWhen(plan) {
  var date = parseClanDate(plan.date), dual = wdMatchDualTime(plan.date, plan.time, plan.tz);
  return { day: date ? date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long' }) : plan.date, time: dual ? dual.combined : plan.time + ' ' + plan.tz, local: dual ? wdslLocal(dual.instant) : '', instant: dual ? dual.instant : 0 };
}
function wdslDayLine(season, match, key) {
  var plan = wdslDay(key), box = wdNode('div', 'duel-day'), staff = wdslStaff();
  if (plan) {
    var when = wdslWhen(plan);
    box.append(wdNode('strong', '', when.day), wdNode('span', '', when.time));
    if (when.local) { var own = wdNode('span'); own.append(wdNode('span', '', 'Your time'), ' ', wdNode('span', '', when.local)); box.appendChild(own); }
    if (plan.moves) box.appendChild(wdNode('span', 'duel-moves', 'Moved ' + plan.moves + ' of ' + WDSL_MOVES + ' times'));
  } else box.appendChild(wdNode('span', '', 'No match day yet'));
  var writer = staff || wdslMine(season, match);
  if (writer && (staff || !plan || plan.moves < WDSL_MOVES)) box.appendChild(wdslButton(plan ? 'Change day' : 'Enter match day', 'league-button', function() { wdslDayDialog(season, match, key); }));
  return box;
}
function wdslDialog(titleText, season, match) {
  var dialog = wdNode('dialog', 'wd-notice'), card = wdNode('div', 'notice-card score-card'), title = wdNode('h3', '', titleText), names = wdNode('p', 'score-names');
  title.id = 'score-title'; dialog.setAttribute('aria-labelledby', 'score-title');
  if (match) names.append(wdNode('strong', 'live-name', wdslPlayer(season, match.a).name), ' ', wdNode('span', '', 'vs'), ' ', wdNode('strong', 'live-name', wdslPlayer(season, match.b).name));
  card.append(title, names); dialog.appendChild(card); document.body.appendChild(dialog);
  dialog.addEventListener('keydown', function(event) { event.stopPropagation(); });
  dialog.addEventListener('close', function() { dialog.remove(); });
  return { dialog: dialog, card: card };
}
// Players enter the time in their own time zone. It is saved in German time, so everybody sees the same moment.
var WDSL_ZONES = [['Europe/Berlin', 'CET (Germany)'], ['America/New_York', 'EST (US East)'], ['America/Los_Angeles', 'PST (US West)'], ['Asia/Seoul', 'KST (Korea)']];
function wdslOwnZone() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin'; } catch (e) { return 'Europe/Berlin'; } }
function wdslZoneClock(instant, zone) {
  var parts = {};
  new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(instant)).forEach(function(part) { parts[part.type] = part.value; });
  return { date: parts.year + '-' + parts.month + '-' + parts.day, time: parts.hour + ':' + parts.minute };
}
function wdslZoneOffset(instant, zone) { var clock = wdslZoneClock(instant, zone); return Date.parse(clock.date + 'T' + clock.time + ':00Z') - Math.floor(instant / 60000) * 60000; }
function wdslZoneInstant(date, time, zone) {
  var wall = Date.parse(date + 'T' + time + ':00Z');
  if (isNaN(wall)) return null;
  // Two offsets are possible around a change of the clocks. One of them gives the same time back.
  var found = [wall - 864e5, wall + 864e5].map(function(near) { return wall - wdslZoneOffset(near, zone); }).find(function(instant) { var clock = wdslZoneClock(instant, zone); return clock.date === date && clock.time === time; });
  return found === undefined ? null : found;
}
function wdslZones() {
  var own = wdslOwnZone(), known = WDSL_ZONES.some(function(zone) { return zone[0] === own; });
  if (known) return WDSL_ZONES;
  var minutes = Math.round(wdslZoneOffset(Date.now(), own) / 60000), size = Math.abs(minutes), text = 'UTC' + (minutes < 0 ? '−' : '+') + Math.floor(size / 60) + (size % 60 ? ':' + String(size % 60).padStart(2, '0') : '');
  return [[own, 'Your time (' + own.split('/').pop().replace(/_/g, ' ') + ', ' + text + ')']].concat(WDSL_ZONES);
}
function wdslDayDialog(season, match, key) {
  var plan = wdslDay(key), staff = wdslStaff(), made = wdslDialog(plan ? 'Change match day' : 'Enter match day', season, match), form = wdNode('form', 'wd-form day-form'), fields = wdNode('div', 'wd-fields'), inputs = {};
  function field(name, label, input, value) {
    var cell = wdNode('div', name === 'tz' ? 'is-full' : ''), text = wdNode('label', '', label);
    input.id = 'wdsl-day-' + name; text.htmlFor = input.id; input.required = true; input.value = value; inputs[name] = input;
    cell.append(text, input); fields.appendChild(cell);
  }
  var date = document.createElement('input'), time = document.createElement('input'), zone = document.createElement('select');
  date.type = 'date'; time.type = 'time';
  wdslZones().forEach(function(entry) { zone.append(new Option(entry[1], entry[0])); });
  var home = wdslOwnZone(), saved = plan ? wdslWhen(plan).instant : 0, start = saved ? wdslZoneClock(saved, home) : plan;
  if (plan && !saved) home = plan.tz === 'EST' ? 'America/New_York' : 'Europe/Berlin';
  field('date', 'Date', date, start ? start.date : ''); field('time', 'Time', time, start ? start.time : ''); field('tz', 'Time zone', zone, home);
  var hint = wdNode('p', 'wd-form-hint'), actions = wdNode('div', 'notice-actions'), save = wdNode('button', 'winter-primary', 'Save match day');
  hint.setAttribute('role', 'status');
  function preview() {
    var result = null;
    if (date.value && time.value) {
      var instant = wdslZoneInstant(date.value, time.value, zone.value), clock = instant === null ? null : wdslZoneClock(instant, 'Europe/Berlin');
      result = clock ? wdResolveMatchTime(clock.date, clock.time, 'CET') : { error: 'This local time does not exist because the clocks move forward. Choose another time.' };
      result.clock = clock;
    }
    var round = season.rounds[key.split('-')[1]] || {};
    if (result && !result.error && !staff && round.until && result.clock.date > round.until) result = { error: 'This day is after the deadline.' };
    if (result && !result.error && !staff && round.from && result.clock.date < round.from) result = { error: 'This round has not started on that day.' };
    hint.textContent = result ? result.error || wdslDayText(result.clock.date) + ', ' + result.combined : !plan ? 'Agree on the day with your opponent first.' : staff ? 'You are an admin: this does not count as a change.' : plan.moves ? 'This is the last change.' : 'You can change the day two times.';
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
    if (plan && saved === result.instant) { made.dialog.close(); return; }
    save.disabled = true;
    var pen = wdslPen(season);
    pen.db.collection('wdsl_dates').doc(key).set({ season: season.id, date: result.clock.date, time: result.clock.time, tz: 'CET', moves: plan ? plan.moves + (staff ? 0 : 1) : 0, uid: pen.uid, updatedAt: firebase.firestore.FieldValue.serverTimestamp() })
      .then(function() { made.dialog.close(); alert('Match day saved.'); }, function(error) { save.disabled = false; wdslError(error); });
  };
  made.dialog.showModal();
}

// ---- Week or deadline of a round, and its maps, set by the admins ----
function wdslDayText(value) { var date = value && parseClanDate(value); return date ? date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long' }) : ''; }
function wdslUntil(round) {
  if (!wdslDayText(round.until)) return null;
  var line = wdNode('span', 'quali-until');
  if (wdslDayText(round.from)) line.append(wdNode('strong', '', wdslDayText(round.from)), ' ', wdNode('span', '', 'to'), ' ');
  else line.append(wdNode('span', '', 'Play until'), ' ');
  line.appendChild(wdNode('strong', '', wdslDayText(round.until)));
  return line;
}
function wdslAddDays(value, days) { var date = new Date(value + 'T12:00:00Z'); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); }
// Official maps of ShieldBattery (January 2027), without the money maps. Other names can be typed in.
var WDSL_MAPS = "Agamemnon 0.9|Agartha 1.1|Aiolos 1.1b|Allegro 1.1c|Anaconda 1.2|Andromeda 1.2|Anthem 0.910|Apocalypse 1.4|Apollon 0.4|Ascension 1.0|Atlantis|Attitude 2.1|Backrooms 1.1|Benzene 1.1|Blade 0.97|Blitz Y 1.1|Bluebastic Demon [BSL]|Blue Storm 1.3|Broken Circuit 1.0b|Butter 2.1c|Butter 2.2|Champion 2.0a|Circuit Breakers 1.6|Citadel 1.1|Colorless Fate 1.1|Colorless Fate 1.2|Colosseum 2.2|Colosseum SE 2.9|Corner Fast|Death Valley 1.0|Deja Vu SE 2.0|Destination 1.1|Dominator SE 2.0|Dragon's Lair 2.7b|Eclipse 1.3|Escalade 1.0|Exit Strategy 1.0|FallOut 0.2|Fantasia 1.3|Fighting Spirit 1.4|FS++|Gaia|Gemlong 1.0|Generator 1.0|Gladiator 1.1|GoldRush 1.11|GOOD NIGHT 1.31|Hannibal 1.1|Heartbreak Ridge 2.1|Heartbreak Ridge XL|High Noon 1.1|Hitchhiker 1.3|Holy World SE 2.0|Horizon Lunar Colony 1.1|Icarus 1.0|Iron Curtain 1.2|Jane Doe 1.2|Jungle Story 2|KICK BACK 1.3|Kiseyras 3.21|KnockOut 1.4|La Campanella 1.1|La Mancha 1.1|Laplace 1.0|Last Rites 1.05|Last Temples|La Tears 0.9|Lemon 1.1|Lights Out|Litmus 1.1|Lobotomy 2.82|Longinus 2.0|Lost Temple A/B 0.96|Magrathea 1.05|Marigold 0.86|Marigold 0.90|Masquerade 0.91|MatchPoint 1.4|McDonald's|Metropolis 1.1|Minstrel 1.0|Monopoly 1.4|Monty Hall SE 2.3|Muzzle Flash 0.85|Muzzle Flash 0.90|Neo Arkanoid 2.2|Neo Artist 0.96|Neo Dark Origin 2.1|Neo Luna 4.4c|Neo Rush Hour 1.91|Neo Sylphid 3.2|New Bloody Ridge 2.1|New Normal 0.90|Nightshade 1.1|Nocturne 1.3|Nostalgic 0.99|Nyxeos 1.00|Octagon 2.0|Odyssey 2.0|Optimizer 1.0|Osaka Castle 1.2|Othello 1.4|Overwatch 2.3|Pantheon 1.0|Paradiso 1.2b|Paranoid Android 3.8|Plasma 1.0|Pole Star 1.1|Polypoid 1.75|Python 3|Radeon 1.2|Reap the Storm|Retro 1.2|Reverse Requiem 0.97|Reverse Temple 1.0|Revolver 2.0|Ringing Bloom 2.0|Rita|Sand Storm 1.1|Shakuras Temple 1.1|Sparkle 1.1|The Fortress SE 2.0|Third Impact 1.15|Vampire 1.0|Vermeer SE 2.1|Whiteout 1.2|Winter Solstice 1.04|울돌목(鳴梁) 1.0".split('|');
function wdslRoundDialog(season, index) {
  var round = season.rounds[index], made = wdslDialog(round.league ? 'Week and maps' : 'Deadline', season, null), form = wdNode('form', 'wd-form day-form'), fields = wdNode('div', 'wd-fields'), maps = [], from = null;
  made.card.querySelector('.score-names').replaceChildren(wdNode('span', '', wdslRoundName(round)));
  function field(id, label, type, value, wide) {
    var cell = wdNode('div', wide ? 'is-full' : ''), text = wdNode('label', '', label), input = document.createElement('input');
    input.type = type; input.id = id; input.value = value || ''; text.htmlFor = id; if (type === 'text') input.maxLength = 40;
    cell.append(text, input); fields.appendChild(cell); return input;
  }
  var before = index && season.rounds[index - 1].until;
  if (round.league) {
    // A week by default. The next week starts the day after the last one.
    from = field('wdsl-from', 'First day', 'date', round.from || (before ? wdslAddDays(before, 1) : wdslFirstDay(season)));
    from.required = true;
    from.onchange = function() { if (from.value) until.value = wdslAddDays(from.value, 6); };
  }
  var until = field('wdsl-until', round.league ? 'Last day' : 'Play until', 'date', round.until || (from && from.value ? wdslAddDays(from.value, 6) : ''), !round.league);
  until.required = true;
  if (round.league) for (var game = 1; game <= wdslGames(season.players.length); game++) maps.push(field('wdsl-map-' + game, 'Map of game ' + game, 'text', (round.maps || [])[game - 1], true));
  var actions = wdNode('div', 'notice-actions'), save = wdNode('button', 'winter-primary', 'Save'), hint = wdNode('p', 'wd-form-hint');
  hint.setAttribute('role', 'status');
  save.type = 'submit'; actions.append(save, wdslButton('Cancel', 'league-button', function() { made.dialog.close(); }));
  if (round.league) {
    var list = document.createElement('datalist'), help = wdNode('p', 'wd-form-hint'); list.id = 'wdsl-maps';
    WDSL_MAPS.forEach(function(name) { list.append(new Option(name, name)); });
    maps.forEach(function(input) { input.setAttribute('list', 'wdsl-maps'); input.autocomplete = 'off'; });
    var look = wdslOutLink('Pictures of all maps', 'https://shieldbattery.net/maps/', 'plain-link'); look.style.color = 'var(--blue)';
    help.append(wdNode('span', '', 'Type a few letters and choose a map.'), ' ', look);
    form.append(list, fields, help, hint, actions);
  } else form.append(fields, hint, actions);
  made.card.appendChild(form);
  form.onsubmit = function(event) {
    event.preventDefault();
    if (from && until.value < from.value) { hint.textContent = 'The last day is before the first day.'; return; }
    save.disabled = true;
    var fresh = wdsl.seasons.find(function(entry) { return entry.id === season.id; }) || season, rounds = wdslCopy(fresh.rounds);
    rounds[index].until = until.value;
    if (round.league) { rounds[index].from = from.value; rounds[index].maps = maps.map(function(input) { return input.value.trim(); }); }
    wdslSave(fresh, { rounds: rounds }).then(function() { made.dialog.close(); });
  };
  made.dialog.showModal();
}
// ---- Last day of the registration, set by the admins ----
// closes is the day, closesAt the exact end of that day in Germany (0 = no deadline).
function wdslOpen(season) { return season.status === 'signup' && !(season.closesAt && Date.now() >= season.closesAt); }
function wdslClosing(day) { return { closes: day, closesAt: day ? wdResolveMatchTime(day, '23:59', 'CET').instant + 60000 : 0 }; }
// The league starts on the day after the registration.
function wdslFirstDay(season) { return season.closes ? wdslAddDays(season.closes, 1) : ''; }
function wdslClosingText(season) {
  if (!season || !season.closesAt || season.status !== 'signup') return null;
  var line = wdNode('p', 'quali-day'), text = wdNode('span'), start = wdNode('span');
  if (wdslOpen(season)) { text.append(wdNode('span', '', 'Register until'), ' ', wdNode('strong', '', wdslDayText(season.closes)), ', 23:59 CET'); line.appendChild(text); }
  start.append(wdNode('span', '', 'League starts on'), ' ', wdNode('strong', '', wdslDayText(wdslFirstDay(season)))); line.appendChild(start);
  return line;
}
function wdslClosingLine(season) {
  var old = document.getElementById('wdsl-closing'), line = wdslClosingText(season) || wdNode('p');
  if (old) old.remove();
  line.id = 'wdsl-closing'; line.hidden = !line.childNodes.length; return line;
}
// An open page closes the form by itself when the time is over.
var wdslClosingWait = null;
function wdslClosingTimer(season) {
  clearTimeout(wdslClosingWait);
  var left = season && season.closesAt ? season.closesAt - Date.now() : 0;
  if (left > 0 && left < 864e5) wdslClosingWait = setTimeout(wdslShow, left + 500);
}
// Without a season the dialog opens a new one.
function wdslClosingDialog(season) {
  var made = wdslDialog(season ? 'Registration deadline' : 'Open registration', season, null), form = wdNode('form', 'wd-form day-form'), fields = wdNode('div', 'wd-fields'), cell = wdNode('div', 'is-full'), label = wdNode('label', '', 'Last day'), day = document.createElement('input');
  made.card.querySelector('.score-names').remove();
  day.type = 'date'; day.id = 'wdsl-closes'; label.htmlFor = day.id; day.value = season && season.closes || ''; day.required = Boolean(season);
  cell.append(label, day); fields.appendChild(cell);
  var note = season ? 'Players can register until 23:59 CET on this day. After that only admins can add players.' : 'Players can register until 23:59 CET on this day. Leave it empty if there is no deadline yet.';
  var hint = wdNode('p', 'wd-form-hint', note), actions = wdNode('div', 'notice-actions'), save = wdNode('button', 'winter-primary', season ? 'Save' : 'Open registration');
  hint.setAttribute('role', 'status'); save.type = 'submit';
  day.oninput = function() { hint.textContent = note; };
  actions.append(save, wdslButton('Cancel', 'league-button', function() { made.dialog.close(); }));
  if (season && season.closes) actions.append(wdslButton('Remove deadline', 'league-button is-danger', function() { wdslSave(season, wdslClosing('')).then(function() { made.dialog.close(); }); }));
  form.append(fields, hint, actions); made.card.appendChild(form);
  form.onsubmit = function(event) {
    event.preventDefault();
    var closing = wdslClosing(day.value);
    if (day.value && closing.closesAt <= Date.now()) { hint.textContent = 'This day is already over. Choose a later day.'; return; }
    save.disabled = true;
    if (!season) { wdslStartSeason(closing); made.dialog.close(); return; }
    wdslSave(season, closing).then(function() { made.dialog.close(); });
  };
  made.dialog.showModal();
}
// The clan calendar shows the first and the last day of a qualifying week and the matches of the knockout rounds.
function wdslCalendarItems() {
  var items = [];
  function add(key, plan, title) {
    var date = parseClanDate(plan.date);
    if (date) items.push({ key: calendarDateKey(date), time: date.getTime(), kind: 'event', wdsl: plan, wdslKey: key, title: 'WDSL ' + title });
  }
  wdsl.seasons.forEach(function(season) {
    if (season.status === 'signup' && season.closes) { add(season.id + '-closes', { date: season.closes }, 'registration ends'); add(season.id + '-start', { date: wdslFirstDay(season) }, 'league starts'); }
    season.rounds.forEach(function(round, index) {
      if (round.league) {
        if (round.from) add(season.id + '-' + index + '-from', { date: round.from }, wdslRoundName(round) + ' starts');
        if (round.until) add(season.id + '-' + index + '-until', { date: round.until }, wdslRoundName(round) + ' ends');
        return;
      }
      round.matches.forEach(function(match, number) {
        var key = wdslMatchKey(season, index, number), plan = wdslDay(key);
        if (plan) add(key, plan, wdslPlayer(season, match.a).name + ' vs ' + wdslPlayer(season, match.b).name);
      });
    });
  });
  return items;
}

// ---- Qualifying round ----
// A list for each game, and for a logged-in player their own games on top.
// Reports can only be read by admins, so the browser remembers what was sent from here.
function wdslSentReport(key, save) {
  var list = [];
  try { list = JSON.parse(localStorage.getItem('wdsl_reported') || '[]'); if (save) localStorage.setItem('wdsl_reported', JSON.stringify(list.concat(key).slice(-60))); } catch (e) {}
  return list.indexOf(key) >= 0;
}
function wdslGameRow(season, roundIndex, matchIndex, own) {
  var match = season.rounds[roundIndex].matches[matchIndex], a = wdslPlayer(season, match.a), b = wdslPlayer(season, match.b), staff = wdslStaff(), current = roundIndex === season.rounds.length - 1;
  var active = current && (staff || !match.w && wdslMine(season, match)), cell = wdNode('li'), row = wdNode('div', 'game-row'), enter = function() { wdslScoreDialog(season, roundIndex, matchIndex, !staff); }, score = match.w ? match.noShow ? 'w/o' : match.sa + ' – ' + match.sb : 'vs';
  [[a, 'a'], [b, 'b']].forEach(function(entry) {
    var side = wdNode('span', 'game-side' + (match.w ? match.w === entry[0].id ? ' is-winner' : ' is-out' : ''));
    var who = wdslWho(entry[0], function() { wdslPlayerWindow(season, entry[0].id); }), points = match.w && wdslMatchPoints(season, roundIndex, matchIndex, entry[0].id);
    if (points) who.querySelector('.who-marks').appendChild(wdslPointsMark(points));
    side.append(wdslTierMark(entry[0]), who); row.appendChild(side);
    if (entry[1] === 'a') {
      if (active && !(own && !match.w)) { var change = wdslButton(score, 'game-score game-enter', enter); change.setAttribute('aria-label', (match.w ? 'Change score' : 'Enter score') + ': ' + a.name + ' vs ' + b.name); row.appendChild(change); }
      else row.appendChild(wdNode('b', 'game-score', score));
    }
  });
  if (own && active && !match.w) {
    var sent = !staff && wdslSentReport(wdslMatchKey(season, roundIndex, matchIndex));
    row.classList.add('has-action'); row.appendChild(wdslButton(sent ? 'Report sent' : 'Enter score', 'game-action game-enter' + (sent ? ' is-sent' : ''), enter));
  }
  cell.appendChild(row);
  // The day the two players agreed on. (The Firestore rules allow match numbers up to 99.)
  var key = wdslMatchKey(season, roundIndex, matchIndex), plan = matchIndex < 100 && !match.w && current && wdslDay(key), may = own && active && !match.w && matchIndex < 100 && (staff || !plan || plan.moves < WDSL_MOVES);
  if (plan || own) {
    var line = wdNode('p', 'game-day'), when = plan && wdslWhen(plan), map = (season.rounds[roundIndex].maps || [])[match.game - 1];
    if (own) { line.appendChild(wdNode('span', '', 'Game ' + match.game)); if (map) line.appendChild(wdNode('span', 'live-name', map));
      var me = wdslMe(season), contact = !match.w && wdslContact(season, me && a.id === me.id ? b : a); if (contact) line.prepend(contact); }
    if (plan) line.append(wdNode('strong', '', when.day), wdNode('span', '', when.time));
    if (plan && when.local) { var mine = wdNode('span'); mine.append(wdNode('span', '', 'Your time'), ' ', wdNode('span', '', when.local)); line.appendChild(mine); }
    if (may) line.appendChild(wdslButton(plan ? 'Change day' : 'Enter match day', 'ov-link', function() { wdslDayDialog(season, match, key); }));
    cell.appendChild(line);
  }
  if (staff && current) wdslReportLines(season, roundIndex, matchIndex).forEach(function(line) { cell.appendChild(line); });
  return cell;
}
function wdslGameList(season, roundIndex, title, numbers, own, map) {
  var card = wdNode('section', 'game-card'), list = wdNode('ol'), head = wdNode('div', 'game-head');
  numbers.forEach(function(index) { list.appendChild(wdslGameRow(season, roundIndex, index, own)); });
  head.appendChild(wdNode('h4', '', title));
  if (map) head.appendChild(wdNode('span', 'live-name', map));
  card.append(head, list);
  return card;
}
function wdslQualifying(season, index) {
  var round = season.rounds[index], current = index === season.rounds.length - 1, staff = wdslStaff(), all = round.matches.map(function(match, number) { return number; });
  var open = round.matches.filter(function(match) { return !match.w; }).length, title = wdslRoundName(round), note = open ? open + (open === 1 ? ' game open' : ' games open') : 'finished';
  var section = wdNode('section', 'wdsl-round wdsl-quali');
  section.appendChild(wdslHead(title, note));
  if (current) {
    var line = wdNode('p', 'quali-day'), week = wdslUntil(round);
    line.appendChild(week || wdNode('span', '', 'The week is not fixed yet.'));
    if (staff) line.appendChild(wdslButton(week ? 'Change week and maps' : 'Set week and maps', 'league-button', function() { wdslRoundDialog(season, index); }));
    section.appendChild(line);
    // Several reports with different scores stay open for a look.
    var clear = staff ? all.map(function(number) { return { number: number, reports: wdslReportsFor(season, index, number) }; }).filter(function(entry) {
      return entry.reports.length && entry.reports.every(function(report) { return report.a === entry.reports[0].a && report.b === entry.reports[0].b; });
    }) : [];
    if (clear.length) {
      var confirm = wdslButton(clear.length === 1 ? 'Confirm 1 reported score' : 'Confirm all ' + clear.length + ' reported scores', 'winter-primary quali-confirm', function() { confirm.disabled = true; wdslConfirmAll(season, index, clear).then(function() { confirm.disabled = false; }); });
      section.appendChild(confirm);
    }
    var own = all.filter(function(number) { return wdslMine(season, round.matches[number]); });
    if (own.length) { var mine = wdslGameList(season, index, 'Your games', own, true); mine.classList.add('is-own'); section.appendChild(mine); }
  }
  if (current && staff) section.appendChild(wdNode('p', 'wdsl-tip', 'Admins: choose the score of a game to enter or change it.'));
  var deck = wdNode('div', 'game-deck'), games = round.matches.reduce(function(top, match) { return Math.max(top, match.game); }, 0);
  for (var game = 1; game <= games; game++) {
    var card = wdslGameList(season, index, 'Game ' + game, all.filter(function(number) { return round.matches[number].game === game; }), false, (round.maps || [])[game - 1]), free = (round.free || [])[game - 1];
    if (free) { var rest = wdNode('p', 'wdsl-byes'); rest.append(wdNode('span', '', 'Free game, 3 points:'), ' ', wdNode('b', 'live-name', wdslPlayer(season, free).name)); card.appendChild(rest); }
    deck.appendChild(card);
  }
  section.appendChild(deck);
  return section;
}
// Replays first, then all scores in one step.
async function wdslConfirmAll(season, roundIndex, entries) {
  try {
    for (var i = 0; i < entries.length; i++) await wdslPublishReplays(season, roundIndex, entries[i].number, wdslReportFiles(entries[i].reports[0]));
    var fresh = wdsl.seasons.find(function(entry) { return entry.id === season.id; }) || season, rounds = wdslCopy(fresh.rounds);
    entries.forEach(function(entry) { var report = entry.reports[0]; if (!rounds[roundIndex].matches[entry.number].w) wdslApply(rounds, roundIndex, entry.number, [report.a, report.b], (report.replays || []).length); });
    await wdslSaveRounds(fresh, rounds);
    entries.forEach(function(entry) { wdslDropReports(wdslMatchKey(season, roundIndex, entry.number)); });
  } catch (error) { wdslError(error); }
}
function wdslDropDays(season, roundIndex) {
  Object.keys(wdsl.dates || {}).forEach(function(key) { if (key.indexOf(season.id + '-' + roundIndex + '-') === 0) wdslDb('wdsl_dates').doc(key).delete().catch(function() {}); });
}

// ---- Replays ----
// Players send them with the score; they wait in wdsl_reports until an admin
// confirms. Then they move to the replay archive and are linked to the match.
var WDSL_REPLAY_FILES = 5, WDSL_REPLAY_BYTES = 900 * 1024;
function wdslReplayPicker(required, single) {
  var box = wdNode('div', 'replay-pick'), input = document.createElement('input'), label = wdNode('label', '', single ? required ? 'Replay' : 'Replay (optional)' : required ? 'Replays' : 'Replays (optional)'), list = wdNode('p', 'wd-form-hint'), files = [];
  input.type = 'file'; input.multiple = true; input.accept = '.rep,.zip'; input.id = 'score-replays'; label.htmlFor = input.id; list.setAttribute('role', 'status');
  var note = single ? 'Add the .rep file of this game.' : 'Add the .rep files of all games, up to 5 files.';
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
    await publishReplayToFirestore(files[index], { title: title + ', game ' + (match.game || before + index + 1), players: a + ' vs ' + b, map: match.game && (round.maps || [])[match.game - 1] || 'Unknown', mode: '1v1', matchId: wdslMatchKey(season, roundIndex, matchIndex), matchTitle: a + ' vs ' + b });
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

// ---- Overview: White Dragon StarCraft League ----
function wdslOverview() {
  var box = document.getElementById('ov-wdsl');
  if (!box) return;
  var season = wdsl.seasons[0];
  box.hidden = !season || season.status !== 'signup' && season.status !== 'running';
  if (box.hidden) { box.replaceChildren(); return; }
  var card = wdNode('div', 'ov-league'), icon = document.createElement('img'), copy = wdNode('div', 'ov-league-copy'), actions = wdNode('div', 'ov-league-actions'), signup = season.status === 'signup', open = wdslOpen(season);
  icon.src = 'images/wdsl-logo.webp'; icon.alt = '';
  copy.append(wdNode('h2', '', 'White Dragon StarCraft League season ' + season.number));
  if (signup) {
    copy.append(wdNode('p', 'ov-league-state', open ? 'Registration is open' : 'Registration is closed'));
    var closing = wdslClosingText(season); if (closing) copy.append(closing);
    copy.append(wdNode('p', '', 'Our own 1v1 tournament for all levels. Members and guests can play.'));
    if (season.players.length) copy.append(wdNode('p', 'ov-league-count', season.players.length === 1 ? '1 player' : season.players.length + ' players'));
  } else {
    var index = season.rounds.length - 1, round = season.rounds[index], left = round.matches.filter(function(match) { return !match.w; }).length, list = wdNode('ul', 'ov-league-days');
    var line = wdNode('p', 'ov-league-state'); line.append(wdNode('span', '', wdslRoundName(round)), ', ', wdNode('span', '', left ? left + (round.league ? ' game' : ' match') + (round.league ? left === 1 ? '' : 's' : left === 1 ? '' : 'es') + ' open' : 'finished')); copy.appendChild(line);
    var row = function(first, values) { var item = wdNode('li'); item.append.apply(item, [first].concat(values.map(function(value) { return wdNode('span', '', value); }))); list.appendChild(item); };
    if (round.league) {
      if (left && wdslUntil(round)) { var until = wdNode('p'); until.appendChild(wdslUntil(round)); copy.appendChild(until); }
      wdslSeasonPoints(season).slice(0, 3).forEach(function(entry, place) {
        if (!entry.points) return;
        var name = wdNode('span', 'table-name'); name.append(wdNode('b', '', String(place + 1)), wdslTierMark(entry.player), wdNode('strong', 'live-name', entry.player.name));
        row(name, [entry.points === 1 ? '1 point' : entry.points + ' points']);
      });
    } else {
      round.matches.map(function(match, number) { return { match: match, plan: wdslDay(wdslMatchKey(season, index, number)) }; }).filter(function(entry) { return entry.plan && !entry.match.w; })
        .map(function(entry) { entry.when = wdslWhen(entry.plan); return entry; }).sort(function(a, b) { return a.when.instant - b.when.instant; }).slice(0, 3).forEach(function(entry) {
          row(wdNode('strong', 'live-name', wdslPlayer(season, entry.match.a).name + ' vs ' + wdslPlayer(season, entry.match.b).name), [entry.when.day, entry.when.time]);
        });
    }
    if (list.childNodes.length) copy.appendChild(list);
  }
  actions.append(wdslButton(open ? 'Register now' : 'Show the tournament', 'winter-primary', function() {
    wdsl.shown = season.id; wdsl.view = null; switchTab('wdsl'); wdslShow();
    if (open) document.getElementById('wdsl-signup').scrollIntoView({ block: 'start' });
  }), wdslButton('League rules', 'league-button', function() { wdslRules(); }));
  if (wdslStaff() && wdsl.signups.length) actions.prepend(wdslButton(wdslWaitingText(wdsl.signups.length), 'league-button is-waiting', function() {
    wdsl.shown = wdsl.signups[0].season; wdsl.view = null; switchTab('wdsl'); wdslShow();
    var list = document.querySelector('.wdsl-waiting'); if (list) list.scrollIntoView({ block: 'center' });
  }));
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

// The WDSL page shows the same contact below its title.
(function() {
  var place = document.getElementById('wdsl-contact-line');
  if (place) place.append(wdslOutLink('Join the WDSL Discord', WDSL_DISCORD, 'league-button'), wdslContactLine());
})();
