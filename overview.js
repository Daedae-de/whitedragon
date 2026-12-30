function wdRecordedMatchResult(match,today) {
  if(!match)return null;
  var date=parseClanDate(match.week);if(!date||calendarDateKey(date)>today)return null;
  var state=String(match.resultType||'').trim().toUpperCase();
  if(/^(CANCELLED|CANCELED|POSTPONED)$/.test(state))return null;
  var number=String(match.score||'').match(/\b(\d+)\s*[-:–]\s*(\d+)\b/);
  var score=number?number[1]+' – '+number[2]:'';
  if(/^(WIN|LOSS|DRAW)$/.test(state))return {outcome:state,score:score,statusPending:false};
  if(!/^(UPCOMING|PENDING)$/.test(state)||!number)return null;
  var sets=Array.isArray(match.sets)?match.sets:typeof match.sets==='string'?match.sets.split(/\r?\n/):[];
  sets=sets.filter(function(set){return typeof set!=='string'||set.trim();});
  if(!sets.length||!sets.every(function(set){return Boolean(wdParseStatsSet(set));}))return null;
  return {outcome:Number(number[1])>Number(number[2])?'WIN':Number(number[1])<Number(number[2])?'LOSS':'DRAW',score:score,statusPending:true};
}
function wdLatestCompletedMatch(matches, today) {
  return (Array.isArray(matches)?matches:[]).filter(function(match){
    return Boolean(wdRecordedMatchResult(match,today));
  }).slice().sort(function(a,b){return parseClanDate(b.week)-parseClanDate(a.week)||String(a.id||'').localeCompare(String(b.id||''));})[0] || null;
}
function wdNextMatchDetails(match, events) {
  var date = parseClanDate(match.week);
  var key = date ? calendarDateKey(date) : '';
  var title = String(match.title || '').trim();
  var sides = title.split(/\s+(?:vs\.?|versus|v\.)\s+/i);
  var isWD = function(value) { return /^(?:white\s*dragon|wd)(?:\s*\[wd\]|[\s-]*[abc])?$/i.test(value.trim()); };
  var opponent = sides.length === 2 && (isWD(sides[0]) || isWD(sides[1])) ? (isWD(sides[0]) ? sides[1] : sides[0]).trim() : '';
  var norm = function(value) { return String(value || '').toLowerCase().replace(/[^a-z0-9]/g,''); };
  var linked = (events || []).filter(function(event) {
    if (!key || event.date !== key) return false;
    return event.matchId ? String(event.matchId) === String(match.id) : norm(event.title) === norm(title);
  });
  var note = String(match.note || '');
  var zone = String(match.tz || match.timezone || '').toUpperCase();
  var time = typeof match.time === 'string' ? match.time : '';
  if (!time && linked.length === 1) { time = linked[0].time || ''; zone = String(linked[0].tz || '').toUpperCase(); }
  if (!time) {
    var found = note.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(CET|CEST|EST|EDT|ET)\b/i);
    if (found) {
      var hour = Number(found[1]), minute = Number(found[2] || 0), period = (found[3] || '').toLowerCase();
      if ((!period && hour < 24 || period && hour >= 1 && hour <= 12) && minute < 60) {
        if (period) hour = hour % 12 + (period === 'pm' ? 12 : 0);
        time = String(hour).padStart(2,'0') + ':' + String(minute).padStart(2,'0'); zone = found[4].toUpperCase();
      }
    }
  }
  var dual = null;
  if (key && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) && /^(CET|CEST|EST|EDT|ET)$/.test(zone)) {
    dual = wdMatchDualTime(key, time, /^(EST|EDT|ET)$/.test(zone) ? 'EST' : 'CET');
  }
  var maps = [];
  if (typeof match.maps === 'string' && match.maps.trim()) maps.push(match.maps.trim());
  if (Array.isArray(match.maps)) match.maps.forEach(function(map) { if (typeof map === 'string' && map.trim()) maps.push(map.trim()); });
  if (!maps.length) {
    var pattern = /\b([12](?:v|n)[12])\s*(?:MOTW|maps?)\s*:\s*([^|\n]+)/gi, item;
    while ((item = pattern.exec(note))) maps.push(item[1].replace(/n/i,'v') + ': ' + item[2].trim());
    if (!maps.length) { var plain = note.match(/\bmaps?\s*:\s*([^\n]+)/i); if (plain) maps.push(plain[1].trim()); }
  }
  return { date:date, dateKey:key, opponent:opponent, title:title, maps:maps, dual:dual };
}

// Squad or clan crest on both sides, with the score or "vs" between them.
function wdTeamsRow(match, middle) {
  var row = wdNode('div', 'ov-teams'), sides = wdMatchTeams(match).map(function(side) {
    var team = wdNode('div', 'ov-team');
    team.append(wdTeamLogo(side), wdNode('strong', '', side.name));
    return team;
  });
  row.append(sides[0], middle, sides[1]);
  return row;
}
// Splits a stored set line such as "#1 1v1 | Map | [T] Name 2 - 0 Name [Z] | W".
function wdReadSet(raw) {
  raw = wdNormalizePlayerName(raw);
  var line = String(raw || '').trim();
  var type = line.match(/^(?:#\d+\s+)?([12][vn][12])\b/i);
  var end = line.match(/\|\s*(WIN|LOSS|W|L)\s*$/i);
  var body = line.replace(/\|\s*(?:WIN|LOSS|W|L)\s*$/i, '');
  if (type) body = body.slice(type[0].length);
  var map = body.match(/^\s*\|([^|]*)\|/);
  if (map) body = body.slice(map[0].length);
  var score = body.match(/\s(\d+)\s*[-:–]\s*(\d+)\s/);
  if (!type || !score) return null;
  var clean = function(text) { return text.replace(/\[\s*[PTZRU](?:\s*\/?\s*[PTZRU])?\s*\]/gi, '').replace(/\s*(?:\[wd\])/gi, '').replace(/^[\s|]+|[\s|]+$/g, ''); };
  var races = function(text) { return Array.from(text.matchAll(/\[\s*([PTZRU])(?:\s*\/?\s*([PTZRU]))?\s*\]/gi)).flatMap(function(hit) { return [hit[1], hit[2]]; }).filter(Boolean).map(function(letter) { return letter.toUpperCase(); }); };
  return { map: map ? map[1].trim() : '', leftRaces: races(body.slice(0, score.index)), rightRaces: races(body.slice(score.index + score[0].length)), type: type[1].toLowerCase().replace('n', 'v'), left: clean(body.slice(0, score.index)), right: clean(body.slice(score.index + score[0].length)),
    score: score[1] + ' – ' + score[2], win: end ? /^W/i.test(end[1]) : Number(score[1]) > Number(score[2]) };
}
function wdRenderLastMatch() {
  var box = document.getElementById('overview-last-match');
  if (!box) return;
  box.replaceChildren();
  var today = calendarDateKey(new Date());
  var match = wdLatestCompletedMatch(getMatchesList(), today);
  if (!match) { box.appendChild(wdNode('p', 'winter-empty', 'No completed match yet.')); return; }
  var result = wdRecordedMatchResult(match, today), label = { WIN: 'Win', LOSS: 'Loss', DRAW: 'Draw' }[result.outcome];
  box.appendChild(wdTeamsRow(match, wdNode('p', 'ov-score' + (result.outcome === 'LOSS' ? ' is-loss' : ''), result.score || label)));
  box.appendChild(wdNode('p', 'ov-meta', [label, match.category, parseClanDate(match.week).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })].filter(Boolean).join(', ')));
  var sets = (Array.isArray(match.sets) ? match.sets : String(match.sets || '').split(/\r?\n/)).map(wdReadSet).filter(Boolean);
  if (sets.length) {
    var list = wdNode('ul', 'ov-sets');
    sets.forEach(function(set) {
      var row = wdNode('li', set.win ? 'is-win' : 'is-loss');
      row.append(wdNode('strong', 'is-wd', set.left), wdNode('b', '', set.score), wdNode('span', '', set.right));
      list.appendChild(row);
    });
    box.appendChild(list);
  }
  var button = wdNode('button', 'wd-ghost', 'Match details');
  button.type = 'button'; button.onclick = function() { wdOpenMatch(match.id); };
  box.appendChild(button);
}
function winterRefreshNextMatch() {
  wdRenderLastMatch();
  var box = document.getElementById('winter-next-content');
  if (!box) return;
  box.replaceChildren();
  var today = new Date(); today.setHours(0, 0, 0, 0);
  var time = function(match) { var date = parseClanDate(match.week); return date ? date.getTime() : Infinity; };
  var next = firestoreMatches.filter(function(match) {
    var date = parseClanDate(match.week);
    return String(match.resultType || '').trim().toUpperCase() === 'UPCOMING' && (!date || date >= today);
  }).sort(function(a, b) { return time(a) - time(b); })[0];
  if (!next) {
    box.appendChild(wdNode('p', 'ov-none', 'Nothing scheduled yet.'));
    box.appendChild(wdNode('p', 'ov-meta', 'Meet us in the channel Op White-Dragon for an in-house game.'));
    return;
  }
  var details = wdNextMatchDetails(next, typeof clanEvents !== 'undefined' ? clanEvents : []);
  box.appendChild(wdTeamsRow(next, wdNode('span', 'ov-vs', 'vs')));
  var facts = wdNode('dl', 'ov-facts');
  var fact = function(label, value) { var group = wdNode('div'); group.append(wdNode('dt', '', label), wdNode('dd', '', value)); facts.appendChild(group); };
  var days = details.date ? Math.round((new Date(details.date).setHours(0, 0, 0, 0) - today) / 86400000) : null;
  fact('Date', details.date ? details.date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) + (days === 0 ? ' (today)' : days === 1 ? ' (tomorrow)' : ', in ' + days + ' days') : 'To be confirmed');
  fact('Time', details.dual ? details.dual.combined : 'To be confirmed');
  var local = details.dual ? wdLocalTime(details.dual.instant) : '';
  if (local) fact('Your time', local);
  fact('Maps', details.maps.length ? details.maps.join(', ') : 'To be confirmed');
  box.appendChild(facts);
  var button = wdNode('button', 'wd-ghost', 'Match details');
  button.type = 'button'; button.onclick = function() { wdOpenMatch(next.id); };
  var row = wdNode('div', 'ov-actions'), save = wdNode('button', 'wd-ghost', 'Add to my calendar');
  save.type = 'button';
  save.onclick = function() { var item = calendarItems().find(function(entry) { return entry.matchId === next.id; }); if (item) wdSaveIcs(item); };
  row.append(button); if (details.date) row.append(save);
  box.appendChild(row);
}

function wdUpcomingCalendarItems(allItems, today) {
  return (Array.isArray(allItems)?allItems:[]).filter(function(item){
    if(!item || !/^\d{4}-\d{2}-\d{2}$/.test(String(item.key||'')) || item.key<today)return false;
    if(item.kind==='match')return /^(UPCOMING|PENDING)$/i.test(String(item.result||'UPCOMING').trim());
    return !/^(CANCELLED|CANCELED|COMPLETED|POSTPONED)$/i.test(String(item.result||item.status||'').trim());
  }).slice().sort(function(a,b){return a.key.localeCompare(b.key)||(Number(a.time)||0)-(Number(b.time)||0)||String(a.title||'').localeCompare(String(b.title||''));});
}

(function() {
  var tools = document.getElementById('winter-account-tools');
  var auth = document.getElementById('floatingAuthBtn');
  var privacy = document.getElementById('floatingPrivacyBtn');
  var traffic = document.getElementById('traffic-monitor-hud');
  if (auth) tools.prepend(auth);
  var footer = document.getElementById('winter-footer-tools');
  if (traffic) footer.appendChild(traffic);
  if (privacy) footer.appendChild(privacy);
  var register = document.getElementById('winter-register');
  register.onclick = function() {
    openAuthModal();
    if (!currentReplayUser()) switchAuthView('register');
  };
  function authChanged() { register.hidden = Boolean(currentReplayUser()); }
  if (auth) new MutationObserver(authChanged).observe(auth, { childList:true, subtree:true, attributes:true, attributeFilter:['class'] });
  authChanged();
  renderClanCalendar();
})();
