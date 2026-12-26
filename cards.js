// Player cards: used for the fan on the overview and for the roster.
function wdCardName(member) {
  return String(member.name || member.id || '').replace(/\s*(?:\[wd\]|\(wd\))\s*$/i, '');
}
function wdCardRace(race) {
  var key = String(race || '').trim().toLowerCase();
  return { terran: ['t', 'Terran'], protoss: ['p', 'Protoss'], zerg: ['z', 'Zerg'], random: ['r', 'Random'], ums: ['u', 'UMS'] }[key] || ['r', 'Random'];
}
function wdNode(tag, className, text) {
  var node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
// Stream link of a member. Only known platforms are accepted and shown.
var WD_STREAMS = [
  ['Twitch', /^(?:www\.|m\.)?twitch\.tv$/, '#7B3FE4'], ['YouTube', /^(?:(?:www\.|m\.)?youtube\.com|youtu\.be)$/, '#C4161C'],
  ['SOOP', /^(?:[a-z]+\.)?(?:sooplive\.co\.kr|sooplive\.com|afreecatv\.com)$/, '#1E5BFF'], ['CHZZK', /^(?:m\.)?chzzk\.naver\.com$/, '#0A7A55'],
  ['Kick', /^(?:www\.)?kick\.com$/, '#1E7A12'], ['TikTok', /^(?:www\.)?tiktok\.com$/, '#111111']
];
function wdStream(value) {
  var text = String(value || '').trim(), url;
  if (!text || text.length > 200) return null;
  // A name alone means a Twitch channel.
  if (/^@?\w{3,25}$/.test(text)) text = 'https://www.twitch.tv/' + text.replace('@', '');
  if (!/^https?:\/\//i.test(text)) text = 'https://' + text;
  try { url = new URL(text); } catch (e) { return null; }
  var platform = WD_STREAMS.find(function(entry) { return entry[1].test(url.hostname); });
  if (!platform || url.port || url.username || url.pathname.length < 2) return null;
  return { name: platform[0], color: platform[2], url: 'https://' + url.hostname + url.pathname + (platform[0] === 'YouTube' ? url.search : '') };
}
function wdStreamLink(member, className, text) {
  var stream = wdStream(member.stream);
  if (!stream) return null;
  var link = wdNode('a', className);
  link.href = stream.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.draggable = false;
  link.style.setProperty('--stream', stream.color);
  link.title = stream.name;
  link.setAttribute('aria-label', 'Open the ' + stream.name + ' channel of ' + wdCardName(member));
  link.innerHTML = '<i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 8v8l6.5-4z"/><path class="wave" d="M6 5a9.6 9.6 0 0 0 0 14M18 5a9.6 9.6 0 0 1 0 14"/></svg></i>';
  if (text) link.appendChild(wdNode('span', '', stream.name));
  return link;
}
function wdCard(member, options) {
  options = options || {};
  var race = wdCardRace(member.race), name = wdCardName(member);
  var card = wdNode('div', 'pcard race-' + race[0] + (options.lead ? ' is-lead' : '') + (member.status === 'Inactive' ? ' is-inactive' : ''));
  // "still" is the large card in the profile: only its photo can be clicked.
  var open = wdNode(options.still ? 'div' : 'button', 'pcard-face');
  if (!options.still) {
    open.type = 'button';
    open.setAttribute('aria-label', [name, race[1], getWDRankInfo(member.rank)[0], options.line].filter(Boolean).join(', ') + '. Open profile');
    open.onclick = function() { openDossier(member.id); };
  }
  var art = wdNode('span', 'pcard-art');
  var avatar = typeof wdSafeImageUrl === 'function' ? wdSafeImageUrl(member.avatar) : '';
  if (avatar) {
    var photo = document.createElement('img');
    photo.className = 'pcard-photo'; photo.src = avatar; photo.alt = ''; photo.loading = 'lazy';
    photo.onerror = function() { this.remove(); art.classList.remove('has-photo'); art.appendChild(wdNode('span', 'pcard-race')); };
    art.classList.add('has-photo'); art.appendChild(photo);
    if (options.still) {
      var zoom = wdNode('button', 'pcard-zoom');
      zoom.type = 'button'; zoom.setAttribute('aria-label', 'Enlarge the picture of ' + name);
      zoom.onclick = function() { openAvatarLightbox(avatar); };
      art.appendChild(zoom);
    }
  }
  // An uploaded picture stays free: rank, race and flag stand below the name.
  if (!avatar) art.appendChild(wdNode('span', 'pcard-race'));
  var meta = wdNode('span', 'pcard-meta'), rank = wdNode('span', 'pcard-rank'), flag = wdNode('span', 'pcard-flag');
  rank.innerHTML = getWDRankMarkHtml(member.rank);
  flag.innerHTML = getMemberFlag(member) || '';
  meta.appendChild(rank);
  if (avatar) meta.appendChild(wdNode('span', 'rank-race race-' + race[0]));
  meta.appendChild(flag);
  var text = wdNode('span', 'pcard-text');
  var title = wdNode('strong', '', name);
  text.appendChild(title);
  if (options.line) text.appendChild(wdNode('small', '', options.line));
  text.appendChild(meta);
  open.append(art, text); card.appendChild(open);
  var stream = wdStreamLink(member, 'pcard-stream');
  if (stream) { card.classList.add('has-stream'); card.appendChild(stream); }
  if (options.onRemove) {
    var remove = wdNode('button', 'pcard-remove', '✕');
    remove.type = 'button'; remove.setAttribute('aria-label', 'Remove ' + name + ' from the ' + (options.removeFrom || 'squad'));
    remove.onclick = options.onRemove; card.appendChild(remove);
  }
  return card;
}
// Overview: all active members in a turning fan. Drag it, use the arrow
// buttons or the left and right arrow keys. The clan card is number 0.
var wdFan = { cards: [], at: 0, goal: 0, raf: 0, last: 0, drag: null };

function wdRenderFan(ranking) {
  var fan = document.getElementById('hero-fan');
  if (!fan) return;
  var key = ranking.map(function(entry) { return [entry.member.id, entry.points, entry.member.avatar, entry.member.race, entry.member.name, entry.member.stream].join('|'); }).join(';');
  if (fan.dataset.key === key) return;
  fan.dataset.key = key;
  // Best players sit next to the clan card: 2nd, 4th, ... to the right, 1st, 3rd, ... to the left.
  var right = [], left = [];
  ranking.forEach(function(entry, index) {
    var card = wdCard(entry.member, { line: entry.points ? entry.points + (entry.points === 1 ? ' point' : ' points') : '' });
    if (index % 2) right.push(card); else left.unshift(card);
  });
  var clan = wdNode('div', 'pcard clan-card');
  clan.innerHTML = '<div class="pcard-face"><span class="pcard-art"><img class="clan-dragon" src="images/dragon-head.webp" alt="White armored dragon"></span><span class="pcard-text"><strong>White Dragon</strong><small>Clan since 2021</small></span></div>';
  wdFan.cards = [clan].concat(right, left);
  wdFan.cards.forEach(function(card) {
    card.querySelectorAll('img').forEach(function(img) { img.draggable = false; });
  });
  fan.replaceChildren.apply(fan, wdFan.cards);
  wdFanStart(fan);
  wdFanDraw();
}

// Place every card by its distance from the middle.
function wdFanDraw() {
  var fan = document.getElementById('hero-fan'), cards = wdFan.cards, count = cards.length;
  var width = fan.clientWidth;
  if (!width || !count) return;
  var height = cards[0].offsetHeight;
  // distance: 0, 1, 2, 3 -> sideways, down (both in % of the fan width), size, angle
  var stops = [[0, 0, 1, 0], [20, 5, .865, 8], [34.5, 11.8, .838, 16], [43, 19, .8, 23]];
  cards.forEach(function(card, index) {
    var off = ((index - wdFan.at) % count + count) % count;
    if (off > count / 2) off -= count;
    var far = Math.abs(off), side = off < 0 ? -1 : 1;
    if (far >= 3) { card.style.visibility = 'hidden'; return; }
    var step = Math.min(2, Math.floor(far)), part = far - step;
    var v = stops[step].map(function(from, i) { return from + (stops[step + 1][i] - from) * part; });
    var y = v[1] / 100 * width + (v[2] - 1) * height / 2;
    card.style.visibility = 'visible';
    card.style.opacity = far > 2 ? 3 - far : 1;
    card.style.zIndex = 50 - Math.round(far * 10);
    card.style.transform = 'translate(' + (side * v[0] / 100 * width).toFixed(1) + 'px,' + y.toFixed(1) + 'px) rotate(' + (side * v[3]).toFixed(2) + 'deg) scale(' + v[2].toFixed(3) + ')';
    var middle = far < .5, face = card.querySelector('button');
    card.setAttribute('aria-hidden', String(!middle));
    if (face) face.tabIndex = middle ? 0 : -1;
  });
}

function wdFanMove(time) {
  var gap = wdFan.goal - wdFan.at;
  if (Math.abs(gap) < .002 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    wdFan.at = wdFan.goal; wdFan.raf = 0; wdFanDraw(); return;
  }
  var passed = Math.min(50, time - wdFan.last || 16);
  wdFan.last = time;
  wdFan.at += gap * (1 - Math.exp(-passed / 110));
  wdFanDraw();
  wdFan.raf = requestAnimationFrame(wdFanMove);
}
function wdFanGo(goal) {
  wdFan.goal = goal;
  if (!wdFan.raf) { wdFan.last = performance.now(); wdFan.raf = requestAnimationFrame(wdFanMove); }
}
function wdFanTurn(steps) { wdFanGo(Math.round(wdFan.goal) + steps); }

function wdFanStart(fan) {
  if (fan.dataset.ready) return;
  fan.dataset.ready = '1';
  var moved = false;
  fan.addEventListener('pointerdown', function(event) {
    if (event.button) return;
    moved = false;
    cancelAnimationFrame(wdFan.raf); wdFan.raf = 0;
    wdFan.drag = { id: event.pointerId, x: event.clientX, from: wdFan.at, lastX: event.clientX, lastTime: event.timeStamp, speed: 0 };
  });
  fan.addEventListener('pointermove', function(event) {
    var drag = wdFan.drag;
    if (!drag || drag.id !== event.pointerId) return;
    var dx = event.clientX - drag.x;
    if (!moved) {
      if (Math.abs(dx) < 6) return;
      moved = true; fan.setPointerCapture(event.pointerId); fan.classList.add('is-turning');
    }
    var step = fan.clientWidth * .2, time = event.timeStamp - drag.lastTime;
    if (time > 0) drag.speed = .6 * drag.speed + .4 * (event.clientX - drag.lastX) / time;
    drag.lastX = event.clientX; drag.lastTime = event.timeStamp;
    wdFan.at = wdFan.goal = drag.from - dx / step;
    wdFanDraw();
  });
  function drop(event) {
    var drag = wdFan.drag;
    if (!drag || drag.id !== event.pointerId) return;
    wdFan.drag = null; fan.classList.remove('is-turning');
    // A quick flick turns a few cards further.
    var flick = moved && event.timeStamp - drag.lastTime < 80 ? drag.speed * 220 / (fan.clientWidth * .2) : 0;
    wdFanGo(Math.round(wdFan.at - Math.max(-6, Math.min(6, flick))));
  }
  fan.addEventListener('pointerup', drop);
  fan.addEventListener('pointercancel', drop);
  // After a drag, or on a card at the side, a click must not open a profile.
  fan.addEventListener('click', function(event) {
    if (moved) { moved = false; event.preventDefault(); event.stopPropagation(); return; }
    var card = event.target.closest('.pcard'), index = wdFan.cards.indexOf(card), count = wdFan.cards.length;
    if (index < 0) return;
    var off = ((index - Math.round(wdFan.goal)) % count + count) % count;
    if (off > count / 2) off -= count;
    if (off) { event.preventDefault(); event.stopPropagation(); wdFanTurn(off); }
  }, true);
  fan.parentNode.addEventListener('keydown', function(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault(); wdFanTurn(event.key === 'ArrowRight' ? 1 : -1);
  });
  document.getElementById('fan-prev').onclick = function() { wdFanTurn(-1); };
  document.getElementById('fan-next').onclick = function() { wdFanTurn(1); };
  new ResizeObserver(wdFanDraw).observe(fan);
}
var currentRosterRace = 'All';
function filterRosterRace(race) {
  currentRosterRace = race;
  document.querySelectorAll('[data-roster-race]').forEach(function(button) {
    button.setAttribute('aria-pressed', String(button.dataset.rosterRace === race));
  });
  renderRosterTableAndTiers();
}

// Members tab: cards grouped by rank, with a race filter.
var currentMembersRace = 'All';
function filterMembersRace(race) {
  currentMembersRace = race;
  renderMembersDeck();
}
function renderMembersDeck() {
  var members = getFullClanMembersList();
  var user = currentUser, canModerate = Boolean(user && isUserAdmin(user.email));
  var counts = { All: members.length };
  members.forEach(function(member) {
    var race = wdCardRace(member.race)[1];
    counts[race] = (counts[race] || 0) + 1;
  });
  if (!counts[currentMembersRace]) currentMembersRace = 'All';

  var bar = document.getElementById('members-race-filter');
  var focused = bar.contains(document.activeElement);
  bar.replaceChildren.apply(bar, ['All', 'Terran', 'Protoss', 'Zerg', 'Random', 'UMS'].filter(function(race) {
    return counts[race];
  }).map(function(race) {
    var button = wdNode('button', '', (race === 'All' ? 'All races' : race) + ' (' + counts[race] + ')');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(race === currentMembersRace));
    button.onclick = function() { filterMembersRace(race); };
    return button;
  }));
  if (focused) bar.querySelector('[aria-pressed=true]').focus();

  Object.keys(tiers).forEach(function(rank) {
    var deck = document.getElementById(tiers[rank]);
    var cards = members.filter(function(member) {
      return getWDRankInfo(member.rank)[0] === rank &&
        (currentMembersRace === 'All' || wdCardRace(member.race)[1] === currentMembersRace);
    }).sort(function(a, b) {
      return getWDRankOrder(a.rank) - getWDRankOrder(b.rank);
    }).map(function(member) {
      return wdCard(member, {
        line: member.status === 'Inactive' ? 'Inactive' : '',
        lead: rank === 'Founders' || rank === 'High Council',
        removeFrom: 'clan',
        onRemove: canModerate ? function() { adminDeleteMember(member.id); } : null
      });
    });
    deck.replaceChildren.apply(deck, cards);
    deck.parentNode.hidden = !cards.length;
    deck.parentNode.dataset.n = Math.min(cards.length, 6);
  });
}

// Player profile: one large card. The back shows results and the "About" text.
function wdRenderProfile(member) {
  var squad = memberSquadKey(member.id), race = wdCardRace(member.race), inactive = member.status === 'Inactive';
  var rank = getWDRankInfo(member.rank)[0];
  var card = document.getElementById('m-card');
  card.className = 'bigcard race-' + race[0] + (rank === 'Founders' || rank === 'High Council' ? ' is-lead' : '');

  var art = wdCard(member, { line: '', still: true }).querySelector('.pcard-art');
  document.getElementById('m-art').replaceChildren(art);
  document.getElementById('m-name').textContent = document.getElementById('m-name-back').textContent = wdCardName(member);
  document.getElementById('m-rank').innerHTML = getWDRankMarkHtml(member.rank) + '<span>' + rank + '</span>';
  var stream = wdStreamLink(member, 'stream-link', true);
  if (stream) document.getElementById('m-rank').appendChild(stream);

  var facts = document.getElementById('m-facts');
  facts.replaceChildren();
  function fact(label, html, text) {
    var row = wdNode('div'), icon = wdNode('i');
    icon.innerHTML = html || '';
    row.append(wdNode('dt', '', label), wdNode('dd', '', text));
    row.lastChild.prepend(icon);
    facts.appendChild(row);
  }
  fact('Squad', squadCrestHtml(squad), squad || 'No squad');
  fact('Race', '<b class="rank-race race-' + race[0] + '"></b>', race[1]);
  fact('Country', getMemberFlag(member), member.country || 'Global');
  fact('Status', '<b class="profile-dot' + (inactive ? ' is-off' : '') + '"></b>', inactive ? 'Inactive' : 'Active');

  document.getElementById('m-bio-text').textContent = member.bio || '';
  document.getElementById('m-bio-panel').hidden = !member.bio;
  wdTurnProfile(false, true);
}
// Called after the statistics are known.
function wdProfileTurnLabel(results) {
  var button = document.getElementById('m-turn');
  button.textContent = results ? 'Results (' + results + ')' : 'About';
  button.hidden = !results && document.getElementById('m-bio-panel').hidden;
}
function wdTurnProfile(back, instant) {
  var card = document.getElementById('m-card');
  function swap() {
    document.getElementById('m-front').hidden = back;
    document.getElementById('m-back').hidden = !back;
  }
  if (instant || !card.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { swap(); return; }
  card.animate([{ transform: 'rotateY(0)' }, { transform: 'rotateY(90deg)' }], { duration: 160, easing: 'ease-in' }).onfinish = function() {
    swap();
    card.animate([{ transform: 'rotateY(-90deg)' }, { transform: 'rotateY(0)' }], { duration: 220, easing: 'ease-out' });
    document.getElementById(back ? 'm-turn-back' : 'm-turn').focus({ preventScroll: true });
  };
}
document.addEventListener('keydown', function(event) {
  if (event.key !== 'Escape' || !document.getElementById('dossierModal').classList.contains('active')) return;
  var records = document.getElementById('wdMatchArchiveModal');
  if (records && records.classList.contains('active')) closeWdMatchArchive();
  else closeModal();
});
