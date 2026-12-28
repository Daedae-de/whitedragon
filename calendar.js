// The calendar on the overview. Matches come from the Matches tab (clan_matches),
// everything else from clan_events. Admins plan both here, in one form.
var WD_MATCH_TYPES = { 'Clan League': true, 'Clan Match': true };

function wdIsStaffNow() {
  var user = (typeof firebase !== 'undefined' && firebase.auth && firebase.auth().currentUser) || currentUser;
  return Boolean(user && isStaffUser(user));
}
// The stored date, time and zone of an entry, and the exact moment if a time is set.
function wdItemWhen(item) {
  var match = wdItemMatch(item), event = item.eventId && clanEvents.find(function(entry) { return entry.id === item.eventId; });
  var source = item.wdsl || (match && match.time ? match : event || match || {});
  var time = /^\d{2}:\d{2}$/.test(source.time || '') ? source.time : '';
  var dual = time ? wdMatchDualTime(item.key, time, String(source.tz || 'CET').toUpperCase()) : null;
  return { dual: dual, instant: dual ? dual.instant : null, note: String(source.note || '') };
}
// For visitors who live neither in Germany nor on the US East Coast.
function wdLocalTime(instant) {
  if (!instant) return '';
  var date = new Date(instant), clock = function(zone) {
    return new Intl.DateTimeFormat('en-GB', Object.assign({ day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, zone ? { timeZone: zone } : {})).format(date);
  };
  if (clock() === clock('Europe/Berlin') || clock() === clock('America/New_York')) return '';
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ', ' + date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}
function wdItemOpen(item) {
  return item.kind === 'match' ? /^(UPCOMING|PENDING)$/i.test(String(item.result || 'UPCOMING').trim()) : true;
}
function wdDayItems(key) {
  return calendarItems().filter(function(item) { return item.key === key; }).map(function(item) { return { item: item, at: wdItemWhen(item).instant || Infinity }; })
    .sort(function(a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; }).map(function(entry) { return entry.item; });
}

// ---- Month ----
function shiftClanCalendar(step) {
  clanCalendarCursor = step ? new Date(clanCalendarCursor.getFullYear(), clanCalendarCursor.getMonth() + step, 1) : new Date();
  renderClanCalendar();
}
function renderClanCalendar() {
  var grid = document.getElementById('wd-cal-grid'), title = document.getElementById('wd-cal-title');
  if (!grid || !title || typeof getMatchesList !== 'function') return;
  var now = new Date(), today = calendarDateKey(now), year = clanCalendarCursor.getFullYear(), month = clanCalendarCursor.getMonth();
  var modal = document.getElementById('wd-cal-modal'), open = modal.style.display === 'flex', items = calendarItems();
  if (!selectedCalendarKey) selectedCalendarKey = today;
  title.textContent = clanCalendarCursor.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  document.getElementById('wd-cal-today').hidden = year === now.getFullYear() && month === now.getMonth();
  var lead = (new Date(year, month, 1).getDay() + 6) % 7, days = new Date(year, month + 1, 0).getDate();
  var cells = Math.ceil((lead + days) / 7) * 7, nodes = [];
  for (var cell = 0; cell < cells; cell++) {
    var number = cell - lead + 1, date = new Date(year, month, number), key = calendarDateKey(date), button = document.createElement('button');
    var entries = items.filter(function(item) { return item.key === key; });
    button.type = 'button'; button.className = 'wd-cal-day';
    button.classList.toggle('is-out', number < 1 || number > days);
    button.classList.toggle('is-today', key === today);
    button.classList.toggle('is-selected', open && key === selectedCalendarKey);
    button.classList.toggle('has-mark', entries.length > 0);
    wdDayCard(button, date, entries);
    if (entries.length) button.setAttribute('aria-label', key + ': ' + entries.map(function(item) { return item.title; }).join(', '));
    button.onclick = wdDayClick.bind(null, key);
    nodes.push(button);
  }
  grid.replaceChildren.apply(grid, nodes);
  renderWDCalendarAgenda(items);
  if (open) renderCalendarModal();
}
// A day with one finished match opens the match at once. An empty day is only
// useful for admins, who can add something there.
function wdDayClick(key) {
  var items = wdDayItems(key), staff = wdIsStaffNow();
  if (!staff && !items.length) return;
  if (!staff && items.length === 1 && items[0].matchId && !wdItemOpen(items[0])) { wdOpenMatch(items[0].matchId); return; }
  selectClanCalendarDay(key);
}

// ---- Day window ----
function selectClanCalendarDay(key) {
  selectedCalendarKey = key;
  resetClanEventForm();
  document.getElementById('wd-cal-modal').style.display = 'flex';
  wdShowEventForm(!wdDayItems(key).length);
  renderClanCalendar();
}
function closeCalendarModal() {
  document.getElementById('wd-cal-modal').style.display = 'none';
  renderClanCalendar();
}
function wdDayButton(label, className, run) {
  var button = wdNode('button', 'wd-cal-textbtn' + (className ? ' ' + className : ''), label);
  button.type = 'button'; button.onclick = run;
  return button;
}
function wdEditMatchFromCalendar(id) {
  closeCalendarModal(); switchTab('matches'); editMatchRecord(id);
  document.getElementById('admin-match-terminal').scrollIntoView({ block: 'start' });
}
function renderCalendarModal() {
  var list = document.getElementById('wd-cal-modal-list'), heading = document.getElementById('wd-cal-modal-title');
  if (!list || !heading || !selectedCalendarKey) return;
  var parts = selectedCalendarKey.split('-').map(Number), today = calendarDateKey(new Date()), staff = wdIsStaffNow(), items = wdDayItems(selectedCalendarKey);
  heading.textContent = new Date(parts[0], parts[1] - 1, parts[2]).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  list.replaceChildren();
  if (!items.length) list.appendChild(wdNode('p', '', 'Nothing scheduled.'));
  items.forEach(function(item) {
    var when = wdItemWhen(item), match = wdItemMatch(item), coming = wdItemOpen(item) && item.key >= today, local = coming ? wdLocalTime(when.instant) : '';
    var entry = wdNode('div', 'day-entry'), row = wdNode(item.matchId || item.wdsl ? 'button' : 'div', 'day-row'), text = wdNode('span', 'day-text'), actions = wdNode('div', 'day-actions');
    text.append(wdNode('em', '', calendarCategoryLabel(item)), wdNode('strong', '', item.title));
    if (match && !wdItemOpen(item)) { var view = wdMatchView(match); text.appendChild(wdNode('b', 'day-score is-' + view.kind, view.label + ' ' + view.big)); }
    if (when.dual) text.appendChild(wdNode('span', '', when.dual.combined));
    if (local) { var own = wdNode('span', 'day-local'); own.append(wdNode('span', '', 'Your time:'), ' ', wdNode('b', '', local)); text.appendChild(own); }
    if (when.note) text.appendChild(wdNode('span', 'day-note', when.note));
    row.append(wdItemThumb(item), text);
    if (item.matchId || item.wdsl) {
      row.type = 'button'; row.onclick = function() { if (item.wdsl) { closeCalendarModal(); switchTab('wdsl'); } else wdOpenMatch(item.matchId); };
      row.appendChild(wdNode('span', 'day-open', '›')); row.lastChild.setAttribute('aria-hidden', 'true');
    }
    if (coming) actions.appendChild(wdDayButton('Add to my calendar', '', function() { wdSaveIcs(item); }));
    if (staff && item.matchId) {
      var late = wdItemOpen(item) && item.key <= today;
      actions.appendChild(wdDayButton(late ? 'Enter result' : 'Edit match', late ? 'is-main' : '', function() { wdEditMatchFromCalendar(item.matchId); }));
    }
    if (staff && item.eventId) actions.append(
      wdDayButton('Edit', '', function() { fillClanEventForm(item.eventId); }),
      wdDayButton('Delete', 'is-danger', async function() { if (await wdConfirm('Delete this event?')) deleteClanEvent(item.eventId); }));
    entry.appendChild(row);
    if (actions.childNodes.length) entry.appendChild(actions);
    list.appendChild(entry);
    if (!item.wdsl) renderCalendarRsvp(item, entry);
  });
}

// ---- One form for matches and events ----
function wdShowEventForm(show) {
  document.getElementById('wd-cal-event-form').hidden = !show;
  document.getElementById('wd-event-add').hidden = show;
}
function wdEventTypeChanged() {
  var match = Boolean(WD_MATCH_TYPES[document.getElementById('wd-event-kind').value]);
  document.querySelectorAll('#wd-cal-event-form [data-for]').forEach(function(field) { field.hidden = (field.dataset.for === 'match') !== match; });
  document.getElementById('wd-event-title').required = !match;
  document.getElementById('wd-event-opponent').required = match;
  document.getElementById('wd-event-save').textContent = editingEventId ? 'Save changes' : match ? 'Add match' : 'Add event';
}
function updateDualTimePreview() {
  var time = document.getElementById('wd-event-time').value, box = document.getElementById('wd-time-preview');
  var result = time ? wdResolveMatchTime(document.getElementById('wd-event-date').value, time, document.getElementById('wd-event-tz').value) : null;
  box.hidden = !result;
  if (result) document.getElementById('wd-time-preview-text').textContent = result.error || result.combined;
}
function resetClanEventForm() {
  var form = document.getElementById('wd-cal-event-form'), kind = document.getElementById('wd-event-kind');
  editingEventId = ''; form.reset();
  Array.from(kind.options).forEach(function(option) { option.hidden = option.disabled = option.value === 'League'; });
  kind.value = 'Clan League';
  document.getElementById('wd-event-date').value = selectedCalendarKey || calendarDateKey(new Date());
  // The zone of the latest match with a time is the most likely one again.
  var last = getMatchesList().filter(function(match) { return match.time && match.tz; }).sort(function(a, b) { return String(b.week).localeCompare(String(a.week)); })[0];
  document.getElementById('wd-event-tz').value = last && /^(EST|EDT|ET)$/i.test(last.tz) ? 'EST' : 'CET';
  document.getElementById('wd-event-kicker').textContent = 'Add to the calendar';
  var names = {};
  getMatchesList().forEach(function(match) { var name = wdNextMatchDetails(match, []).opponent; if (name) names[name] = true; });
  var list = document.getElementById('wd-event-opponents');
  list.replaceChildren.apply(list, Object.keys(names).sort().map(function(name) { var option = document.createElement('option'); option.value = name; return option; }));
  wdEventTypeChanged(); updateDualTimePreview();
}
function wdCancelEventForm() {
  resetClanEventForm();
  if (wdDayItems(selectedCalendarKey).length) wdShowEventForm(false); else closeCalendarModal();
}
function fillClanEventForm(eventId) {
  var item = clanEvents.find(function(entry) { return entry.id === eventId; }), kind = document.getElementById('wd-event-kind');
  if (!item) return;
  resetClanEventForm(); editingEventId = eventId;
  // An event stays an event. The old type "League" is kept for old entries.
  Array.from(kind.options).forEach(function(option) { option.hidden = option.disabled = Boolean(WD_MATCH_TYPES[option.value]) || option.value === 'League' && item.kind !== 'League'; });
  kind.value = /^(League|Practice)$/.test(item.kind) ? item.kind : 'Event';
  document.getElementById('wd-event-title').value = item.title || '';
  document.getElementById('wd-event-date').value = item.date || selectedCalendarKey;
  document.getElementById('wd-event-time').value = item.time || '';
  document.getElementById('wd-event-tz').value = /^(EST|EDT|ET)$/i.test(item.tz) ? 'EST' : 'CET';
  document.getElementById('wd-event-note').value = item.note || '';
  document.getElementById('wd-event-kicker').textContent = 'Edit event';
  wdEventTypeChanged(); updateDualTimePreview(); wdShowEventForm(true);
  document.getElementById('wd-cal-event-form').scrollIntoView({ block: 'nearest' });
}
function saveClanEvent(submitEvent) {
  if (submitEvent) submitEvent.preventDefault();
  var user = (typeof firebase !== 'undefined' && firebase.auth && firebase.auth().currentUser) || currentUser;
  if (!isStaffUser(user)) { alert('Only the Webmaster or an Admin can add or edit events.'); return; }
  var value = function(id) { return document.getElementById(id).value.trim(); };
  var kind = value('wd-event-kind'), date = value('wd-event-date'), time = value('wd-event-time'), tz = value('wd-event-tz'), note = value('wd-event-note');
  var isMatch = Boolean(WD_MATCH_TYPES[kind]) && !editingEventId, opponent = value('wd-event-opponent'), title = isMatch ? 'White Dragon vs ' + opponent : value('wd-event-title');
  if (!date || !(isMatch ? opponent : title)) { alert(isMatch ? 'Enter an opponent and a date.' : 'Enter a title and a date.'); return; }
  if (time) { var check = wdResolveMatchTime(date, time, tz); if (check.error) { alert(check.error); return; } }
  var db = firebase.firestore(), ref, data, action = 'create';
  if (isMatch) {
    var plain = function(text) { return String(text || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
    if (getMatchesList().some(function(match) { return match.week === date && plain(wdNextMatchDetails(match, []).opponent) === plain(opponent); })) { alert('This match is already in the calendar.'); return; }
    var id = 'm_' + Date.now();
    ref = db.collection('clan_matches').doc(id);
    data = { id: id, category: kind, week: date, title: title, squad: value('wd-event-squad'), resultType: 'UPCOMING', score: 'PENDING', note: note, time: time, tz: tz, sets: [] };
  } else {
    ref = editingEventId ? db.collection('clan_events').doc(editingEventId) : db.collection('clan_events').doc();
    if (editingEventId) action = 'update';
    data = { title: title, date: date, time: time, tz: tz, kind: kind, note: note, updatedBy: user.email || '' };
  }
  var save = document.getElementById('wd-event-save');
  save.disabled = true;
  wdCommitAdminChange(ref, action, title, function(batch) { batch.set(ref, data, { merge: true }); }).then(function() {
    var parts = date.split('-').map(Number);
    clanCalendarCursor = new Date(parts[0], parts[1] - 1, 1);
    selectedCalendarKey = date; resetClanEventForm(); wdShowEventForm(false); renderClanCalendar();
    alert(isMatch ? 'Match saved.' : 'Event saved.');
  }).catch(function(error) {
    alert('Save failed: ' + (error && error.message || error));
  }).then(function() { save.disabled = false; });
}

// ---- Download for the visitor's own calendar (phone, Google, Outlook) ----
function wdIcsText(item) {
  var when = wdItemWhen(item), stamp = function(value) { return new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, ''); };
  var clean = function(text) { return String(text).replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n'); };
  var parts = item.key.split('-').map(Number), day = item.key.replace(/-/g, ''), after = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + 1)).toISOString().slice(0, 10).replace(/-/g, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//White Dragon//Clan calendar//EN', 'BEGIN:VEVENT',
    'UID:' + (item.matchId || item.eventId || 'wdsl-' + item.wdslKey) + '@whitedragonclan.com', 'DTSTAMP:' + stamp(Date.now()),
    when.instant ? 'DTSTART:' + stamp(when.instant) : 'DTSTART;VALUE=DATE:' + day,
    when.instant ? 'DTEND:' + stamp(when.instant + 2 * 3600000) : 'DTEND;VALUE=DATE:' + after,
    'SUMMARY:' + clean(item.title), 'LOCATION:' + clean('Op White-Dragon, US West'),
    'DESCRIPTION:' + clean([calendarCategoryLabel(item), when.note, 'https://whitedragonclan.com'].filter(Boolean).join('\n')), 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}
function wdSaveIcs(item) {
  var link = document.createElement('a'), url = URL.createObjectURL(new Blob([wdIcsText(item)], { type: 'text/calendar;charset=utf-8' }));
  link.href = url; link.download = 'white-dragon-' + item.key + '.ics';
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(function() { URL.revokeObjectURL(url); }, 10000);
}
// Escape closes the match first, then the day behind it.
document.addEventListener('keydown', function(event) {
  if (event.key !== 'Escape' || !document.getElementById('matchModal').classList.contains('active')) return;
  if (document.getElementById('wd-cal-modal').style.display === 'flex') { event.stopImmediatePropagation(); wdCloseMatch(); }
}, true);
