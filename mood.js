// Website colours. The clan colour is stored for all visitors in Firestore:
// clan_roster/site-settings, field "mood" (Admin and Webmaster only).
// Every visitor can choose an own colour, which stays in this browser.
(function () {
  var MOODS = [["winternacht", "Winter night", "#0A1B45", "#9DBFE8", "#0B1F44"], ["wintertag", "Winter day", "#A9D4F2", "#83B0D6", "#0B1F44"], ["silber", "White and silver", "#D3DBE1", "#B0BCC5", "#13212C"], ["schwarz", "Black and silver", "#07090C", "#A9B2BA", "#0C0F13"], ["rot", "Red", "#7E0C14", "#EE9A9C", "#1A0809"], ["sterne", "Starry sky", "#120C29", "#9A8BD0", "#1C1438"], ["eismeer", "Arctic sea", "#0A3C45", "#A9CFCB", "#0B3E47"], ["himmelblau", "Sky blue and yellow", "#6CC5E6", "#4F9DBF", "#07222E"], ["lavendel", "Lavender", "#BCCBF6", "#8B9CDD", "#1A2456"], ["salbei", "Sage", "#B9CCC3", "#86A294", "#10201D"]];
  var STORE = 'wd_mood';
  var OWN = 'wd_mood_own';
  var DEFAULT = document.body.dataset.default;
  var testing = /[?&]mood=/.test(location.search);
  var live = DEFAULT, own = '';
  try { live = localStorage.getItem(STORE) || DEFAULT; own = localStorage.getItem(OWN) || ''; } catch (e) {}
  if (!known(live)) live = DEFAULT;
  if (!known(own)) own = '';
  var opener = document.getElementById('wd-colour');
  var panel = null;

  function known(name) { return MOODS.some(function (m) { return m[0] === name; }); }
  function show(name) { document.body.dataset.mood = name; }
  function current() { return own || live; }
  function disc(m) { return 'linear-gradient(' + m[2] + ' 0 45%,' + m[3] + ' 45% 72%,' + m[4] + ' 72%)'; }
  function drawOpener() {
    var name = document.body.dataset.mood;
    opener.firstElementChild.style.background = disc(MOODS.find(function (m) { return m[0] === name; }));
  }
  function isStaff() { return Boolean(currentUser && isUserAdmin(currentUser.email)); }
  function choose(name) {
    own = name;
    try { if (own) localStorage.setItem(OWN, own); else localStorage.removeItem(OWN); } catch (e) {}
    show(current());
  }

  // Called by the roster listener whenever the stored colour changes.
  window.wdMoodFromCloud = function (name) {
    live = known(name) ? name : DEFAULT;
    try { localStorage.setItem(STORE, live); } catch (e) {}
    if (testing) return;
    show(current());
    if (panel && !panel.hidden) mark();
  };

  function mark() {
    panel.querySelectorAll('[data-m]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.m === current()));
    });
    var save = panel.querySelector('.wd-mood-save');
    save.hidden = !isStaff();
    save.disabled = current() === live;
    panel.querySelector('.wd-mood-reset').disabled = !own;
  }
  function say(text) { panel.querySelector('p').textContent = text; }

  var HINT = 'Only you see this colour. It is saved in this browser.';

  function build() {
    panel = document.createElement('div');
    panel.id = 'wd-mood';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-labelledby', 'wd-mood-title');
    panel.innerHTML = '<div class="wd-mood-in"><h2 id="wd-mood-title">Choose your colour</h2><p role="status"></p><div class="wd-mood-list">' +
      MOODS.map(function (m) {
        return '<button type="button" data-m="' + m[0] + '"><i style="background:' + disc(m) + '"></i>' + m[1] + '</button>';
      }).join('') + '</div><div class="wd-mood-act"><button type="button" class="wd-mood-close">Done</button><button type="button" class="wd-mood-reset">Use the clan colour</button><button type="button" class="wd-mood-save">Set as clan colour</button></div></div>';
    document.body.appendChild(panel);
    panel.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.m) { choose(b.dataset.m); mark(); say(HINT); }
      else if (b.classList.contains('wd-mood-reset')) { choose(''); mark(); panel.querySelector('.wd-mood-close').focus(); say('You see the clan colour again.'); }
      else if (b.classList.contains('wd-mood-save')) save();
      else close();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) close(); });
  }

  window.wdMoodOpen = function () {
    if (!panel) build();
    panel.hidden = false; mark();
    say(HINT);
    panel.querySelector('[aria-pressed=true]').focus();
  };
  function close() { panel.hidden = true; opener.focus(); }
  opener.addEventListener('click', function () { if (panel && !panel.hidden) close(); else window.wdMoodOpen(); });
  new MutationObserver(drawOpener).observe(document.body, { attributes: true, attributeFilter: ['data-mood'] });
  drawOpener();

  function save() {
    // An empty roster collection must stay empty until the first roster import.
    if (!firebaseInitialized || !firestoreRosterSnapshotReceived || firestoreRosterIsEmpty) {
      say('Not saved. The roster has not loaded yet. Try again in a moment.');
      return;
    }
    var name = current();
    say('Saving\u2026');
    firebase.firestore().collection('clan_roster').doc('site-settings').set({ mood: name }, { merge: true }).then(function () {
      live = name;
      choose('');
      try { localStorage.setItem(STORE, live); } catch (e) {}
      mark();
      say('Saved. This is now the clan colour for all visitors who have not chosen their own.');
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
    ['card', 'solid', 'ink', 'snow', 'muted', 'line', 'dash', 'blue', 'focus'].forEach(function (k) { c[k] = css.getPropertyValue('--' + k).trim(); });
    if (frame.contentWindow) frame.contentWindow.postMessage({ wdColours: c, night: document.documentElement.hasAttribute('data-night') }, '*');
  }
  if (frame) {
    frame.addEventListener('load', tint);
    new MutationObserver(tint).observe(document.body, { attributes: true, attributeFilter: ['data-mood'] });
    new MutationObserver(tint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-night'] });
    tint();
  }
})();
