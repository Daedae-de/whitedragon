// Cards for replays, downloads, community posts, league table and calendar.
var WD_ICONS = {
  replay: '<path d="M12 9v14l12-7z"/><circle cx="16" cy="16" r="13"/>',
  pack: '<path d="M16 3 29 9.5 16 16 3 9.5z"/><path d="m3 16 13 6.5L29 16M3 22.5l13 6.5 13-6.5"/>',
  map: '<path d="m3 7 8.5-3.5L20.5 7 29 3.5V25l-8.5 3.5L11.5 25 3 28.5zM11.5 3.5V25M20.5 7v21.5"/>',
  software: '<rect x="3" y="5" width="26" height="22" rx="3"/><path d="M3 11.5h26M9 17l4 3.5L9 24M16 24h7"/>',
  file: '<path d="M7 3h12l7 7v19H7z"/><path d="M19 3v7h7"/>'
};
function wdIcon(name) {
  return '<svg viewBox="0 0 32 32" aria-hidden="true">' + WD_ICONS[name] + '</svg>';
}
function wdDeckCard(kind) {
  var card = wdNode('div', 'pcard dcard is-' + kind), art = wdNode('span', 'match-art'), text = wdNode('span', 'mcard-text');
  return { card: card, art: art, text: text };
}

// Replays and downloads. "actions" holds the buttons made by the list.
function wdFileCard(item, type, actions) {
  var look = type === 'replay' ? ['open', 'replay', 'Replay'] :
    { 'Map Pack': ['gold', 'pack', 'Map pack'], Map: ['win', 'map', 'Map'], Software: ['violet', 'software', 'Software'] }[item.category] || ['blue', 'file', 'Other'];
  var made = wdDeckCard(look[0]), face = wdNode('div', 'pcard-face');
  var mode = type === 'replay' ? wdReplayMode(item) : '';
  made.art.innerHTML = wdIcon(look[1]);
  if (mode && mode !== 'unknown') made.art.appendChild(wdNode('b', 'dcard-tag', mode));
  made.text.appendChild(wdNode('strong', 'dcard-title', item.title || look[2]));
  (type === 'replay' ? [item.players, item.map] : [item.desc]).filter(Boolean).forEach(function(line) { made.text.appendChild(wdNode('span', 'dcard-line', line)); });
  made.text.appendChild(wdNode('small', '', [type === 'replay' ? '' : look[2], item.fileSize, item.date].filter(Boolean).join(', ')));
  actions.className = 'dcard-actions'; actions.removeAttribute('style');
  face.append(made.art, made.text, actions);
  made.card.appendChild(face);
  return made.card;
}

// Community
function wdNewsLook(item) {
  var name = String(item.category || (item.tag || '').replace(/^\/\//, '') || 'News').trim();
  return { name: name.charAt(0).toUpperCase() + name.slice(1).toLowerCase(), kind: /league/i.test(name) ? 'gold' : /info/i.test(name) ? 'win' : /free|board/i.test(name) ? 'violet' : 'clan' };
}
function wdNewsArt(item) {
  var raw = Array.isArray(item.images) && item.images.length ? item.images[0] : item.imageUrl;
  var url = typeof raw === 'string' ? raw : raw && raw.url || '';
  var art = wdNode('span', 'match-art'), img = document.createElement('img');
  function crest() { img.onerror = null; img.className = 'dcard-crest'; img.src = 'images/crest.png'; }
  img.alt = ''; img.loading = 'lazy';
  if (/^(https?:\/\/|data:image\/(?:png|jpeg|webp|gif);base64,)/i.test(url)) { img.className = 'dcard-photo'; img.src = url; img.onerror = crest; } else crest();
  art.appendChild(img);
  return art;
}
function wdNewsDate(item) {
  var date = /^\d{4}-\d{2}-\d{2}$/.test(item.publishedDate || '') && new Date(item.publishedDate + 'T12:00:00');
  return date && !isNaN(date) ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : item.date || 'recent';
}
function wdNewsCard(item) {
  var look = wdNewsLook(item), made = wdDeckCard(look.kind), face = wdNode('button', 'pcard-face');
  face.type = 'button'; face.onclick = function() { openArticleModal(item); };
  made.text.append(wdNode('strong', 'dcard-title', item.title || 'Clan update'),
    wdNode('span', 'dcard-line is-long', String(item.body || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\s+/g, ' ').trim()),
    wdNode('small', '', look.name + ', ' + wdNewsDate(item)), wdNode('small', 'match-league', 'by ' + (item.author || 'High Command')));
  face.append(wdNewsArt(item), made.text);
  made.card.appendChild(face);
  return made.card;
}

// BWCL tables. Everything is entered on the website by admins and stored in
// Firestore: clan_roster/site-settings, field "bwcl". Example: bwcl.s66.C = list of clans.
// The highest season is the current one, the others are the archive.
// The list below is only the start content; saved tables always win.
var WD_BWCL_START = {
  s66: { C: [], D: [] },
  s65: { D: [
    { name: 'SAS', points: 40 },
    { name: 'White Dragon', points: 38, note: 'Promoted to Division\u00a0C' },
    { name: 'dB)-3', points: 36 },
    { name: 'Cwt)-3', points: 21 },
    { name: 'RED-3', points: 17 },
    { name: 'Shadow-2', points: -7 }
  ] }
};
var WD_BWCL_SIZE = 6;
var wdBwclCloud = {}, wdBwclSeason = 0, wdBwclEditing = '';

function wdBwclSeasons() {
  var keys = Object.keys(Object.assign({}, WD_BWCL_START, wdBwclCloud)).filter(function(key) { return /^s\d+$/.test(key); });
  return keys.map(function(key) {
    var tables = Object.assign({}, WD_BWCL_START[key], wdBwclCloud[key]);
    return { key: key, season: Number(key.slice(1)), divisions: Object.keys(tables).sort().map(function(name) {
      return { name: name, teams: Array.isArray(tables[name]) ? tables[name] : [] };
    }) };
  }).sort(function(a, b) { return b.season - a.season; });
}
function wdBwclTeams(division) {
  var teams = division.teams.length ? division.teams : [{ name: 'White Dragon', points: null }];
  var value = function(team) { return typeof team.points === 'number' ? team.points : -Infinity; };
  return teams.slice().sort(function(a, b) { return value(a) === value(b) ? 0 : value(b) - value(a); });
}
// Returns a promise, or null when saving is not possible yet.
function wdBwclSave(change, status) {
  // An empty roster collection must stay empty until the first roster import.
  if (!firebaseInitialized || !firestoreRosterSnapshotReceived || firestoreRosterIsEmpty) {
    status.textContent = 'Not saved. The roster has not loaded yet. Try again in a moment.';
    return null;
  }
  status.textContent = 'Saving\u2026';
  return firebase.firestore().collection('clan_roster').doc('site-settings').set({ bwcl: change }, { merge: true }).catch(function(error) {
    status.textContent = error && error.code === 'permission-denied' ? 'Not saved. Your account needs the Admin or Webmaster role.' : 'Not saved. Check your connection and try again.';
    throw error;
  });
}
function wdBwclOwn(name) { return /^(?:white\s*dragon|wd)(?:[\s-]*[abc])?$/i.test(name); }
function wdClanCard(team, place) {
  var own = wdBwclOwn(team.name), made = wdDeckCard(own ? 'clan' : 'open'), face = wdNode('div', 'pcard-face');
  var squad = own && team.name.match(/[\s-]([abc])$/i);
  if (own) made.card.classList.add('is-lead');
  if (place) made.art.appendChild(wdNode('b', 'dcard-place place-' + place, ['1st', '2nd', '3rd'][place - 1] || place + 'th'));
  made.art.appendChild(wdTeamLogo({ name: team.name, logo: squad ? WD_SQUAD_LOGOS['WD-' + squad[1].toUpperCase()] : own ? 'images/crest.png' : wdClanLogoPath(team.name) }));
  var points = wdNode('span', 'match-score', typeof team.points === 'number' ? String(team.points).replace('-', '−') : '–');
  if (typeof team.points === 'number') points.appendChild(wdNode('small', '', 'pts'));
  made.text.append(wdNode('strong', 'dcard-title', team.name), points);
  if (team.note) made.text.appendChild(wdNode('span', 'dcard-note', team.note));
  face.append(made.art, made.text); made.card.appendChild(face);
  return made.card;
}
function wdBwclInput(label, value, type) {
  var input = wdNode('input');
  input.setAttribute('aria-label', label); input.value = value; input.type = type || 'text'; input.maxLength = 60;
  return input;
}
function wdBwclActions(form, saveLabel) {
  var status = wdNode('p', 'league-status'), actions = wdNode('div', 'league-actions'), save = wdNode('button', 'winter-primary', saveLabel), cancel = wdNode('button', 'league-button', 'Cancel');
  status.setAttribute('role', 'status'); save.type = 'submit'; cancel.type = 'button';
  cancel.onclick = function() { wdBwclEditing = ''; wdDrawLeague(); };
  actions.append(save, cancel); form.append(status, actions);
  return { status: status, save: save };
}
function wdBwclRun(change, parts, done) {
  var saving = wdBwclSave(change, parts.status);
  if (!saving) return;
  parts.save.disabled = true;
  saving.then(function() {
    // Show the result at once; the live listener then sends the stored version.
    Object.keys(change).forEach(function(key) { wdBwclCloud[key] = Object.assign({}, wdBwclCloud[key], change[key]); });
    wdBwclEditing = ''; if (done) done(); wdDrawLeague();
  }, function() { parts.save.disabled = false; });
}
function wdBwclForm(season, division) {
  var form = wdNode('form', 'league-form'), rows = [], teams = wdBwclTeams(division);
  form.appendChild(wdNode('p', '', 'Enter the clans and their points. The table sorts itself. For our own team write White Dragon, WD-A, WD-B or WD-C. The note is optional, for example "Promoted".'));
  for (var i = 0; i < WD_BWCL_SIZE; i++) {
    var team = teams[i] || {}, row = wdNode('div', 'league-row');
    var name = wdBwclInput('Clan ' + (i + 1), team.name || ''), points = wdBwclInput('Points of clan ' + (i + 1), typeof team.points === 'number' ? team.points : '', 'number'), note = wdBwclInput('Note for clan ' + (i + 1), team.note || '');
    name.placeholder = 'Clan'; points.placeholder = 'Points'; points.step = '1'; note.placeholder = 'Note';
    row.append(name, points, note); form.appendChild(row); rows.push([name, points, note]);
  }
  var parts = wdBwclActions(form, 'Save table');
  form.onsubmit = function(event) {
    event.preventDefault();
    var change = {}; change[season.key] = {};
    change[season.key][division.name] = rows.filter(function(row) { return row[0].value.trim(); }).map(function(row) {
      var team = { name: row[0].value.trim(), points: row[1].value === '' ? null : Number(row[1].value) };
      if (row[2].value.trim()) team.note = row[2].value.trim();
      return team;
    });
    wdBwclRun(change, parts);
  };
  return form;
}
function wdBwclSeasonForm(seasons) {
  var form = wdNode('form', 'wd-form league-season'), number = wdBwclInput('Season number', seasons[0].season + 1, 'number'), boxes = wdNode('div', 'league-checks');
  form.appendChild(wdNode('h3', '', 'New season'));
  form.appendChild(wdNode('p', 'wd-form-hint', 'The new season opens first. The season before it moves to the archive.'));
  var label = wdNode('label', 'league-number', 'Season'); label.appendChild(number); form.appendChild(label);
  form.appendChild(wdNode('p', 'league-question', 'In which divisions does White Dragon play?'));
  ['A', 'B', 'C', 'D', 'E'].forEach(function(name) {
    var item = wdNode('label'), box = document.createElement('input');
    box.type = 'checkbox'; box.value = name; box.checked = seasons[0].divisions.some(function(division) { return division.name === name; });
    item.append(box, 'Division ' + name); boxes.appendChild(item);
  });
  form.appendChild(boxes);
  var parts = wdBwclActions(form, 'Add season');
  form.onsubmit = function(event) {
    event.preventDefault();
    var value = Number(number.value), chosen = Array.from(boxes.querySelectorAll('input:checked'));
    if (!Number.isInteger(value) || value < 1 || value > 999) { parts.status.textContent = 'Enter a season number.'; return; }
    if (seasons.some(function(season) { return season.season === value; })) { parts.status.textContent = 'Season ' + value + ' already exists.'; return; }
    if (!chosen.length) { parts.status.textContent = 'Choose at least one division.'; return; }
    var change = {}; change['s' + value] = {};
    chosen.forEach(function(box) { change['s' + value][box.value] = []; });
    wdBwclRun(change, parts, function() { wdBwclSeason = value; });
  };
  // The card at the side shows the new season while you choose.
  var frame = wdNode('div', 'admin-card'), inner = wdNode('div', 'admin-card-in'), preview = wdNode('div', 'admin-preview');
  function draw() {
    var chosen = Array.from(boxes.querySelectorAll('input:checked')).map(function(box) { return 'Division ' + box.value; });
    preview.replaceChildren(wdClanCard({ name: 'White Dragon', points: null, note: 'Season ' + (number.value || '?') }, 0));
    preview.querySelector('.match-score').remove();
    chosen.forEach(function(name) { preview.querySelector('.mcard-text').appendChild(wdNode('span', 'dcard-line', name)); });
  }
  form.addEventListener('input', draw); draw();
  preview.setAttribute('aria-hidden', 'true');
  inner.append(preview, form); frame.appendChild(inner);
  return frame;
}
async function wdBwclRemoveSeason(season) {
  if (!(await wdConfirm('Remove season ' + season.season + ' with all its tables?'))) return;
  var change = {}; change['bwcl.' + season.key] = firebase.firestore.FieldValue.delete();
  firebase.firestore().collection('clan_roster').doc('site-settings').update(change).then(function() {
    delete wdBwclCloud[season.key]; wdBwclSeason = 0; wdDrawLeague();
  }).catch(function(error) { alert('Season not removed: ' + (error && error.message || error)); });
}
function wdDrawLeague() {
  if (window.wdOverviewLeague) wdOverviewLeague();
  var box = document.getElementById('bwcl-standings');
  if (!box) return;
  var seasons = wdBwclSeasons(), season = seasons.find(function(entry) { return entry.season === wdBwclSeason; }) || seasons[0], current = season === seasons[0];
  var admin = Boolean(currentUser && isUserAdmin(currentUser.email));
  if (!admin) wdBwclEditing = '';
  document.getElementById('bwcl-title').textContent = 'BWCL season ' + season.season;
  document.getElementById('bwcl-lead').textContent = !current ? 'Final standings' :
    'White Dragon plays in ' + season.divisions.map(function(division) { return 'Division\u00a0' + division.name; }).join(' and ') + '.';
  var nav = document.getElementById('bwcl-seasons');
  nav.replaceChildren.apply(nav, seasons.map(function(entry) {
    var button = wdNode('button', '', 'Season ' + entry.season);
    button.type = 'button'; button.setAttribute('aria-pressed', String(entry === season));
    button.onclick = function() { wdBwclSeason = entry.season; wdBwclEditing = ''; wdDrawLeague(); };
    return button;
  }));
  function tool(label, run) { var button = wdNode('button', 'league-button', label); button.type = 'button'; button.onclick = run; return button; }
  if (admin && wdBwclEditing !== 'season') nav.appendChild(tool('Add season', function() { wdBwclEditing = 'season'; wdDrawLeague(); box.querySelector('input').focus(); }));
  if (admin && !WD_BWCL_START[season.key]) nav.appendChild(tool('Remove season ' + season.season, function() { wdBwclRemoveSeason(season); }));
  if (admin && wdBwclEditing === 'season') { box.replaceChildren(wdBwclSeasonForm(seasons)); return; }
  box.replaceChildren.apply(box, season.divisions.map(function(division) {
    var part = wdNode('section', 'league-division'), head = wdNode('div', 'league-head'), teams = wdBwclTeams(division);
    head.appendChild(wdNode('h3', '', 'Division ' + division.name));
    part.appendChild(head);
    if (admin && wdBwclEditing === division.name) { part.appendChild(wdBwclForm(season, division)); return part; }
    if (admin) {
      var edit = tool('Edit table', function() { wdBwclEditing = division.name; wdDrawLeague(); box.querySelector('.league-form input').focus(); });
      edit.setAttribute('aria-label', 'Edit table of Division ' + division.name);
      head.appendChild(edit);
    }
    // Places are shown as soon as one clan has points.
    var started = teams.some(function(team) { return typeof team.points === 'number' && team.points !== 0; }), deck = wdNode('div', 'deck clan-deck');
    teams.forEach(function(team, index) { deck.appendChild(wdClanCard(team, started && typeof team.points === 'number' ? index + 1 : 0)); });
    for (var i = teams.length; i < WD_BWCL_SIZE; i++) deck.appendChild(wdNode('div', 'clan-open', 'Clan to be announced'));
    part.appendChild(deck);
    return part;
  }));
}
// Called by the roster listener.
function wdBwclFromCloud(data) {
  wdBwclCloud = data && typeof data === 'object' ? data : {};
  if (!wdBwclEditing) wdDrawLeague();
}
wdDrawLeague();

// Calendar
function wdItemMatch(item) {
  return item.matchId ? getMatchesList().find(function(match) { return String(match.id) === String(item.matchId); }) : null;
}
function wdItemLook(item) {
  var match = wdItemMatch(item);
  if (!match) return { kind: 'clan', logo: wdTeamLogo(item.wdsl ? { name: 'White Dragon StarCraft League', logo: 'images/wdsl-logo.webp' } : { name: 'White Dragon', logo: 'images/crest.png' }) };
  var view = wdMatchView(match);
  return { kind: view.kind, view: view, logo: wdTeamLogo(view.teams[1]) };
}
function wdDayCard(button, date, items) {
  button.replaceChildren(wdNode('b', '', String(date.getDate())));
  if (!items.length) return;
  var look = wdItemLook(items[0]);
  button.classList.add('is-' + look.kind);
  button.appendChild(look.logo);
  if (items.length > 1) button.appendChild(wdNode('span', 'day-more', '+' + (items.length - 1)));
}
function wdItemThumb(item) {
  var look = wdItemLook(item), art = wdNode('span', 'day-thumb is-' + look.kind);
  art.appendChild(look.logo);
  return art;
}
function wdAgendaCard(item) {
  var look = wdItemLook(item), made = wdDeckCard(look.kind), face = wdNode('button', 'pcard-face');
  var parts = item.key.split('-').map(Number), date = new Date(parts[0], parts[1] - 1, parts[2]);
  face.type = 'button';
  face.onclick = function() { if (item.matchId) wdOpenMatch(item.matchId); else selectClanCalendarDay(item.key); };
  if (look.view) made.art = wdMatchArt(look.view); else made.art.appendChild(look.logo);
  made.text.append(wdNode('strong', 'dcard-title', item.title || 'Event'),
    wdNode('small', '', date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })));
  var when = wdItemWhen(item), local = wdLocalTime(when.instant);
  if (when.dual) made.text.appendChild(wdNode('small', '', when.dual.combined));
  if (local) { var own = wdNode('small'); own.append(wdNode('span', '', 'Your time:'), ' ', wdNode('span', '', local)); made.text.appendChild(own); }
  face.append(made.art, made.text); made.card.appendChild(face);
  return made.card;
}
function renderWDCalendarAgenda(items) {
  var list = document.getElementById('winter-agenda-list');
  if (list) {
    var coming = wdUpcomingCalendarItems(items, calendarDateKey(new Date()));
    list.className = 'deck agenda-deck';
    list.replaceChildren.apply(list, coming.slice(0, 3).map(wdAgendaCard));
    if (!coming.length) list.appendChild(wdNode('p', 'match-empty', 'No events planned yet.'));
    if (coming.length > 3) list.appendChild(wdNode('p', 'match-empty', (coming.length - 3) + ' more in the calendar.'));
  }
  winterRefreshNextMatch();
}

// Application: the card fills in while you type.
(function() {
  var form = document.getElementById('wd-application-form'), box = document.getElementById('apply-card');
  if (!form || !box) return;
  function draw() {
    var value = function(name) { return form.elements[name].value.trim(); }, mmr = value('mmr');
    box.replaceChildren(wdCard({ id: '', name: value('playerName') || 'Your name', race: value('race') || 'Random', rank: 'Privates', country: value('country') },
      { line: /^\d{1,5}$/.test(mmr) ? mmr + ' MMR' : '', still: true }));
  }
  form.addEventListener('input', draw); form.addEventListener('change', draw); form.addEventListener('reset', function() { setTimeout(draw); });
  draw();
})();

// Clan contacts: the member cards, each one opens a Discord chat.
function wdShowContacts() {
  var plain = function(text) { return String(text || '').replace(/\[WD\]$/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase(); };
  document.querySelectorAll('.contact-card').forEach(function(link) {
    var name = link.dataset.contact, member = getFullClanMembersList().find(function(item) { return plain(item.id) === plain(name) || plain(item.name) === plain(name); });
    var card = wdCard(member || { id: '', name: name, race: 'Random', rank: 'Privates', country: '' }, { line: '', still: true });
    // The whole card is one link, so nothing inside may be a link or a button.
    card.querySelectorAll('.pcard-zoom,.pcard-stream,.pcard-live').forEach(function(node) { node.remove(); });
    link.setAttribute('aria-label', 'Write to ' + (member ? wdCardName(member) : name) + ' on Discord');
    link.replaceChildren(card);
  });
  document.getElementById('clan-apply-dialog').showModal();
}
