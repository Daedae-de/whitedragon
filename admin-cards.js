// Admin forms as cards: the card at the side fills in while you type.
function wdFormValue(id) { return document.getElementById(id).value.trim(); }
function wdDrawRosterForm() {
  var id = wdFormValue('roster-add-member-select');
  var member = getFullClanMembersList().find(function(entry) { return entry.id === id; });
  document.getElementById('roster-preview').replaceChildren(wdCard(member || { id: '', name: 'Player', race: 'Random', rank: 'Privates', country: '' }, { line: wdFormValue('roster-add-squad-select'), still: true }));
}
function wdDrawMemberForm() {
  var country = wdFormValue('new-mem-country'), key = country.toLowerCase().replace(/[^a-z]/g, '');
  document.getElementById('member-preview').replaceChildren(wdCard({
    id: '', name: wdFormValue('new-mem-name') || 'Player name', race: wdFormValue('new-mem-race'), rank: wdFormValue('new-mem-rank'),
    country: country, flagKey: flags[key] ? key : 'global'
  }, { line: '', still: true, lead: /^(Founders|High Council)$/.test(wdFormValue('new-mem-rank')) }));
}
function wdFormSets() {
  return document.getElementById('match-inp-sets').value.split(/\r?\n/).filter(function(line) { return line.trim(); });
}
function wdDrawMatchForm() {
  var lines = wdFormSets(), result = wdFormValue('match-inp-result');
  var view = wdMatchView({ title: wdFormValue('match-inp-title') || 'White Dragon', squad: wdFormValue('match-inp-squad'), category: wdFormValue('match-inp-cat'), week: wdFormValue('match-inp-date'), resultType: result, score: wdFormValue('match-inp-score'), sets: lines });
  var card = wdNode('div', 'pcard mcard is-' + view.kind), face = wdNode('div', 'pcard-face'), text = wdNode('span', 'mcard-text');
  text.append(wdMatchNames(view), wdNode('span', 'match-score', view.big), wdNode('small', '', [view.label, view.date].filter(Boolean).join(', ')), wdNode('small', 'match-league', wdFormValue('match-inp-cat')));
  face.append(wdMatchArt(view), text); card.appendChild(face);
  document.getElementById('match-preview').replaceChildren(card);

  var list = document.getElementById('match-form-sets');
  list.replaceChildren.apply(list, lines.map(function(line, index) {
    var row = wdSetRow(line), remove = wdNode('button', 'set-remove', '✕');
    remove.type = 'button'; remove.setAttribute('aria-label', 'Remove set ' + (index + 1));
    remove.onclick = function() {
      var rest = wdFormSets(); rest.splice(index, 1);
      document.getElementById('match-inp-sets').value = rest.join('\n');
      wdDrawMatchForm();
    };
    row.appendChild(remove);
    return row;
  }));
  if (!lines.length) list.appendChild(wdNode('li', 'is-text', 'No sets yet. Add the first one below.'));
}
(function() {
  function live(id, draw) { ['input', 'change'].forEach(function(type) { document.getElementById(id).addEventListener(type, draw); }); }
  live('admin-roster-control-panel', wdDrawRosterForm);
  live('member-form', wdDrawMemberForm);
  live('admin-match-terminal', wdDrawMatchForm);
  // Choosing a player also sets the race from the profile.
  [['b-wd1', 'b-wdr1'], ['b-wd2', 'b-wdr2']].forEach(function(pair) {
    document.getElementById(pair[0]).addEventListener('change', function() { wdPlayerRace(pair); });
  });
})();
function wdPlayerRace(pair) {
  var id = document.getElementById(pair[0]).value, member = getFullClanMembersList().find(function(entry) { return entry.id === id; });
  var letter = member && wdCardRace(member.race)[0].toUpperCase();
  if (/^[TPZR]$/.test(letter || '')) document.getElementById(pair[1]).value = letter;
}

// Uploads and posts
function wdPreview(id, card) { document.getElementById(id).replaceChildren(card); }
function wdFileSize(file) { return file ? (file.size / 1024).toFixed(1) + ' KB' : ''; }
function wdDrawReplayForm() {
  wdPreview('replay-preview', wdFileCard({
    title: wdFormValue('rep-title-input') || 'Your replay', players: wdFormValue('rep-players-input'), map: wdFormValue('rep-map-input'),
    mode: wdFormValue('rep-mode-input'), fileSize: wdFileSize(currentSelectedFile), date: ''
  }, 'replay', wdNode('div')));
}
function wdDrawVaultForm() {
  wdPreview('vault-preview', wdFileCard({
    title: wdFormValue('map-title-input') || 'Your file', category: wdFormValue('map-category-input'), desc: wdFormValue('map-desc-input'),
    fileSize: wdFileSize(currentSelectedMapFile), date: ''
  }, 'vault', wdNode('div')));
}
function wdDrawNewsForm() {
  var link = wdFormValue('cms-news-image-url'), card = wdNewsCard({
    title: wdFormValue('cms-news-title') || 'Your post', body: wdFormValue('cms-news-body'), category: wdFormValue('cms-news-cat'),
    author: wdFormValue('cms-news-author').toUpperCase() || 'HIGH COMMAND', publishedDate: wdFormValue('cms-news-publish-date'),
    images: cmsAttachedImages.length ? cmsAttachedImages : link ? [link] : []
  });
  card.inert = true;
  wdPreview('news-preview', card);
}
(function() {
  function follow(id, draw, after) {
    ['input', 'change'].forEach(function(type) { document.getElementById(id).addEventListener(type, draw); });
    // These functions fill or empty the form without an input event.
    after.forEach(function(name) {
      var original = window[name];
      window[name] = function() { var result = original.apply(this, arguments); draw(); return result; };
    });
    draw();
  }
  follow('replay-upload-card', wdDrawReplayForm, ['processFile', 'cancelUpload']);
  follow('map-upload-card', wdDrawVaultForm, ['processMapFile', 'cancelMapUpload']);
  follow('admin-news-terminal', wdDrawNewsForm, ['renderCmsImagesPreview', 'cancelClanNewsEdit', 'editClanNews']);
})();

// Card animations. A clicked card flies to the middle and turns over into the large card.
(function() {
  var calm = matchMedia('(prefers-reduced-motion: reduce)'), clicked = null, wasOpen = [], tab = null, month = null;
  function openSheets() {
    var sheets = Array.from(document.querySelectorAll('.modal-backdrop.active .bigcard')), calendar = document.getElementById('wd-cal-modal');
    if (calendar.style.display === 'flex') sheets.push(calendar.querySelector('.wd-cal-dialog'));
    return sheets;
  }
  // The calendar draws its days again on every click, so the clicked card is copied at once.
  function hold(card) {
    var box = card.getBoundingClientRect(), copy = card.cloneNode(true);
    copy.removeAttribute('id'); copy.setAttribute('aria-hidden', 'true'); copy.inert = true;
    return { card: card, copy: copy, x: box.left + box.width / 2, y: box.top + box.height / 2, width: card.offsetWidth, height: card.offsetHeight };
  }
  function activeTab() { return document.querySelector('.section-wrap.active-tab'); }

  function turnIn(card, from) {
    var box = card.getBoundingClientRect(), view = 'perspective(1800px) ', start = 'translate(0,0) scale(.86) ' + view + 'rotateY(-90deg)', wait = 0;
    if (from) {
      var x = from.x, y = from.y, width = from.width, height = from.height, copy = from.copy;
      var goX = box.left + box.width / 2, goY = box.top + box.height / 2, half = Math.sqrt(height * box.height);
      copy.style.cssText = 'position:fixed;margin:0;z-index:10060;pointer-events:none;opacity:1;visibility:visible;transform:none;left:' + (x - width / 2) + 'px;top:' + (y - height / 2) + 'px;width:' + width + 'px;height:' + height + 'px';
      document.body.appendChild(copy);
      wait = 210;
      copy.animate([
        { transform: 'translate(0,0) scale(1) ' + view + 'rotateY(0deg)' },
        { transform: 'translate(' + (goX - x) * .55 + 'px,' + (goY - y) * .55 + 'px) scale(' + half / height + ') ' + view + 'rotateY(90deg)' }
      ], { duration: wait, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' }).onfinish = function() { copy.remove(); };
      if (from.card.isConnected) from.card.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 620 });
      start = 'translate(' + (x - goX) * .45 + 'px,' + (y - goY) * .45 + 'px) scale(' + half / box.height + ') ' + view + 'rotateY(-90deg)';
    }
    card.animate([{ opacity: 0, transform: start }, { opacity: 1, transform: start, offset: .01 }, { opacity: 1, transform: 'translate(0,0) scale(1) ' + view + 'rotateY(0deg)' }], { duration: from ? 400 : 340, delay: wait, easing: 'cubic-bezier(.15,.75,.25,1)', fill: 'backwards' });
  }
  function deal(section) {
    var cards = Array.from(section.querySelectorAll('.pcard')).filter(function(card) {
      var box = card.getBoundingClientRect();
      return box.width && box.top < innerHeight && box.bottom > 0;
    }).slice(0, 16);
    cards.forEach(function(card, index) {
      card.animate([{ transform: 'perspective(1200px) rotateY(-90deg)' }, { transform: 'perspective(1200px) rotateY(0deg)' }], { duration: 320, delay: index * 28, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'backwards' });
    });
  }
  // Previous and next month: the days turn over in the direction of the arrow.
  function turnMonth(way) {
    document.querySelectorAll('#wd-cal-grid .wd-cal-day').forEach(function(day, index) {
      var column = way > 0 ? index % 7 : 6 - index % 7;
      day.animate([{ transform: 'perspective(500px) rotateY(' + way * 90 + 'deg)' }, { transform: 'perspective(500px) rotateY(0deg)' }], { duration: 260, delay: column * 26 + Math.floor(index / 7) * 14, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'backwards' });
    });
  }
  document.addEventListener('click', function(event) {
    if (calm.matches || !event.target.closest) return;
    var face = event.target.closest('button.pcard-face, .wd-cal-day'), card = face && (face.closest('.pcard') || face);
    clicked = card ? hold(card) : null; wasOpen = openSheets(); tab = activeTab();
    month = event.target.closest('.wd-cal-nav button');
  }, true);
  document.addEventListener('click', function() {
    if (calm.matches || !document.body.animate) return;
    var fresh = openSheets().filter(function(card) { return wasOpen.indexOf(card) < 0; }).pop();
    if (fresh) turnIn(fresh, clicked);
    else if (activeTab() && activeTab() !== tab) deal(activeTab());
    else if (month) turnMonth(month.previousElementSibling ? 1 : -1);
    clicked = null;
  });
})();
document.addEventListener('keydown', function(event) {
  if (event.key === 'Escape' && !document.querySelector('.modal-backdrop.active')) closeCalendarModal();
});
