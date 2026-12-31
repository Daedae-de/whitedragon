// WDSL wiki. The pages about seasons, players and records are made from the league data,
// so nobody has to write them. Articles by admins are stored in Firestore:
// clan_roster/site-settings, field "wiki". Example: wiki.a1b2c3 = { title, text, at }.
// The address of a page is #wiki-NAME, for example #wiki-rules or #wiki-player-cheesecake.
var wdWiki = { articles: {}, page: '', drawn: '' };

// ---- Texts ----
var WIKI_FAQ = [
  ['Before you play', [
    ['Who can play in the WDSL?', 'Everybody. You do not have to be a member of White Dragon, and every MMR is welcome.'],
    ['Do I need an account on this website?', 'No. Guests fill in the registration form and get a guest code. Clan members use their own account.'],
    ['I do not know my MMR. What now?', 'Choose “I am not sure” in the form and write your best guess. An admin checks your tier before the draw.'],
    ['The registration is closed. Can I still play?', 'Write to a league admin. Before the draw an admin can still add you.']]],
  ['Your matches', [
    ['How do I find my opponent?', 'On the WDSL Discord. After the draw the admins post the list of all players with their Discord names there.'],
    ['Which time zone counts?', 'Your own. You enter the match day in your time zone, and everybody sees it in theirs.'],
    ['Can I move a match day?', 'Yes, two times for each match. Agree with your opponent first.'],
    ['My opponent does not answer. What can I do?', 'Write to a league admin before the deadline of the week. An admin decides games that are not played in time.'],
    ['Do we play on Battle.net or on ShieldBattery?', 'You decide that together with your opponent.'],
    ['Can I change my race?', 'No. You play the whole season with the race of your registration.']]],
  ['Scores and replays', [
    ['Who enters the score?', 'One of you two is enough. It counts at once, and the league admins check the scores.'],
    ['Where do I find my replay?', 'On Windows look in Documents, StarCraft, Maps, Replays. StarCraft: Remastered saves your last games in the folder AutoSave.'],
    ['The score is wrong. What now?', 'Write to a league admin. Only an admin can change a saved score.'],
    ['I lost my guest code.', 'Write to a league admin on Discord. The admins can look it up. Please keep the code private.']]],
  ['Your data', [
    ['Who can see my Discord name and my MMR?', 'On this website only the admins. A clan member also sees the own Discord name. Everybody else sees your name, race, tier and country. After the draw the Discord names of all players are posted on the WDSL Discord.']]]
];
var WIKI_STEPS = [
  ['Register', 'Fill in the form on the WDSL page. You need your player name, race, MMR, country and Discord name. An admin checks it, then your card appears.'],
  ['Join the WDSL Discord', 'There you find your opponents, the news and the results. Guests: write down your guest code and keep it private.'],
  ['Look at your matches', 'After the draw every player has 5 games a week. Open the WDSL page and log in. Guests press “Guest login” and type their code.'],
  ['Agree on a match day', 'Write to your opponent on Discord. Then enter the day and the time on the WDSL page.'],
  ['Play and save the replay', 'The admins choose the maps of the week. Save the replay of every game.'],
  ['Enter the score', 'Choose the winner and add the replay. The points count at once.']
];
var WIKI_MENU = [
  ['The league', [['', 'Start'], ['rules', 'Rules'], ['points', 'Points'], ['tiers', 'Tiers']]],
  ['For players', [['howto', 'How to play'], ['faq', 'Questions and answers']]],
  ['Results', [['seasons', 'Seasons'], ['players', 'Players'], ['records', 'Records']]],
  ['The clan', [['history', 'History']]]
];

// ---- Numbers from all seasons ----
function wikiSlug(name) { return wdslPlain(name) || encodeURIComponent(String(name).toLowerCase()); }
// Every person once, with the newest player entry and all played matches, oldest first.
function wikiPeople() {
  var people = {};
  wdsl.seasons.slice().sort(function(a, b) { return a.number - b.number; }).forEach(function(season) {
    var rows = wdslSeasonPoints(season);
    rows.forEach(function(row) {
      var person = people[row.key] || (people[row.key] = { key: row.key, wins: 0, losses: 0, points: 0, games: [], seasons: [] });
      person.player = row.player;
      person.slug = wikiSlug(row.player.name);
      person.wins += row.wins; person.losses += row.losses; person.points += row.points;
      person.seasons.push({ season: season, place: season.status === 'signup' ? 0 : rows.indexOf(row) + 1, points: row.points, wins: row.wins, losses: row.losses });
    });
    season.rounds.forEach(function(round) {
      round.matches.forEach(function(match) {
        if (!match.w) return;
        var a = wdslPlayer(season, match.a), b = wdslPlayer(season, match.b);
        [[a, b, match.sa, match.sb], [b, a, match.sb, match.sa]].forEach(function(side) {
          var person = people[wdslPersonKey(side[0])];
          if (person) person.games.push({ season: season, round: round, me: side[0], rival: side[1], won: match.w === side[0].id, noShow: Boolean(match.noShow), score: match.noShow ? 'w/o' : side[2] + ' – ' + side[3] });
        });
      });
    });
  });
  return Object.keys(people).map(function(key) { return people[key]; });
}
function wikiStreak(games) {
  var best = 0, now = 0;
  games.forEach(function(game) { now = game.won ? now + 1 : 0; best = Math.max(best, now); });
  return best;
}
function wikiPercent(wins, all) { return all ? Math.round(wins / all * 100) + ' %' : '–'; }

// ---- Building blocks ----
function wikiLink(page, text, className) {
  var link = wdNode('a', className || 'wiki-link', text); link.href = '#wiki' + (page ? '-' + page : '');
  link.dataset.wiki = page; return link;
}
function wikiHead(text) { return wdNode('h3', 'wiki-h', text); }
function wikiText(text) { return wdNode('p', 'wiki-p', text); }
function wikiPlayerLink(player, people) {
  var name = wdNode('span', 'table-name'), link = wikiLink('player-' + wikiSlug(player.name), ''), who = wdNode('span', 'who'), marks = wdNode('span', 'who-marks');
  link.appendChild(wdNode('strong', 'live-name', player.name));
  marks.append(wdslRaceMark(player), wdslFlag(player)); who.append(link, marks);
  name.append(wdslTierMark(player), who);
  return name;
}
function wikiFacts(rows) {
  var list = wdNode('dl', 'wiki-facts');
  rows.forEach(function(row) {
    if (row[1] === undefined || row[1] === null || row[1] === '') return;
    var line = wdNode('div'), value = wdNode('dd'); value.append(row[1]);
    line.append(wdNode('dt', '', row[0]), value); list.appendChild(line);
  });
  return list;
}
function wikiTable(titles, rows, className) {
  var box = wdNode('div', 'wiki-table');
  box.appendChild(wdTable(titles, rows.map(function(cells) { return { cells: cells }; }), className || ''));
  return box;
}
function wikiCalm(text) { return wdNode('p', 'match-empty', text); }
// Before the first result nobody should stand in front of an empty page.
function wikiSoon() {
  var box = wdNode('div', 'wiki-soon'), season = wdsl.seasons[0], first = season && season.status === 'signup' && wdslFirstDay(season);
  box.appendChild(wikiText('There are no results yet. This page fills itself as soon as the first scores are entered.'));
  if (first) { var line = wdNode('p', 'wiki-p'); line.append(wdNode('span', '', 'League starts on'), ' ', wdNode('strong', '', wdslDayText(first))); box.appendChild(line); }
  return box;
}

// ---- Pages ----
function wikiSeasonState(season) { return season.status === 'finished' ? 'finished' : season.status === 'running' ? 'The tournament is running.' : wdslOpen(season) ? 'Registration is open' : 'Registration is closed'; }
function wikiChampion(season) { return season.status === 'finished' && season.champion ? wdslPlayer(season, season.champion) : null; }
var WIKI_PAGES = {
  '': function() {
    var season = wdsl.seasons[0], top = wdNode('div', 'wiki-intro'), words = wdNode('div'), logo = document.createElement('img');
    logo.src = 'images/wdsl-logo.webp'; logo.alt = 'WDSL'; logo.width = 200; logo.height = 200;
    words.append(wikiText('The White Dragon StarCraft League (WDSL) is a 1v1 tournament for StarCraft: Remastered. The clan White Dragon runs it. Members and guests of every level can play.'),
      wikiText('This wiki explains the league. The pages about seasons, players and records are always up to date, because they come straight from the results.'));
    top.append(words, logo);
    var facts = wikiFacts([['Game', 'StarCraft: Remastered'], ['Format', '1v1'], ['Newest season', season && wikiLink('season-' + season.number, 'Season ' + season.number)], ['Status', season && wdNode('span', '', wikiSeasonState(season))],
      ['Players', season && String(season.players.length)], ['League starts on', season && season.status === 'signup' && wdslFirstDay(season) ? wdNode('span', '', wdslDayText(wdslFirstDay(season))) : ''], ['Champion', season && wikiChampion(season) ? wikiPlayerLink(wikiChampion(season)) : ''],
      ['Discord', wdslOutLink('Join the WDSL Discord', WDSL_DISCORD, 'wiki-link')]]);
    var ways = wdNode('div', 'wiki-ways');
    [['howto', 'New here?', 'From the registration to your first score, in 6 steps.'], ['rules', 'Rules', 'How a season runs and what is allowed.'], ['players', 'Players', 'Everybody who has played in the WDSL.'], ['records', 'Records', 'Most wins, longest streaks and biggest surprises.']].forEach(function(entry) {
      var link = wikiLink(entry[0], '', 'wiki-way'); link.append(wdNode('strong', '', entry[1]), wdNode('span', '', entry[2])); ways.appendChild(link);
    });
    return ['WDSL wiki', [top, facts, ways]];
  },
  rules: function() { var parts = wdslRuleParts(); return ['Rules', [parts.course, parts.deck, parts.contact]]; },
  points: function() { return ['Points', [wdslRuleParts().points]]; },
  tiers: function() { return ['Tiers', [wdslRuleParts().tiers]]; },
  howto: function() {
    var list = wdNode('ol', 'wiki-steps');
    WIKI_STEPS.forEach(function(step) { var item = wdNode('li'); item.append(wdNode('strong', '', step[0]), wdNode('span', '', step[1])); list.appendChild(item); });
    var actions = wdNode('div', 'notice-actions wiki-actions');
    actions.append(wdslButton('Open the WDSL page', 'winter-primary', function() { switchTab('wdsl'); }), wdslOutLink('Join the WDSL Discord', WDSL_DISCORD, 'league-button'));
    return ['How to play', [list, actions]];
  },
  faq: function() {
    var nodes = [];
    WIKI_FAQ.forEach(function(group) {
      nodes.push(wikiHead(group[0]));
      group[1].forEach(function(entry) { var box = wdNode('details', 'wiki-q'); box.append(wdNode('summary', '', entry[0]), wdNode('p', '', entry[1])); nodes.push(box); });
    });
    nodes.push(wikiHead('Your question is not here?'), wdslContactLine());
    return ['Questions and answers', nodes];
  },
  seasons: function() {
    if (!wdsl.seasons.length) return ['Seasons', [wikiCalm(wdsl.ready ? 'No season yet.' : 'Loading…')]];
    return ['Seasons', [wikiTable(['Season', 'Players', 'Status', 'Champion'], wdsl.seasons.map(function(season) {
      var champion = wikiChampion(season);
      return [wikiLink('season-' + season.number, 'Season ' + season.number), String(season.players.length), wdNode('span', '', wikiSeasonState(season)), champion ? wikiPlayerLink(champion) : '–'];
    }), 'wiki-seasons')]];
  },
  players: function() {
    var people = wikiPeople();
    if (!people.length) return ['Players', [wikiCalm(wdsl.ready ? 'No confirmed players yet.' : 'Loading…')]];
    var grid = wdNode('ul', 'wiki-people');
    people.sort(function(a, b) { return wdslTierIndex(a.player) - wdslTierIndex(b.player) || a.player.name.localeCompare(b.player.name); }).forEach(function(person) {
      var item = wdNode('li'); item.appendChild(wikiPlayerLink(person.player));
      if (person.games.length) item.appendChild(wdNode('span', 'wiki-score', person.wins + ' W ' + person.losses + ' L'));
      grid.appendChild(item);
    });
    return ['Players', [wikiText('Choose a player to see seasons, results and all opponents.'), grid]];
  },
  records: function() {
    var people = wikiPeople().filter(function(person) { return person.games.length; });
    if (!people.length) return ['Records', [wikiSoon()]];
    var nodes = [], champions = wdsl.seasons.filter(wikiChampion);
    if (champions.length) nodes.push(wikiHead('Champions'), wikiTable(['Season', 'Champion'], champions.map(function(season) { return [wikiLink('season-' + season.number, 'Season ' + season.number), wikiPlayerLink(wikiChampion(season))]; }), 'wiki-pairs'));
    // The best five; whoever has the same value as the fifth is on the list too.
    function best(title, note, value, show) {
      var rows = people.map(function(person) { return { person: person, value: value(person) }; }).filter(function(row) { return row.value > 0; }).sort(function(a, b) { return b.value - a.value || b.person.wins - a.person.wins || a.person.player.name.localeCompare(b.person.player.name); });
      if (!rows.length) return;
      var cell = wdNode('section', 'wiki-best'); cell.appendChild(wikiHead(title)); cell.appendChild(wikiText(note));
      cell.appendChild(wikiTable(['Place', 'Player', 'Record'], rows.slice(0, 5).map(function(row) { return [String(1 + rows.filter(function(other) { return other.value > row.value; }).length), wikiPlayerLink(row.person.player), wdNode('strong', '', show ? show(row.value) : String(row.value))]; }), 'points-table'));
      grid.appendChild(cell);
    }
    var grid = wdNode('div', 'wiki-bests');
    best('Most wins', 'All seasons together.', function(person) { return person.wins; });
    best('Longest winning streak', 'Wins in a row.', function(person) { return wikiStreak(person.games); });
    best('Best win rate', 'With 10 or more matches.', function(person) { return person.games.length >= 10 ? person.wins / person.games.length : 0; }, function(value) { return Math.round(value * 100) + ' %'; });
    best('Most points in one season', 'With the points of the knockout rounds.', function(person) { return Math.max.apply(null, person.seasons.map(function(entry) { return entry.points; })); });
    nodes.push(grid);
    var upsets = [];
    people.forEach(function(person) { person.games.forEach(function(game) { var gap = wdslTierIndex(game.me) - wdslTierIndex(game.rival); if (game.won && !game.noShow && gap > 0) upsets.push({ game: game, gap: gap }); }); });
    if (upsets.length) {
      upsets.sort(function(a, b) { return b.gap - a.gap || (a.game.round.league || 9) * -1 + (b.game.round.league || 9); });
      nodes.push(wikiHead('Biggest surprises'), wikiText('Wins against a player of a higher tier.'), wikiTable(['Winner', 'Loser', 'Score', 'Round'], upsets.slice(0, 5).map(function(entry) { return [wikiPlayerLink(entry.game.me), wikiPlayerLink(entry.game.rival), entry.game.score, wdNode('span', '', wdslRoundName(entry.game.round))]; }), 'wiki-upsets'));
    }
    // Each match once, seen from the first race of the pair.
    var rows = [['Terran', 'Zerg'], ['Terran', 'Protoss'], ['Protoss', 'Zerg']].map(function(pair) {
      var won = 0, all = 0;
      people.forEach(function(person) { person.games.forEach(function(game) { if (!game.noShow && game.me.race === pair[0] && game.rival.race === pair[1]) { all++; if (game.won) won++; } }); });
      return all ? [wikiVersus(pair[0], pair[1]), String(all), won + ' – ' + (all - won), wikiPercent(won, all) + ' – ' + wikiPercent(all - won, all)] : null;
    }).filter(Boolean);
    if (rows.length) nodes.push(wikiHead('Race against race'), wikiTable(['Races', 'Matches', 'Score', 'Win rate'], rows, 'wiki-races'));
    return ['Records', nodes];
  },
  history: function() {
    var list = wdNode('ol', 'wiki-years'), entries = [['2021', 'White Dragon is founded as a friendly clan for StarCraft: Remastered.'], ['2026', 'The clan finishes season 65 of the BWCL in second place and moves up to Division C.'], ['December 2026', 'The registration for the first WDSL season opens. Members and guests can play.'], ['18 January 2027', 'The first WDSL season starts.']];
    entries.forEach(function(entry) { var item = wdNode('li'); item.append(wdNode('strong', '', entry[0]), wdNode('span', '', entry[1])); list.appendChild(item); });
    wdsl.seasons.slice().reverse().forEach(function(season) {
      var champion = wikiChampion(season); if (!champion) return;
      var item = wdNode('li'), last = season.rounds[season.rounds.length - 1].matches[0], text = wdNode('span'), date = last.date && parseClanDate(last.date);
      text.append(wdNode('span', '', 'Champion'), ': ', wikiLink('player-' + wikiSlug(champion.name), '')); text.lastChild.appendChild(wdNode('strong', 'live-name', champion.name));
      item.append(wdNode('strong', '', date ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Season ' + season.number), text); list.appendChild(item);
    });
    var actions = wdNode('div', 'notice-actions wiki-actions'); actions.appendChild(wdslButton('About White Dragon', 'league-button', function() { switchTab('about'); }));
    return ['History', [list, actions]];
  }
};
function wikiVersus(a, b) {
  var box = wdNode('span', 'wiki-versus');
  box.append(wdslRaceMark({ race: a }), wdNode('span', '', a), wdNode('span', 'wiki-vs', 'vs'), wdslRaceMark({ race: b }), wdNode('span', '', b));
  return box;
}
function wikiSeasonPage(number) {
  var season = wdsl.seasons.find(function(entry) { return entry.number === number; });
  if (!season) return null;
  var champion = wikiChampion(season), last = season.rounds[season.rounds.length - 1];
  var nodes = [wikiFacts([['Status', wdNode('span', '', wikiSeasonState(season))], ['Players', String(season.players.length)], ['League starts on', season.closes ? wdNode('span', '', wdslDayText(wdslFirstDay(season))) : ''], ['Champion', champion ? wikiPlayerLink(champion) : '']])];
  var open = wdNode('div', 'notice-actions wiki-actions');
  open.appendChild(wdslButton(season.status === 'signup' ? 'Open the WDSL page' : 'All matches of this season', 'winter-primary', function() { wdsl.shown = season.id; wdslShow(); switchTab('wdsl'); }));
  nodes.push(open);
  if (season.status === 'finished') nodes.push(wdslPodium(season));
  if (last && !last.league) {
    nodes.push(wikiHead('Knockout rounds'), wikiTable(['Round', 'Winner', 'Score', 'Loser'], [].concat.apply([], season.rounds.filter(function(round) { return !round.league; }).reverse().map(function(round) {
      return round.matches.filter(function(match) { return match.w; }).map(function(match) {
        var first = match.w === match.a;
        return [wdNode('span', '', match.third ? 'Match for third place' : wdslRoundName(round)), wikiPlayerLink(wdslPlayer(season, match.w)), match.noShow ? 'w/o' : first ? match.sa + ' – ' + match.sb : match.sb + ' – ' + match.sa, wikiPlayerLink(wdslPlayer(season, wdslLoser(match)))];
      });
    })), 'wiki-knock'));
  }
  if (season.rounds.length) nodes.push(wikiHead('League points'), wikiTable(['Place', 'Player', 'Won', 'Lost', 'Points'], wdslSeasonPoints(season).map(function(row, index) {
    return [String(index + 1), wikiPlayerLink(row.player), String(row.wins), String(row.losses), wdNode('strong', '', String(row.points).replace('-', '−'))];
  }), 'points-table'));
  else nodes.push(wikiSoon());
  return ['Season ' + number, nodes];
}
function wikiPlayerPage(slug) {
  var person = wikiPeople().find(function(entry) { return entry.slug === slug; });
  if (!person) return null;
  var player = person.player, top = wdNode('div', 'wiki-player'), all = person.games.length, titles = person.seasons.filter(function(entry) { return entry.season.champion === player.id && entry.season.status === 'finished'; }).length;
  var places = person.seasons.filter(function(entry) { return entry.season.status === 'finished'; }).map(function(entry) { return entry.place; });
  var race = wdNode('span', 'wiki-inline'), tier = wdNode('span', 'wiki-inline');
  race.append(wdslRaceMark(player), wdNode('span', '', wdCardRace(player.race)[1])); tier.append(wdslTierMark(player), wdNode('span', '', wdslTierName(wdslTier(player))));
  var member = wdslMember(player);
  top.append(wdslPlayerCard(player), wikiFacts([['Race', race], ['Tier', tier], ['Country', wdNode('span', '', player.country || member && member.country || '')], ['Plays as', wdNode('span', '', member ? 'Member of White Dragon' : 'Guest')], ['Titles', titles ? String(titles) : ''],
    ['Best place', places.length ? String(Math.min.apply(null, places)) : ''], ['Won and lost', all ? person.wins + ' – ' + person.losses : ''], ['Win rate', all ? wikiPercent(person.wins, all) : ''], ['Longest winning streak', all ? String(wikiStreak(person.games)) : '']]));
  var nodes = [top];
  if (!all) { nodes.push(wikiSoon()); return [player.name, nodes, true]; }
  nodes.push(wikiHead('Seasons'), wikiTable(['Season', 'Place', 'Won', 'Lost', 'Points'], person.seasons.map(function(entry) { return [wikiLink('season-' + entry.season.number, 'Season ' + entry.season.number), entry.place ? String(entry.place) : '–', String(entry.wins), String(entry.losses), wdNode('strong', '', String(entry.points).replace('-', '−'))]; }), 'wiki-own'));
  var races = ['Terran', 'Protoss', 'Zerg', 'Random'].map(function(name) {
    var games = person.games.filter(function(game) { return !game.noShow && game.rival.race === name; }), won = games.filter(function(game) { return game.won; }).length, mark = wdNode('span', 'wiki-inline');
    mark.append(wdslRaceMark({ race: name }), wdNode('span', '', name));
    return games.length ? [mark, String(won), String(games.length - won), wikiPercent(won, games.length)] : null;
  }).filter(Boolean);
  if (races.length) nodes.push(wikiHead('Against each race'), wikiTable(['Race', 'Won', 'Lost', 'Win rate'], races, 'wiki-own'));
  var rivals = {};
  person.games.forEach(function(game) { var key = wdslPersonKey(game.rival), row = rivals[key] || (rivals[key] = { won: 0, lost: 0 }); row.player = game.rival; if (game.won) row.won++; else row.lost++; });
  nodes.push(wikiHead('All opponents'), wikiTable(['Opponent', 'Won', 'Lost'], Object.keys(rivals).map(function(key) { return rivals[key]; }).sort(function(a, b) { return b.won + b.lost - a.won - a.lost || a.player.name.localeCompare(b.player.name); }).map(function(row) { return [wikiPlayerLink(row.player), String(row.won), String(row.lost)]; }), 'wiki-own'));
  return [player.name, nodes, true];
}

// ---- Articles by admins ----
// An empty line starts a new paragraph, "## " a heading, "- " a list.
function wikiWritten(text) {
  var nodes = [], list = null, part = null;
  String(text).replace(/\r/g, '').split('\n').forEach(function(line) {
    var item = /^[-*]\s+(.*)/.exec(line), head = /^##?\s+(.*)/.exec(line);
    if (item) { if (!list) { list = wdNode('ul', 'wiki-list live-name'); nodes.push(list); } list.appendChild(wdNode('li', '', item[1])); part = null; return; }
    list = null;
    if (head) { nodes.push(wdNode('h3', 'wiki-h live-name', head[1])); part = null; return; }
    if (!line.trim()) { part = null; return; }
    if (part) part.append(document.createElement('br'), line); else { part = wdNode('p', 'wiki-p live-name', line); nodes.push(part); }
  });
  return nodes;
}
function wikiArticles() {
  return Object.keys(wdWiki.articles).map(function(id) { return Object.assign({ id: id }, wdWiki.articles[id]); }).filter(function(entry) { return entry.title && typeof entry.title === 'string'; }).sort(function(a, b) { return a.title.localeCompare(b.title); });
}
function wikiArticlePage(id) {
  var article = wikiArticles().find(function(entry) { return entry.id === id; });
  if (!article) return null;
  var nodes = wikiWritten(article.text || '');
  if (article.at) { var line = wdNode('p', 'wiki-date'); line.append(wdNode('span', '', 'Last change:'), ' ', wdNode('span', '', new Date(article.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))); nodes.push(line); }
  if (wdslStaff()) {
    var actions = wdNode('div', 'notice-actions wiki-actions');
    actions.append(wdslButton('Edit article', 'league-button', function() { wikiEditor(article); }), wdslButton('Delete article', 'league-button is-danger', async function() {
      if (!(await wdConfirm('Delete this article?'))) return;
      var change = {}; change['wiki.' + id] = firebase.firestore.FieldValue.delete();
      wikiStore().update(change).then(function() { delete wdWiki.articles[id]; wikiOpen(''); }, wikiFailed);
    }));
    nodes.push(actions);
  }
  return [article.title, nodes, true];
}
function wikiStore() { return firebase.firestore().collection('clan_roster').doc('site-settings'); }
function wikiFailed(error) { alert(error && error.code === 'permission-denied' ? 'Not saved. Your account needs the Admin or Webmaster role.' : 'Not saved. Check your connection and try again.'); }
function wikiEditor(article) {
  var made = wdslDialog(article ? 'Edit article' : 'New article', null, null), form = wdNode('form', 'wd-form day-form'), fields = wdNode('div', 'wd-fields'), title = document.createElement('input'), text = document.createElement('textarea');
  made.card.querySelector('.score-names').remove(); made.dialog.classList.add('wiki-editor');
  title.maxLength = 80; title.required = true; title.autocomplete = 'off'; title.value = article ? article.title : ''; title.id = 'wiki-title';
  text.maxLength = 12000; text.required = true; text.rows = 12; text.value = article ? article.text : ''; text.id = 'wiki-text';
  [['Title', title], ['Text', text]].forEach(function(entry) { var cell = wdNode('div', 'is-full'), label = wdNode('label', '', entry[0]); label.htmlFor = entry[1].id; cell.append(label, entry[1]); fields.appendChild(cell); });
  var save = wdNode('button', 'winter-primary', 'Save'), actions = wdNode('div', 'notice-actions'); save.type = 'submit';
  actions.append(save, wdslButton('Cancel', 'league-button', function() { made.dialog.close(); }));
  form.append(fields, wdNode('p', 'wd-form-hint', 'Everybody can read the article. An empty line starts a new paragraph. Start a line with ## for a heading or with - for a list.'), actions);
  form.onsubmit = function(event) {
    event.preventDefault();
    // An empty roster collection must stay empty until the first roster import.
    if (!firebaseInitialized || !firestoreRosterSnapshotReceived || firestoreRosterIsEmpty) { wikiFailed(); return; }
    var id = article ? article.id : 'a' + Date.now().toString(36), entry = { title: title.value.trim(), text: text.value.trim(), at: Date.now() }, change = {};
    if (!entry.title || !entry.text) return;
    save.disabled = true; change[id] = entry;
    wikiStore().set({ wiki: change }, { merge: true }).then(function() { wdWiki.articles[id] = entry; made.dialog.close(); wikiOpen('article-' + id); }, function(error) { save.disabled = false; wikiFailed(error); });
  };
  made.card.appendChild(form); made.dialog.showModal();
}
window.wdWikiFromCloud = function(articles) { wdWiki.articles = articles && typeof articles === 'object' ? articles : {}; wdWikiShow(); };

// ---- Search ----
function wikiFind(words) {
  var look = String(words).toLowerCase().trim(), found = [], name = function(text) { return text.toLowerCase().indexOf(look) >= 0; };
  var ko = window.WD_KO || {}, hit = function(text) { return name(text) || Boolean(ko[text]) && name(ko[text]); };
  WIKI_MENU.forEach(function(group) { group[1].forEach(function(entry) { if (hit(entry[1])) found.push([entry[0], entry[1], 'Page']); }); });
  wikiPeople().forEach(function(person) { if (name(person.player.name)) found.push(['player-' + person.slug, person.player.name, 'Player', true]); });
  wdsl.seasons.forEach(function(season) { if (name('Season ' + season.number)) found.push(['season-' + season.number, 'Season ' + season.number, 'Season']); });
  wikiArticles().forEach(function(entry) { if (name(entry.title) || name(entry.text || '')) found.push(['article-' + entry.id, entry.title, 'Article', true]); });
  WIKI_FAQ.forEach(function(group) { group[1].forEach(function(entry) { if (hit(entry[0]) || hit(entry[1])) found.push(['faq', entry[0], 'Question']); }); });
  return found.slice(0, 10);
}
function wikiSearch() {
  var field = document.getElementById('wiki-search'), box = document.getElementById('wiki-found'), look = field.value.trim();
  box.hidden = look.length < 2;
  if (box.hidden) { box.replaceChildren(); return; }
  var found = wikiFind(look);
  box.replaceChildren.apply(box, found.length ? found.map(function(entry) {
    var link = wikiLink(entry[0], '', 'wiki-hit');
    if (entry[2] === 'Question') link.dataset.question = entry[1];
    link.append(wdNode('strong', entry[3] ? 'live-name' : '', entry[1]), wdNode('span', '', entry[2])); return link;
  }) : [wdNode('p', 'wiki-p', 'Nothing found. Try another word.')]);
}

// ---- Page and address ----
function wikiPage() { var part = /^#wiki(?:-(.*))?$/.exec(location.hash); return part ? part[1] || '' : wdWiki.page; }
function wikiOpen(page, question) {
  wdWiki.page = page;
  try { history.pushState(null, '', '#wiki' + (page ? '-' + page : '')); } catch (error) {}
  document.getElementById('wiki-search').value = ''; wikiSearch();
  wdWikiShow();
  if (question) document.querySelectorAll('#wiki-page summary').forEach(function(node) { if (node.dataset.question === question) { node.parentNode.open = true; node.scrollIntoView({ block: 'center' }); node.focus({ preventScroll: true }); } });
}
window.wdWikiShow = function() {
  var root = document.getElementById('wiki-page'), tab = document.getElementById('tab-wiki');
  if (!root || !tab.classList.contains('active-tab')) return;
  var page = wikiPage(), at = page.indexOf('-'), kind = at > 0 ? page.slice(0, at) : page, rest = at > 0 ? page.slice(at + 1) : '', fresh = wdWiki.drawn !== page;
  wdWiki.page = page;
  var made = kind === 'player' ? wikiPlayerPage(rest) : kind === 'season' ? wikiSeasonPage(Number(rest)) : kind === 'article' ? wikiArticlePage(rest) : WIKI_PAGES.hasOwnProperty(page) ? WIKI_PAGES[page]() : null;
  if (!made) made = wdsl.ready || wdsl.failed ? ['Page not found', [wikiText('This page does not exist. Use the search or choose a page.'), wikiLink('', 'Start')]] : ['WDSL wiki', [wikiCalm('Loading…')]];
  // Open questions stay open when new scores arrive.
  var open = fresh ? [] : Array.from(root.querySelectorAll('details[open] summary')).map(function(node) { return node.dataset.question; });
  var title = wdNode('h2', 'wiki-title' + (made[2] ? ' live-name' : ''), made[0]); title.id = 'wiki-name'; title.tabIndex = -1;
  root.replaceChildren.apply(root, [title].concat(made[1]));
  root.querySelectorAll('summary').forEach(function(node, index) { var all = [].concat.apply([], WIKI_FAQ.map(function(group) { return group[1]; })); node.dataset.question = all[index][0]; if (open.indexOf(all[index][0]) >= 0) node.parentNode.open = true; });
  // The list of pages
  var menu = document.getElementById('wiki-menu'), main = kind === 'player' ? 'players' : kind === 'season' ? 'seasons' : page, articles = wikiArticles(), nodes = [];
  WIKI_MENU.concat(articles.length || wdslStaff() ? [['Articles', articles.map(function(entry) { return ['article-' + entry.id, entry.title, true]; })]] : []).forEach(function(group) {
    var box = wdNode('div', 'wiki-group'); box.appendChild(wdNode('strong', '', group[0]));
    group[1].forEach(function(entry) { var link = wikiLink(entry[0], entry[1], 'wiki-nav' + (entry[2] ? ' live-name' : '')); if (entry[0] === main) link.setAttribute('aria-current', 'page'); box.appendChild(link); });
    if (group[0] === 'Articles' && wdslStaff()) box.appendChild(wdslButton('New article', 'league-button', function() { wikiEditor(null); }));
    nodes.push(box);
  });
  menu.replaceChildren.apply(menu, nodes);
  if (fresh && wdWiki.drawn !== '' && document.activeElement === document.body) title.focus({ preventScroll: true });
  if (fresh) {
    document.getElementById('wiki-side').open = matchMedia('(min-width: 901px)').matches;
    if (tab.getBoundingClientRect().top < 0) tab.scrollIntoView();
  }
  wdWiki.drawn = page;
};
(function() {
  var tab = document.getElementById('tab-wiki'), field = document.getElementById('wiki-search'), wide = matchMedia('(min-width: 901px)');
  tab.addEventListener('click', function(event) {
    var link = event.target.closest('a[data-wiki]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.button) return;
    event.preventDefault(); wikiOpen(link.dataset.wiki, link.dataset.question);
  });
  field.addEventListener('input', wikiSearch);
  field.addEventListener('keydown', function(event) {
    if (event.key === 'Escape') { field.value = ''; wikiSearch(); }
    if (event.key === 'Enter') { event.preventDefault(); var first = document.querySelector('#wiki-found a'); if (first) first.click(); }
  });
  var fit = function() { document.getElementById('wiki-side').open = wide.matches; };
  wide.addEventListener('change', fit); fit();
  wdWikiShow();
})();
