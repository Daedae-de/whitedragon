// Who is live? Twitch and Kick answer this question directly in the browser,
// without a key. YouTube, SOOP, CHZZK and TikTok do not allow it.
//  - Twitch: the public preview picture of a channel only exists during a
//    stream. For a channel that is offline Twitch redirects to another picture.
//  - Kick: the public channel data contains the running stream.
(function () {
  var EVERY = 120000, live = {}, last = 0, busy = false;
  var asked = { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' };

  function channel(member) {
    var stream = member && wdStream(member.stream);
    if (!stream || (stream.name !== 'Twitch' && stream.name !== 'Kick')) return null;
    var name = (/^\/([\w-]{2,40})\/?$/.exec(new URL(stream.url).pathname) || [])[1];
    return name ? { key: stream.name + '/' + name.toLowerCase(), name: name.toLowerCase(), platform: stream.name, url: stream.url } : null;
  }
  // true, false, or null when the platform gives no answer.
  function check(entry) {
    var stop = new AbortController(), timer = setTimeout(function () { stop.abort(); }, 10000);
    var options = Object.assign({ signal: stop.signal }, asked), answer;
    if (entry.platform === 'Twitch') {
      answer = fetch('https://static-cdn.jtvnw.net/previews-ttv/live_user_' + entry.name + '-80x45.jpg', Object.assign({ redirect: 'manual' }, options))
        .then(function (r) { return r.type === 'opaqueredirect' || r.status === 404 ? false : r.ok ? true : null; });
    } else {
      answer = fetch('https://kick.com/api/v2/channels/' + entry.name, options)
        .then(function (r) { return r.status === 404 ? false : r.ok ? r.json().then(function (data) { return Boolean(data.livestream && data.livestream.is_live); }) : null; });
    }
    return answer.catch(function () { return null; }).then(function (result) { clearTimeout(timer); return result; });
  }

  window.wdIsLive = function (member) { var c = channel(member); return Boolean(c && live[c.key]); };
  // The red LIVE mark on a card. It opens the stream.
  window.wdLiveMark = function (member) {
    if (!wdIsLive(member)) return null;
    var c = channel(member), mark = wdNode('a', 'pcard-live', 'LIVE'), label = 'Watch ' + wdCardName(member) + ' live on ' + c.platform;
    mark.href = c.url; mark.target = '_blank'; mark.rel = 'noopener noreferrer'; mark.draggable = false;
    mark.title = label; mark.setAttribute('aria-label', label);
    return mark;
  };

  function members() { return getFullClanMembersList(); }
  function draw() {
    var list = members(), byId = {}, on = list.filter(wdIsLive);
    list.forEach(function (member) { byId[member.id] = member; });
    document.querySelectorAll('.pcard[data-member],#m-card[data-member]').forEach(function (card) {
      var old = card.querySelector(':scope>.pcard-live'), mark = wdLiveMark(byId[card.dataset.member]);
      if (Boolean(old) === Boolean(mark) && (!old || old.href === mark.href)) return;
      if (old) old.remove();
      if (mark) card.appendChild(mark);
    });
    document.querySelectorAll('.live-now').forEach(function (box) {
      box.hidden = !on.length;
      box.replaceChildren.apply(box, on.map(function (member) {
        var c = channel(member), link = wdNode('a', 'live-link');
        link.href = c.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
        var text = wdNode('span', 'live-text');
        text.append(wdNode('strong', 'live-name is-wd', wdCardName(member)), ' ', wdNode('span', '', 'is live on ' + c.platform));
        link.append(wdNode('b', 'live-tag', 'LIVE'), text, wdNode('span', 'live-watch', 'Watch'));
        return link;
      }));
    });
  }
  window.wdDrawLive = draw;

  function look() {
    if (busy || document.hidden) return;
    var wanted = {};
    members().forEach(function (member) { var c = channel(member); if (c) wanted[c.key] = c; });
    busy = true; last = Date.now();
    var keys = Object.keys(wanted);
    Promise.all(keys.map(function (key) { return check(wanted[key]); })).then(function (answers) {
      var next = {}, before = Object.keys(live).sort().join();
      keys.forEach(function (key, i) { if (answers[i] === null ? live[key] : answers[i]) next[key] = true; });
      live = next; busy = false;
      if (Object.keys(live).sort().join() !== before) { draw(); renderOverviewPointsRanking(); }
    });
  }
  // The member list arrives from Firestore a moment later than the page.
  var seen = '';
  window.wdLiveMembersChanged = function () {
    var now = members().map(function (member) { var c = channel(member); return c ? c.key : ''; }).filter(Boolean).sort().join();
    draw();
    if (now !== seen) { seen = now; if (busy) setTimeout(look, 3000); else look(); }
  };
  setInterval(look, EVERY);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - last > 60000) look(); });
  wdLiveMembersChanged();
})();
