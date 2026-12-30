// Matches as cards: small cards in the Matches tab, one large card with all sets.
var WD_SQUAD_LOGOS = { 'WD-A': 'squad-wd-a.png', 'WD-B': 'squad-wd-b.png', 'WD-C': 'squad-wd-c.png' };

function wdMatchTeams(match) {
  var opponent = wdNextMatchDetails(match, []).opponent, squad = wdMatchSquad(match);
  var sides = String(match.title || '').split(/\s+(?:vs\.?|versus|v\.)\s+/i);
  // In-house games have two White Dragon teams and no opponent.
  if (!opponent && sides.length === 2) return sides.map(function(name) {
    return { name: name.trim(), logo: wdClanLogoPath(name) || 'images/crest.png' };
  });
  return [
    { name: squad || 'White Dragon', logo: WD_SQUAD_LOGOS[squad] || 'images/crest.png' },
    { name: opponent || 'Opponent open', logo: opponent ? wdClanLogoPath(opponent) : '' }
  ];
}
function wdTeamLogo(team) {
  var box = wdNode('span', 'team-logo');
  function letters() { box.replaceChildren(wdNode('b', '', team.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?')); }
  if (!team.logo) { letters(); return box; }
  var img = document.createElement('img');
  img.src = team.logo; img.alt = ''; img.onerror = letters;
  box.appendChild(img);
  return box;
}
function wdMatchView(match) {
  var state = String(match.resultType || '').trim().toUpperCase();
  var date = parseClanDate(match.week), score = String(match.score || '').match(/(\d+)\s*[-:–]\s*(\d+)/);
  var kindOpen = !/^(WIN|LOSS|DRAW)$/.test(state);
  var view = {
    kind: state === 'WIN' ? 'win' : state === 'LOSS' ? 'loss' : 'open',
    label: { WIN: 'Win', LOSS: 'Loss', POSTPONED: 'Postponed', DRAW: 'Draw' }[state] || 'Upcoming',
    date: date ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : kindOpen ? 'Date open' : '',
    teams: wdMatchTeams(match),
    sets: (Array.isArray(match.sets) ? match.sets : String(match.sets || '').split(/\r?\n/)).filter(function(line) { return typeof line === 'string' && line.trim(); }).map(wdNormalizePlayerName)
  };
  view.big = score ? score[1] + ' – ' + score[2] : view.kind !== 'open' ? view.label
    : state === 'POSTPONED' || !date ? 'vs' : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return view;
}
function wdMatchArt(view) {
  var art = wdNode('span', 'match-art');
  art.append(wdTeamLogo(view.teams[0]), wdNode('span', 'match-vs', 'vs'), wdTeamLogo(view.teams[1]));
  return art;
}
function wdMatchNames(view) {
  var names = wdNode('span', 'match-names');
  names.append(wdNode('strong', '', view.teams[0].name), wdNode('span', '', 'vs'), wdNode('strong', '', view.teams[1].name));
  return names;
}

function renderMatchCards(grid, key) {
  if (!grid) return;
  var page = wdPageWindow(wdVisibleMatchRecords(key), key);
  grid.replaceChildren.apply(grid, page.items.map(function(match) {
    var view = wdMatchView(match), card = wdNode('div', 'pcard mcard is-' + view.kind);
    card.id = 'match-card-' + match.id;
    var face = wdNode('button', 'pcard-face');
    face.type = 'button';
    face.setAttribute('aria-label', view.teams[0].name + ' vs ' + view.teams[1].name + ', ' + view.label + (view.kind === 'open' ? '' : ' ' + view.big) + ', ' + view.date + '. Open match');
    face.onclick = function() { wdOpenMatch(match.id); };
    var text = wdNode('span', 'mcard-text');
    text.append(wdMatchNames(view), wdNode('span', 'match-score', view.big),
      wdNode('small', '', [view.label, view.date].filter(Boolean).join(', ')), wdNode('small', 'match-league', match.category || 'Match'));
    face.append(wdMatchArt(view), text);
    card.appendChild(face);
    return card;
  }));
  if (!page.items.length) grid.appendChild(wdNode('p', 'match-empty', key === 'wdsl' ? 'No White Dragon StarCraft League matches yet.' : 'No matches in this category.'));
  wdMountPager(grid, key, page.page, page.pages);
}

// Large card
var wdOpenMatchId = '';
function wdOpenMatch(id) {
  wdOpenMatchId = String(id);
  wdDrawMatch();
}
function wdCloseMatch() {
  wdOpenMatchId = '';
  document.getElementById('matchModal').classList.remove('active');
}
function wdSetRow(line) {
  var set = wdReadSet(line), row = wdNode('li');
  if (!set) { row.className = 'is-text'; row.innerHTML = formatSetLineHtml(line); return row; }
  row.className = set.win ? 'is-win' : 'is-loss';
  function side(names, races, own) {
    var cell = wdNode('span', 'set-side'), icons = wdNode('span', 'set-races');
    races.forEach(function(letter) {
      var race = wdCardRace({ P: 'Protoss', T: 'Terran', Z: 'Zerg', R: 'Random', U: 'UMS' }[letter]);
      var icon = wdNode('b', 'rank-race race-' + race[0]);
      icon.title = race[1]; icon.setAttribute('role', 'img'); icon.setAttribute('aria-label', race[1]);
      icons.appendChild(icon);
    });
    cell.append(icons, wdNode('span', own ? 'is-wd' : '', names));
    return cell;
  }
  row.append(side(set.left, set.leftRaces, true), wdNode('strong', '', set.score), side(set.right, set.rightRaces));
  if (set.map) row.appendChild(wdNode('small', '', set.map));
  return row;
}
function wdDrawMatch() {
  var match = getMatchesList().find(function(record) { return String(record.id) === wdOpenMatchId; });
  if (!match) { wdCloseMatch(); return; }
  var view = wdMatchView(match), card = document.getElementById('match-big');
  card.className = 'bigcard mcard is-' + view.kind;
  document.getElementById('match-big-art').replaceChildren(wdMatchArt(view));
  var head = document.getElementById('match-big-head');
  head.replaceChildren(wdMatchNames(view), wdNode('span', 'match-score', view.big));
  var time = wdMatchTimeText(match);
  document.getElementById('match-big-meta').textContent = [view.label, view.date, time, match.category].filter(Boolean).join(', ');

  var body = document.getElementById('match-big-body');
  body.replaceChildren();
  if (view.sets.length) {
    var list = wdNode('ul', 'match-sets');
    view.sets.forEach(function(line) { list.appendChild(wdSetRow(line)); });
    body.appendChild(list);
  }
  if (match.note) body.appendChild(wdNode('p', 'match-note', match.note));
  if (!view.sets.length && !match.note) body.appendChild(wdNode('p', 'match-note', 'Line-up and results follow after the match.'));

  var actions = document.getElementById('match-big-actions');
  actions.replaceChildren();
  function action(label, run, className) {
    var button = wdNode('button', className || '', label);
    button.type = 'button'; button.onclick = run; actions.appendChild(button);
  }
  action('Replays', function() { wdCloseMatch(); openMatchReplays(match); });
  if (currentUser && isUserAdmin(currentUser.email)) {
    action('Edit', function() { wdCloseMatch(); editMatchRecord(String(match.id)); });
    action('Delete', function() { deleteMatchRecord(String(match.id)); }, 'is-danger');
  }
  document.getElementById('matchModal').classList.add('active');
}
document.addEventListener('keydown', function(event) {
  if (event.key === 'Escape' && wdOpenMatchId) wdCloseMatch();
});
