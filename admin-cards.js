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

// Card animations. A clicked card flies to the middle and turns over into the large card.
(function() {
  var calm = matchMedia('(prefers-reduced-motion: reduce)'), clicked = null, wasOpen = [], tab = null;
  function openSheets() { return Array.from(document.querySelectorAll('.modal-backdrop.active .bigcard')); }
  function activeTab() { return document.querySelector('.section-wrap.active-tab'); }

  function turnIn(card, from) {
    var box = card.getBoundingClientRect(), view = 'perspective(1800px) ', start = 'translate(0,0) scale(.86) ' + view + 'rotateY(-90deg)', wait = 0;
    if (from) {
      var small = from.getBoundingClientRect(), width = from.offsetWidth, height = from.offsetHeight;
      var x = small.left + small.width / 2, y = small.top + small.height / 2, goX = box.left + box.width / 2, goY = box.top + box.height / 2;
      var half = Math.sqrt(height * box.height), copy = from.cloneNode(true);
      copy.removeAttribute('id'); copy.setAttribute('aria-hidden', 'true'); copy.inert = true;
      copy.style.cssText = 'position:fixed;margin:0;z-index:10060;pointer-events:none;opacity:1;visibility:visible;transform:none;left:' + (x - width / 2) + 'px;top:' + (y - height / 2) + 'px;width:' + width + 'px;height:' + height + 'px';
      document.body.appendChild(copy);
      wait = 210;
      copy.animate([
        { transform: 'translate(0,0) scale(1) ' + view + 'rotateY(0deg)' },
        { transform: 'translate(' + (goX - x) * .55 + 'px,' + (goY - y) * .55 + 'px) scale(' + half / height + ') ' + view + 'rotateY(90deg)' }
      ], { duration: wait, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' }).onfinish = function() { copy.remove(); };
      from.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 620 });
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
  document.addEventListener('click', function(event) {
    var face = event.target.closest && event.target.closest('button.pcard-face');
    clicked = face ? face.closest('.pcard') : null; wasOpen = openSheets(); tab = activeTab();
  }, true);
  document.addEventListener('click', function() {
    if (calm.matches || !document.body.animate) return;
    var fresh = openSheets().filter(function(card) { return wasOpen.indexOf(card) < 0; }).pop();
    if (fresh) turnIn(fresh, clicked && clicked.isConnected ? clicked : null);
    else if (activeTab() && activeTab() !== tab) deal(activeTab());
    clicked = null;
  });
})();
