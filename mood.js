// Website colours. The chosen colour is stored for all visitors in
// Firestore: clan_roster/__meta__, field "mood" (Admin and Webmaster only).
(function () {
  var MOODS = [["winternacht", "Winter night", "#0A1B45", "#9DBFE8", "#0B1F44"], ["wintertag", "Winter day", "#A9D4F2", "#83B0D6", "#0B1F44"], ["silber", "White and silver", "#D3DBE1", "#B0BCC5", "#13212C"], ["schwarz", "Black and silver", "#07090C", "#A9B2BA", "#0C0F13"], ["rot", "Red", "#7E0C14", "#EE9A9C", "#1A0809"], ["sterne", "Starry sky", "#120C29", "#9A8BD0", "#1C1438"], ["eismeer", "Arctic sea", "#0A3C45", "#A9CFCB", "#0B3E47"], ["himmelblau", "Sky blue and yellow", "#6CC5E6", "#4F9DBF", "#07222E"], ["lavendel", "Lavender", "#BCCBF6", "#8B9CDD", "#1A2456"], ["salbei", "Sage", "#B9CCC3", "#86A294", "#10201D"]];
  var STORE = 'wd_mood';
  var DEFAULT = document.body.dataset.default;
  var testing = /[?&]mood=/.test(location.search);
  var live = document.body.dataset.mood;
  var picked = live;
  var panel = null;

  function known(name) { return MOODS.some(function (m) { return m[0] === name; }); }
  function show(name) { document.body.dataset.mood = name; }

  // Called by the roster listener whenever the stored colour changes.
  window.wdMoodFromCloud = function (name) {
    live = known(name) ? name : DEFAULT;
    try { localStorage.setItem(STORE, live); } catch (e) {}
    if (testing || (panel && !panel.hidden)) return;
    show(live);
  };

  function mark() {
    panel.querySelectorAll('[data-m]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.m === picked));
    });
    panel.querySelector('.wd-mood-save').disabled = picked === live;
  }
  function say(text) { panel.querySelector('p').textContent = text; }

  function build() {
    panel = document.createElement('div');
    panel.id = 'wd-mood';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Website colour');
    panel.innerHTML = '<div class="wd-mood-in"><p role="status"></p><div class="wd-mood-list">' +
      MOODS.map(function (m) {
        return '<button type="button" data-m="' + m[0] + '"><i style="background:linear-gradient(' + m[2] + ' 0 45%,' + m[3] + ' 45% 72%,' + m[4] + ' 72%)"></i>' + m[1] + '</button>';
      }).join('') + '</div><div class="wd-mood-act"><button type="button" class="wd-mood-save">Use for everyone</button><button type="button" class="wd-mood-close">Cancel</button></div></div>';
    document.body.appendChild(panel);
    panel.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.m) { picked = b.dataset.m; show(picked); mark(); say('Only you see this colour until you save it.'); }
      else if (b.classList.contains('wd-mood-save')) save();
      else close();
    });
    panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  }

  window.wdMoodOpen = function () {
    if (!panel) build();
    picked = live; panel.hidden = false; mark();
    say('Choose a colour to try it out.');
    panel.querySelector('[aria-pressed=true]').focus();
  };
  function close() { panel.hidden = true; show(live); }

  function save() {
    // An empty roster collection must stay empty until the first roster import.
    if (!firebaseInitialized || !firestoreRosterSnapshotReceived || firestoreRosterIsEmpty) {
      say('Not saved. The roster has not loaded yet. Try again in a moment.');
      return;
    }
    var name = picked;
    say('Saving\u2026');
    firebase.firestore().collection('clan_roster').doc('__meta__').set({ mood: name }, { merge: true }).then(function () {
      live = name;
      try { localStorage.setItem(STORE, live); } catch (e) {}
      mark();
      say('Saved. All visitors now see this colour.');
      panel.querySelector('.wd-mood-close').textContent = 'Close';
    }).catch(function (error) {
      say(error && error.code === 'permission-denied'
        ? 'Not saved. Your account needs the Admin or Webmaster role.'
        : 'Not saved. Check your connection and try again.');
    });
  }

  // The tournament frame is a separate document, so it gets the colours by message.
  var frame = document.querySelector('.wd-wdsl-demo');
  function tint() {
    var css = getComputedStyle(document.body), c = {};
    ['ink', 'snow', 'muted', 'line', 'dash', 'blue', 'focus'].forEach(function (k) { c[k] = css.getPropertyValue('--' + k).trim(); });
    if (frame.contentWindow) frame.contentWindow.postMessage({ wdColours: c }, '*');
  }
  if (frame) {
    frame.addEventListener('load', tint);
    new MutationObserver(tint).observe(document.body, { attributes: true, attributeFilter: ['data-mood'] });
    tint();
  }
})();
