// Guest login for players without an account, and scores that the opponent confirms.
// Firestore: wdsl_guests/{code} (who a code belongs to), wdsl_sessions/{uid} (a browser
// that entered a code) and wdsl_results/{match} (public, the state of a sent score).

// ---- Guest codes ----
// No signs that look alike: 0 O 1 I L.
var WDSL_SIGNS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function wdslNewCode() { var code = ''; while (code.length < 8) code += WDSL_SIGNS[wdslRandom() % WDSL_SIGNS.length]; return code; }
function wdslShowCode(code) { return code.slice(0, 4) + '-' + code.slice(4); }
function wdslKeep(name, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(name) || 'null');
    if (value) localStorage.setItem(name, JSON.stringify(value)); else localStorage.removeItem(name);
  } catch (error) {}
  return null;
}
function wdslSaveCode(season, player, code) {
  return wdslDb('wdsl_guests').doc(code || wdslNewCode()).set({ season: season.id, player: player });
}
function wdslDropCodes(season, player) {
  (wdsl.guests || []).filter(function(entry) { return entry.season === season.id && (!player || entry.player === player); }).forEach(function(entry) { wdslDb('wdsl_guests').doc(entry.id).delete().catch(function() {}); });
}

// ---- Who is playing here? ----
// A clan member with an account, or a guest with a code.
function wdslMe(season) {
  var user = currentReplayUser(), member = user && isClanWriter(user) && wdslOwnPlayer(season), guest = wdsl.guest;
  return member || guest && season && guest.season === season.id && season.players.find(function(player) { return player.id === guest.player; }) || null;
}
// Guests write with their own anonymous login, so that the login of a member stays untouched.
function wdslGuestApp() { try { return firebase.app('wdslGuest'); } catch (error) { return firebase.initializeApp(firebaseConfig, 'wdslGuest'); } }
function wdslPen(season) {
  var user = currentReplayUser();
  if (wdslStaff() || user && isClanWriter(user) && wdslOwnPlayer(season) || !wdsl.guest) return { db: firebase.firestore(), uid: firebase.auth().currentUser.uid, guest: false };
  return { db: wdslGuestApp().firestore(), uid: wdsl.guest.uid, guest: true };
}
async function wdslGuestEnter(code) {
  var found = await wdslDb('wdsl_guests').doc(code).get();
  if (!found.exists) return false;
  var data = found.data(), app = wdslGuestApp(), login = await app.auth().signInAnonymously(), uid = login.user.uid;
  await app.firestore().collection('wdsl_sessions').doc(uid).set({ code: code, season: data.season, player: data.player, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
  wdsl.guest = { code: code, season: data.season, player: data.player, uid: uid };
  wdslKeep('wdsl_guest', { code: code }); wdslShow();
  return true;
}
function wdslGuestLeave() {
  var guest = wdsl.guest;
  wdsl.guest = null; wdslKeep('wdsl_guest', null); wdslShow();
  if (guest) wdslGuestApp().firestore().collection('wdsl_sessions').doc(guest.uid).delete().catch(function() {});
}
function wdslGuestDialog(season) {
  var made = wdslDialog('Guest login', season, null), form = wdNode('form', 'wd-form day-form'), fields = wdNode('div', 'wd-fields'), cell = wdNode('div', 'is-full'), label = wdNode('label', '', 'Guest code'), input = document.createElement('input');
  var hint = wdNode('p', 'wd-form-hint', 'You get the code with your registration or from a league admin.'), actions = wdNode('div', 'notice-actions'), enter = wdNode('button', 'winter-primary', 'Log in'), saved = wdslKeep('wdsl_code');
  made.card.querySelector('.score-names').replaceChildren(wdNode('span', '', 'For players without an account on this website.'));
  input.id = 'wdsl-code'; label.htmlFor = input.id; input.required = true; input.maxLength = 12; input.autocomplete = 'off'; input.spellcheck = false; input.placeholder = 'e.g. K7PM-4XQD'; input.className = 'code-field';
  if (saved && saved.season === season.id) input.value = wdslShowCode(saved.code);
  hint.setAttribute('role', 'status'); enter.type = 'submit';
  cell.append(label, input); fields.appendChild(cell); actions.append(enter, wdslButton('Cancel', 'league-button', function() { made.dialog.close(); }));
  form.append(fields, hint, actions); made.card.appendChild(form);
  form.onsubmit = function(event) {
    event.preventDefault();
    var code = input.value.toUpperCase().replace(/[^A-Z0-9]/g, ''), wrong = 'This code does not work. Check it. If your registration is new, an admin has to confirm it first.';
    if (!/^[A-Z2-9]{8}$/.test(code)) { hint.textContent = wrong; return; }
    enter.disabled = true;
    wdslGuestEnter(code).then(function(done) { if (done) made.dialog.close(); else { enter.disabled = false; hint.textContent = wrong; } }, function(error) { console.warn('Guest login:', error); enter.disabled = false; hint.textContent = 'The login did not work. Please try again later.'; });
  };
  made.dialog.showModal();
}
// The line below the league rules: log in, or who is logged in.
function wdslGuestLine(season) {
  var box = document.getElementById('wdsl-login'), user = currentReplayUser(), me = wdslMe(season);
  if (!box) return;
  box.hidden = !season || season.status === 'finished' || Boolean(user && isClanWriter(user));
  if (box.hidden) { box.replaceChildren(); return; }
  if (me) {
    var name = wdNode('span', 'login-name'); name.append(wdNode('span', '', 'Logged in as'), ' ', wdNode('strong', 'live-name', me.name));
    box.replaceChildren(name, wdslButton('Log out', 'league-button', wdslGuestLeave));
  } else box.replaceChildren(wdslButton('Guest login', 'league-button', function() { wdslGuestDialog(season); }), wdNode('span', 'login-name', 'For players without an account: enter match days and scores.'));
}

// ---- Codes, for the admins ----
function wdslCodesDialog(season) {
  var made = wdslDialog('Guest codes', season, null), list = wdNode('ul', 'code-list'), actions = wdNode('div', 'notice-actions');
  made.card.querySelector('.score-names').remove();
  function row(player) {
    var entry = (wdsl.guests || []).find(function(guest) { return guest.season === season.id && guest.player === player.id; }), item = wdNode('li'), text = wdNode('div'), contact = (wdsl.contacts[season.id + '-' + player.id] || {}).discord;
    text.append(wdNode('strong', 'live-name', player.name));
    if (contact) { var line = wdNode('span'); line.append(wdNode('span', '', 'Discord:'), ' ', wdNode('span', 'live-name', contact)); text.appendChild(line); }
    item.appendChild(text);
    function show(code) {
      var copy = wdslButton('Copy message', 'league-button', function() {
        var message = 'Hi ' + player.name + '! You are confirmed for WDSL season ' + season.number + '.\nYour guest code: ' + wdslShowCode(code) + '\nOpen https://whitedragonclan.com/#wdsl, click "Guest login" and enter the code. Then you enter your match days and scores yourself and confirm the scores of your opponents.\nPlease keep the code private.';
        var done = function() { copy.textContent = 'Copied'; setTimeout(function() { copy.textContent = 'Copy message'; }, 2000); };
        navigator.clipboard.writeText(message).then(done, function() { window.prompt('Copy message', message); });
      });
      item.append(wdNode('code', 'live-name', wdslShowCode(code)), copy);
    }
    function make() { var code = wdslNewCode(); return wdslSaveCode(season, player.id, code).then(function() { show(code); }, wdslError); }
    if (entry) show(entry.id);
    else if (!player.memberId) make();
    else { var create = wdslButton('Create code', 'league-button', function() { create.remove(); make(); }); item.appendChild(create); }
    return item;
  }
  season.players.slice().sort(function(a, b) { return Boolean(a.memberId) - Boolean(b.memberId) || a.name.localeCompare(b.name); }).forEach(function(player) { list.appendChild(row(player)); });
  actions.appendChild(wdslButton('Close', 'league-button', function() { made.dialog.close(); }));
  made.card.classList.add('is-wide');
  made.card.append(wdNode('p', 'wd-form-hint', 'Send each guest their own message on Discord, not in a public channel. Clan members with an account do not need a code.'), list, actions);
  made.dialog.showModal();
}

// ---- Scores: one player sends, the other confirms ----
function wdslPlace(key) { var part = key.split('-'); return { season: part[0], round: Number(part[1]), match: Number(part[2]) }; }
function wdslResultFor(season, roundIndex, matchIndex) {
  var key = wdslMatchKey(season, roundIndex, matchIndex), entry = (wdsl.results || {})[key];
  return entry && !season.rounds[roundIndex].matches[matchIndex].w ? entry : null;
}
// Confirmed scores count at once for everybody. The browser of the next admin writes them into the season.
function wdslMerge(list) {
  return list.map(function(season) {
    var keys = Object.keys(wdsl.results || {}).filter(function(key) {
      var place = wdslPlace(key), round = season.rounds[place.round], match = round && round.matches[place.match], entry = wdsl.results[key];
      return place.season === season.id && match && !match.w && (entry.status === 'ok' || entry.status === 'done') && (entry.by === match.a || entry.by === match.b);
    });
    if (!keys.length) return season;
    var rounds = wdslCopy(season.rounds);
    keys.forEach(function(key) {
      var place = wdslPlace(key), match = rounds[place.round].matches[place.match], entry = wdsl.results[key];
      match.sa = entry.a; match.sb = entry.b; match.w = entry.a > entry.b ? match.a : match.b;
      match.date = calendarDateKey(entry.updatedAt && entry.updatedAt.toDate ? entry.updatedAt.toDate() : new Date());
    });
    return Object.assign({}, season, { rounds: rounds });
  });
}
function wdslSeasonsChanged() {
  wdsl.seasons = wdslMerge(wdsl.raw || []);
  wdslShow(); renderClanCalendar(); renderOverviewPointsRanking(); refreshOpenDossierStats();
  wdslSettle();
}
// Resolves to false when only an admin can confirm.
function wdslSendResult(season, roundIndex, matchIndex, score, replays) {
  var key = wdslMatchKey(season, roundIndex, matchIndex), pen = wdslPen(season), me = wdslMe(season), time = firebase.firestore.FieldValue.serverTimestamp();
  var report = pen.db.collection('wdsl_reports').doc(), batch = pen.db.batch();
  var data = { season: season.id, match: key, a: score[0], b: score[1], replays: replays, by: me.name.slice(0, 80), player: me.id, uid: pen.uid, createdAt: time };
  batch.set(report, data);
  batch.set(pen.db.collection('wdsl_results').doc(key), { season: season.id, a: score[0], b: score[1], by: me.id, status: 'open', replays: replays.length, report: report.id, uid: pen.uid, updatedAt: time });
  return batch.commit().then(function() { return true; }, function(error) {
    if (pen.guest || error.code !== 'permission-denied') throw error;
    return pen.db.collection('wdsl_reports').add(data).then(function() { return false; });
  });
}
function wdslAnswer(season, key, status) {
  return wdslPen(season).db.collection('wdsl_results').doc(key).update({ status: status, checkedAt: firebase.firestore.FieldValue.serverTimestamp() }).then(function() { alert(status === 'ok' ? 'Score confirmed.' : 'Your opponent sees that the score is not correct.'); }, wdslError);
}
// The line below an own match: waiting, confirm, or not correct.
function wdslAnswerLine(season, roundIndex, matchIndex) {
  var entry = wdslResultFor(season, roundIndex, matchIndex), me = wdslMe(season), staff = wdslStaff(), match = season.rounds[roundIndex].matches[matchIndex];
  if (!entry || staff && entry.status !== 'no' || !staff && !wdslMine(season, match)) return null;
  var line = wdNode('div', 'answer-line'), mine = me && entry.by === me.id, text = wdNode('span');
  line.appendChild(text);
  if (staff) { text.textContent = 'The players do not agree about this score.'; return line; }
  if (entry.status === 'no') { text.textContent = mine ? 'Your opponent says that this score is not correct. Send the right score or ask a league admin.' : 'You said that this score is not correct. Send the right score or ask a league admin.'; return line; }
  if (entry.status !== 'open') return null;
  if (mine) { text.textContent = 'Score sent. Your opponent has to confirm it.'; return line; }
  var a = wdslPlayer(season, match.a), b = wdslPlayer(season, match.b), round = season.rounds[roundIndex], buttons = wdNode('span', 'answer-buttons'), key = wdslMatchKey(season, roundIndex, matchIndex);
  text.append(wdNode('span', '', 'Your opponent reports:'), ' ', wdNode('b', '', round.league ? (entry.a > entry.b ? a : b).name + ' won' : entry.a + ' – ' + entry.b));
  var answer = function(status) { return function() { buttons.querySelectorAll('button').forEach(function(node) { node.disabled = true; }); wdslAnswer(season, key, status); }; };
  buttons.append(wdslButton('Confirm', 'winter-primary', answer('ok')), wdslButton('Not correct', 'league-button', answer('no')));
  line.appendChild(buttons); line.classList.add('is-question');
  return line;
}
// The score of the opponent waits for an answer: no second report.
function wdslMustAnswer(season, roundIndex, matchIndex) {
  var entry = wdslResultFor(season, roundIndex, matchIndex), me = wdslMe(season);
  return Boolean(entry && me && entry.status === 'open' && entry.by !== me.id);
}
function wdslDropResults(season, roundIndex) {
  Object.keys(wdsl.results || {}).forEach(function(key) { var place = wdslPlace(key); if (place.season === season.id && place.round === roundIndex) wdslDropReports(key); });
}
// Admins only, without a click: replays go to the archive, the scores into the season.
async function wdslSettle() {
  if (!wdslStaff() || wdsl.settling || !wdsl.raw || !wdsl.results || !wdsl.reportsReady) return;
  var now = Date.now(), done = [], keys = Object.keys(wdsl.results).filter(function(key) { var entry = wdsl.results[key]; return entry.status === 'ok' || entry.status === 'done' && !(now - entry.claimedAt < 600000); });
  if (!keys.length) return;
  wdsl.settling = true;
  try {
    for (var index = 0; index < keys.length; index++) {
      var key = keys[index], place = wdslPlace(key), season = wdsl.raw.find(function(entry) { return entry.id === place.season; }), round = season && season.rounds[place.round], match = round && round.matches[place.match], entry = wdsl.results[key];
      if (!entry) continue;
      if (!match || match.w && (match.sa !== entry.a || match.sb !== entry.b)) { wdslDropReports(key); continue; }
      // Two admins at the same time: only one of them goes on.
      var mine = await firebase.firestore().runTransaction(async function(change) {
        var ref = wdslDb('wdsl_results').doc(key), fresh = await change.get(ref), data = fresh.exists && fresh.data();
        if (!data || data.status !== 'ok' && !(data.status === 'done' && !(now - data.claimedAt < 600000))) return false;
        change.update(ref, { status: 'done', claimedAt: now }); return true;
      });
      if (!mine) continue;
      var report = wdsl.reports.find(function(item) { return item.id === entry.report; }), files = report && !match.replays ? wdslReportFiles(report) : [];
      await wdslPublishReplays(season, place.round, place.match, files);
      done.push({ key: key, place: place, entry: entry, files: files.length });
    }
    var ids = done.map(function(item) { return item.place.season; }).filter(function(id, at, all) { return all.indexOf(id) === at; });
    for (var at = 0; at < ids.length; at++) {
      var target = wdsl.raw.find(function(entry) { return entry.id === ids[at]; }), rounds = wdslCopy(target.rounds), mineNow = done.filter(function(item) { return item.place.season === ids[at]; });
      mineNow.forEach(function(item) { wdslApply(rounds, item.place.round, item.place.match, [item.entry.a, item.entry.b], item.files); });
      await wdslDb('wdsl_seasons').doc(target.id).set(wdslRoundsChange(rounds), { merge: true });
      mineNow.forEach(function(item) { wdslDropReports(item.key); });
    }
  } catch (error) { console.warn('Confirmed scores could not be saved yet:', error); }
  wdsl.settling = false;
}
function wdslResultsListener() {
  wdslDb('wdsl_results').onSnapshot(function(snapshot) {
    wdsl.results = {}; snapshot.docs.forEach(function(doc) { wdsl.results[doc.id] = doc.data(); });
    if (wdsl.raw) wdslSeasonsChanged();
  }, function() {});
  var saved = wdslKeep('wdsl_guest');
  if (saved && saved.code) wdslGuestEnter(saved.code).then(function(done) { if (!done) wdslKeep('wdsl_guest', null); }, function() {});
}
