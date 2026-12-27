// Website messages as cards, in place of the grey browser windows.
// alert(text) shows a card; wdConfirm(text) resolves to true or false.
(function() {
  var queue = Promise.resolve(), note = null, timer = 0;

  function build(text, confirming) {
    var dialog = document.createElement('dialog'), card = wdNode('div', 'notice-card'), art = wdNode('span', 'match-art'), crest = document.createElement('img');
    var danger = confirming && /^(Delete|Permanently|Remove|Are you sure)/.test(text);
    dialog.className = 'wd-notice is-clan'; dialog.setAttribute('aria-describedby', 'notice-text');
    dialog.setAttribute('aria-label', 'White Dragon');
    crest.src = 'images/crest.png'; crest.alt = ''; crest.className = 'dcard-crest'; art.appendChild(crest);
    var body = wdNode('p', '', text), actions = wdNode('div', 'notice-actions');
    body.id = 'notice-text';
    function button(label, className, value) {
      var node = wdNode('button', className, label);
      node.type = 'button'; node.onclick = function() { dialog.close(value); };
      actions.appendChild(node); return node;
    }
    var yes = button(confirming ? (/^(Remove)/.test(text) ? 'Remove' : /clear/.test(text) ? 'Clear' : 'Delete') : 'OK', danger ? 'league-button is-danger notice-yes' : 'winter-primary notice-yes', 'yes');
    var first = confirming ? button('Cancel', 'league-button', 'no') : yes;
    card.append(art, body, actions); dialog.appendChild(card);
    // The window below must not react to the keys used here.
    dialog.addEventListener('keydown', function(event) { event.stopPropagation(); });
    dialog.addEventListener('click', function(event) { if (event.target === dialog) dialog.close('no'); });
    return { dialog: dialog, first: first };
  }
  function show(text, confirming) {
    var turn = queue.then(function() {
      return new Promise(function(done) {
        var made = build(text, confirming), dialog = made.dialog;
        document.body.appendChild(dialog);
        dialog.addEventListener('close', function() { dialog.remove(); done(dialog.returnValue === 'yes'); });
        dialog.showModal(); made.first.focus();
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
          dialog.firstChild.animate([{ transform: 'perspective(1200px) rotateY(-90deg)' }, { transform: 'perspective(1200px) rotateY(0deg)' }], { duration: 300, easing: 'cubic-bezier(.15,.75,.25,1)' });
        }
      });
    });
    queue = turn;
    return turn;
  }
  // Good news does not need a click: a small card that leaves by itself.
  function toast(text) {
    if (note) note.remove();
    clearTimeout(timer);
    note = wdNode('div', 'wd-toast'); note.setAttribute('role', 'status');
    var crest = document.createElement('img'), close = wdNode('button', '', '✕');
    crest.src = 'images/crest.png'; crest.alt = '';
    close.type = 'button'; close.setAttribute('aria-label', 'Close');
    function leave() { if (note) note.remove(); note = null; }
    close.onclick = leave;
    note.append(crest, wdNode('p', '', text), close);
    document.body.appendChild(note);
    // Above windows that are opened as a browser dialog.
    if (note.showPopover) { note.popover = 'manual'; note.showPopover(); }
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      note.animate([{ transform: 'perspective(900px) rotateX(90deg)' }, { transform: 'perspective(900px) rotateX(0deg)' }], { duration: 280, easing: 'cubic-bezier(.15,.75,.25,1)' });
    }
    timer = setTimeout(leave, 4500);
  }
  // Missing or wrong form fields: the same card instead of the browser bubble.
  var asked = false;
  document.addEventListener('invalid', function(event) {
    event.preventDefault();
    if (asked) return;
    asked = true;
    var field = event.target, label = field.labels && field.labels[0], state = field.validity;
    var name = (label && label.firstChild && label.firstChild.nodeValue || field.getAttribute('aria-label') || field.placeholder || '').trim();
    var text = field.type === 'checkbox' ? 'Please tick the box to agree.' : state.valueMissing ? 'Please fill in \u201c' + name + '\u201d.'
      : field.type === 'email' ? 'This e-mail address is not valid.' : 'Please check \u201c' + name + '\u201d.';
    show(text, false).then(function() { asked = false; field.focus(); });
  }, true);

  window.wdConfirm = function(text) { return show(String(text), true); };
  window.alert = function(text) {
    text = String(text);
    if (/^(?!Not |No |This |Only |You )[^\n]{1,90}(?:saved|added|removed|published|added to WD-[ABC]|in this browser only)\.$/i.test(text) || text === 'Score sent. An admin confirms it.') toast(text);
    else show(text, false);
  };
})();
