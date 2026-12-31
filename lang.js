// English and Korean. The website is written in English; this file replaces the
// texts with the words from lang-ko.js. Names, posts and other content that
// members write are never translated.
(function() {
  var STORE = 'wd_lang', words = window.WD_KO, lang = 'en', button = document.getElementById('wd-lang');
  try { lang = localStorage.getItem(STORE) || (/^ko\b/i.test(navigator.language) ? 'ko' : 'en'); } catch (e) {}
  if (lang !== 'ko') lang = 'en';

  var OWN_TEXT = '.dcard-line,.dcard-title,.rank-name,.pcard-text>strong,.set-side,.match-note,#art-modal-body,#art-modal-title,#m-bio-text,#m-name,#m-name-back,.live-name,.duel-name,textarea,script,style,iframe,.league-row input,#pick';
  var MONTHS = {}, DAYS = { Mon: '월', Tue: '화', Wed: '수', Thu: '목', Fri: '금', Sat: '토', Sun: '일' };
  ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].forEach(function(name, i) { MONTHS[name] = MONTHS[name.slice(0, 3)] = i + 1; });
  MONTHS.Sept = 9;

  // Country names come from the browser.
  var countries = null;
  function country(name) {
    if (!countries) {
      countries = {};
      try {
        var en = new Intl.DisplayNames(['en'], { type: 'region' }), ko = new Intl.DisplayNames(['ko'], { type: 'region' });
        for (var a = 65; a < 91; a++) for (var b = 65; b < 91; b++) {
          var code = String.fromCharCode(a, b), label = en.of(code);
          if (label !== code) { countries[label] = ko.of(code); countries['(' + code + ')'] = ko.of(code) + ' (' + code + ')'; }
        }
      } catch (e) {}
    }
    var code2 = /\([A-Z]{2}\)$/.exec(name);
    return countries[code2 ? code2[0] : name] || null;
  }
  function t(text) { return ko(text) || text; }

  var RULES = [
    [/^Tier ([SABCDEF])$/, '$1 티어'], [/^Tier of (.+)$/, '$1 님의 티어'], [/^(\d+) MMR and more$/, '$1 MMR 이상'], [/^below (\d+) MMR$/, '$1 MMR 미만'], [/^(\d+) to (\d+) MMR$/, '$1~$2 MMR'],
    [/^White Dragon StarCraft League season (\d+)$/, '화이트 드래곤 스타크래프트 리그 시즌 $1'], [/^Register for season (\d+)$/, '시즌 $1 참가 신청'], [/^Open registration for season (\d+)$/, '시즌 $1 참가 신청 열기'], [/^Champion of season (\d+)$/, '시즌 $1 우승'], [/^Final score (.+)$/, '결승 스코어 $1'],
    [/^(\d+) and more$/, '$1 이상'], [/^below (\d+)$/, '$1 미만'], [/^(\d+) to (\d+)$/, '$1~$2'], [/^Your time \((.+)\)$/, '내 시간 ($1)'], [/^Moved (\d) of (\d) times$/, '$2번 중 $1번 변경'], [/^(\d+) replays?$/, '리플레이 $1개'],
    [/^Next: season (\d+) in (.+)\.$/, function(m) { return '다음: 시즌 ' + m[1] + ', ' + m[2].replace(/Division\s([A-Z])/g, '디비전 $1').replace(' and ', '와 '); }],
    [/^(\d+) match(?:es)? open$/, '남은 경기 $1개'], [/^([123])(?:st|nd|rd) place$/, '$1위'],
    [/^(\d+) players?$/, '선수 $1명'], [/^(\d+) matches in (\d+) rounds$/, '$2라운드, 총 $1경기'], [/^Round of (\d+)$/, '$1강'], [/^Qualifying week (\d)$/, '예선 $1주차'], [/^Week (\d)$/, '$1주차'], [/^Copy part (\d+)$/, '$1부분 복사'], [/^(\d+) registrations? (?:is|are) waiting$/, '승인 대기 중인 신청 $1건'], [/^([+−]?\d+) points?$/, '$1점'], [/^(Change|Enter) score: (.+)$/, function(m) { return t(m[1] + ' score') + ': ' + m[2]; }], [/^Place (\d+), (-?\d+) points$/, '$1위, $2점'], [/^Week (\d) of (\d)$/, '$2주 중 $1주차'], [/^(\d) weeks$/, '$1주'], [/^Game (\d)$/, '$1경기'], [/^Map of game (\d)$/, '$1경기 맵'], [/^WDSL (Qualifying week \d) starts$/, function(m) { return 'WDSL ' + t(m[1]) + ' 시작'; }], [/^WDSL (Qualifying week \d) ends$/, function(m) { return 'WDSL ' + t(m[1]) + ' 마감'; }], [/^(\d+) games? open$/, '남은 경기 $1개'], [/^(.+) won$/, '$1 승리'], [/^(\d) weeks with (\d) games each\. Then the best (\d+) go on\.$/, '$1주 동안 매주 $2경기를 치르고 상위 $3명이 진출합니다.'], [/^Confirm all (\d+) reported scores$/, '보고된 결과 $1개 모두 확인'], [/^Draw: (.+)$/, function(m) { return '추첨: ' + t(m[1]); }],
    [/^Waiting for confirmation \((\d+)\)$/, '승인 대기 ($1)'], [/^(.+) did not show up$/, '$1 님 불참'], [/^(\d+) MMR, (.+)$/, function(m) { return m[1] + ' MMR, ' + t(m[2]); }], [/^(\d+) MMR \((.+)\)$/, function(m) { return m[1] + ' MMR (' + t(m[2]) + ')'; }],
    [/^Close the registration and draw the first matches\? (\d+) players take part\.$/, '참가 신청을 마감하고 첫 경기를 추첨할까요? 선수 $1명이 참가합니다.'], [/^Draw the first matches\? (\d+) players take part\.$/, '첫 경기를 추첨할까요? 선수 $1명이 참가합니다.'], [/^The draw needs at least (\d+) confirmed players\.$/, '추첨하려면 승인된 선수가 최소 $1명 필요합니다.'],
    [/^Remove (.+) from this season\?$/, '$1 님을 이번 시즌에서 제거할까요?'], [/^Remove (.+) from the White Dragon StarCraft League$/, '$1 님을 화이트 드래곤 스타크래프트 리그에서 제거'], [/^Delete the registration of (.+)\?$/, '$1 님의 신청을 삭제할까요?'],
    [/^(\d{1,2}) ([A-Z][a-z]{2,8}) (\d{4})$/, function(m) { return MONTHS[m[2]] && m[3] + '년 ' + MONTHS[m[2]] + '월 ' + m[1] + '일'; }],
    [/^(\d{1,2}) ([A-Z][a-z]{2,8})$/, function(m) { return MONTHS[m[2]] && MONTHS[m[2]] + '월 ' + m[1] + '일'; }],
    [/^([A-Z][a-z]{2}),? (\d{1,2}) ([A-Z][a-z]{2,8})$/, function(m) { return DAYS[m[1]] && MONTHS[m[3]] && MONTHS[m[3]] + '월 ' + m[2] + '일 (' + DAYS[m[1]] + ')'; }],
    [/^([A-Z][a-z]{2}), ([A-Z][a-z]{2,8}) (\d{1,2})$/, function(m) { return DAYS[m[1]] && MONTHS[m[2]] && MONTHS[m[2]] + '월 ' + m[3] + '일 (' + DAYS[m[1]] + ')'; }],
    [/^([A-Z][a-z]{2,8}) (\d{4})$/, function(m) { return MONTHS[m[1]] && m[2] + '년 ' + MONTHS[m[1]] + '월'; }],
    [/^(\d+) points?$/, '$1점'], [/^(\d+) W (\d+) L$/, '$1승 $2패'], [/^(\d+)(?:st|nd|rd|th)$/, '$1위'],
    [/^Hello, (.+)$/, '안녕하세요, $1님'], [/^by (.+)$/, '작성자 $1'],
    [/^(?:BWCL )?[Ss]eason (\d+)$/, function(m) { return (/^BWCL/.test(m[0]) ? 'BWCL ' : '') + '시즌 ' + m[1]; }],
    [/^Division ([A-Z])$/, '디비전 $1'], [/^Promoted to Division ([A-Z])$/, '디비전 $1 승격'],
    [/^White Dragon plays in (.+)\.$/, function(m) { return '화이트 드래곤은 ' + m[1].replace(/Division ([A-Z])/g, '디비전 $1').replace(' and ', '와 ') + '에서 뜁니다.'; }],
    [/^Edit table of Division ([A-Z])$/, '디비전 $1 순위표 수정'], [/^Remove season (\d+)$/, '시즌 $1 삭제'],
    [/^Remove season (\d+) with all its tables\?$/, '시즌 $1과 모든 순위표를 삭제할까요?'], [/^Season (\d+) already exists\.$/, '시즌 $1은(는) 이미 있습니다.'],
    [/^Clan (\d)$/, '클랜 $1'], [/^Points of clan (\d)$/, '클랜 $1 점수'], [/^Note for clan (\d)$/, '클랜 $1 메모'],
    [/^Results \((\d+)\)$/, '결과 ($1)'], [/^All results \((\d+)\)$/, '전체 결과 ($1)'],
    [/^(\d+) of (\d+) accounts$/, '계정 $2개 중 $1개'], [/^(\d+) applications loaded\.$/, '신청 $1건을 불러왔습니다.'],
    [/^(\d+) active members$/, '활동 멤버 $1명'], [/^(\d+) more in the calendar\.$/, '일정에 $1건 더 있습니다.'],
    [/^(\d+) documents · (.+)$/, '문서 $1개 · $2'], [/^Default app initialized · (.+)$/, '초기화 완료 · $1'],
    [/^SYNC STATUS · (.+)$/, '동기화 상태 · $1'], [/^event · (.+)$/i, '일정 · $1'],
    [/^Edit match: (.+)$/, '경기 수정: $1'], [/^Remove set (\d+)$/, '세트 $1 삭제'], [/^Go to page (\d+)$/, '$1페이지로 이동'], [/^Page (\d+) of (\d+)$/, '$2페이지 중 $1페이지'],
    [/^Remove (.+) from the squad$/, '$1 선수를 스쿼드에서 제거'], [/^Remove (.+) from the clan$/, '$1 님을 클랜에서 제거'],
    [/^Remove (.+) from the clan permanently\?$/, '$1 님을 클랜에서 완전히 제거할까요?'],
    [/^Write to (.+) on Discord$/, '$1 님에게 디스코드로 연락'],
    [/^Watch (.+) live on (.+)$/, '$2에서 $1 님의 방송 보기'],
    [/^Please fill in “(.+)”\.$/, function(m) { return '“' + t(m[1]) + '” 항목을 입력해 주세요.'; }], [/^Please check “(.+)”\.$/, function(m) { return '“' + t(m[1]) + '” 항목을 확인해 주세요.'; }],
    [/^(\d+) image\(s\) pasted and attached successfully!$/, '이미지 $1장을 붙여 넣었습니다.'], [/^Open the (.+) channel of (.+)$/, '$2의 $1 채널 열기'], [/^Enlarge the picture of (.+)$/, '$1 사진 크게 보기'], [/^Member for (.+)$/, '$1의 멤버'], [/^Role for (.+)$/, '$1의 권한'], [/^Application status for (.+)$/, '$1 신청 상태'],
    [/^(.+) was added\.$/, '$1 님을 추가했습니다.'], [/^(.+) was removed\.$/, '$1 님을 제거했습니다.'], [/^Player added to (WD-[ABC])\.$/, '$1에 선수를 추가했습니다.'],
    [/^(.+) is already linked to another account\.$/, '$1 님은 이미 다른 계정과 연결되어 있습니다.'],
    [/^We sent a link to (.+)\.$/, '$1 주소로 링크를 보냈습니다.'], [/^We sent the link again to (.+)\.$/, '$1 주소로 링크를 다시 보냈습니다.'],
    [/^Account created\. .*Confirm the email sent to (.+) first\.$/, '계정을 만들었습니다. 먼저 $1 주소로 보낸 이메일을 확인해 주세요. 관리자가 멤버와 연결할 때까지는 게스트로 이용합니다.'],
    [/^WD statistics from ([\d-]+)\. Earlier results are excluded\.(.*)$/, function(m) { return 'WD 전적은 ' + m[1] + '부터 집계합니다. 이전 결과는 제외됩니다.' + (m[2].trim() ? ' ' + t(m[2].trim()) : ''); }],
    [/^(?:Save|Upload|Delete|Download|Link|Member deletion|Squad sync|Save to Firebase) failed: (.+)$/, '실패했습니다: $1'], [/^Could not save: (.+)$/, '저장하지 못했습니다: $1'],
    [/^Application link copied: (.+)$/, '신청 링크를 복사했습니다: $1'], [/^Selected: (.+)$/, '선택: $1'],
    [/^Please log in to (.+)\.$/, '먼저 로그인해 주세요.'], [/^Please confirm your e-mail address (.+) first\. The link is in your inbox\.$/, '먼저 이메일 주소 $1 을(를) 확인해 주세요. 받은 편지함에 링크가 있습니다.'],
    [/^e\.g\. (.+)$/, function(m) { return '예: ' + (country(m[1]) || m[1]); }],
    [/^(Winner|Tournament champion): (.+)$/, function(m) { return (m[1] === 'Winner' ? '승자: ' : '대회 우승: ') + m[2]; }], [/^Score for (.+)$/, '$1 스코어'], [/^(\d+) registered$/, '$1명 등록됨'],
    // "Terran (17)", "Name[WD] (Founders)"
    [/^(.+) \((\d+)\)$/, function(m) { var word = ko(m[1]); return word && word + ' (' + m[2] + ')'; }],
    [/^(.+) \(([A-Z][a-z]+(?: [A-Z][a-z]+)?)\)$/, function(m) { return words[m[2]] && m[1] + ' (' + words[m[2]] + ')'; }],
    [/^(.+)\. Open (profile|match)$/, function(m) { return list(m[1], true) + (m[2] === 'match' ? '. 경기 열기' : '. 프로필 열기'); }]
  ];
  // "Loss, Clan League, 6 December 2026"
  function list(text, loose) {
    var known = 0, parts = text.split(', ').map(function(part) {
      var word = ko(part);
      if (word) known++;
      else if (!loose && !/^[\d.]+ [KM]?B$|^\d\d:\d\d/.test(part)) known = -99;
      return word || part;
    });
    return known > 0 || loose ? parts.join(', ') : null;
  }
  var memory = {};
  function ko(text) {
    var key = text.replace(/[\s\u00a0]+/g, ' ').trim();
    if (!/[A-Za-z]{2}|^\d+ W|^e\.g\./.test(key) || key.length > 700) return null;
    if (Object.prototype.hasOwnProperty.call(memory, key)) return memory[key];
    var found = Object.prototype.hasOwnProperty.call(words, key) ? words[key] : null;
    for (var i = 0; !found && i < RULES.length; i++) {
      var match = RULES[i][0].exec(key);
      if (match) found = typeof RULES[i][1] === 'string' ? key.replace(RULES[i][0], RULES[i][1]) : RULES[i][1](match);
    }
    if (!found && key.indexOf(', ') > 0) found = list(key);
    if (!found) found = country(key);
    return memory[key] = found || null;
  }

  var ATTRIBUTES = ['placeholder', 'aria-label', 'title', 'data-label'], originals = new WeakMap(), touched = [];
  function isContent(node) { return node.closest(OWN_TEXT) && !node.closest('#tab-about,.admin-preview,#apply-card,.rule-sheet,.rule-deck'); }
  function text(node) {
    var old = originals.get(node);
    if (old && node.data === old.ko) return;
    var word = ko(node.data);
    if (!word || !node.parentNode || isContent(node.parentNode)) return;
    // An option without its own value would otherwise send the Korean text.
    if (node.parentNode.nodeName === 'OPTION' && !node.parentNode.hasAttribute('value')) node.parentNode.value = node.parentNode.value;
    var made = /^\s*/.exec(node.data)[0] + word + /\s*$/.exec(node.data)[0];
    originals.set(node, { en: node.data, ko: made }); touched.push(new WeakRef(node));
    node.data = made;
  }
  function attributes(node) {
    if (node.closest('#pick')) return;
    ATTRIBUTES.forEach(function(name) {
      var value = node.getAttribute(name), store = originals.get(node) || {};
      if (!value || (store[name] && store[name].ko === value)) return;
      var word = ko(value);
      if (!word) return;
      if (!originals.has(node)) { originals.set(node, store); touched.push(new WeakRef(node)); }
      store[name] = { en: value, ko: word };
      node.setAttribute(name, word);
    });
  }
  function walk(root) {
    if (root.nodeType === 3) { text(root); return; }
    if (root.nodeType !== 1) return;
    attributes(root);
    root.querySelectorAll('[placeholder],[aria-label],[title],[data-label]').forEach(attributes);
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(text);
  }
  function back() {
    touched.forEach(function(ref) {
      var node = ref.deref(), store = node && originals.get(node);
      if (!store) return;
      if (node.nodeType === 3) { if (node.data === store.ko) node.data = store.en; }
      else ATTRIBUTES.forEach(function(name) { if (store[name] && node.getAttribute(name) === store[name].ko) node.setAttribute(name, store[name].en); });
      originals.delete(node);
    });
    touched = [];
  }
  var watcher = new MutationObserver(function(changes) {
    changes.forEach(function(change) {
      if (change.type === 'childList') change.addedNodes.forEach(walk);
      else if (change.type === 'characterData') text(change.target);
      else attributes(change.target);
    });
    if (touched.length > 20000) touched = touched.filter(function(ref) { var node = ref.deref(); return node && node.isConnected; });
  });

  function apply() {
    document.documentElement.lang = lang;
    if (lang === 'ko') {
      walk(document.body);
      watcher.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
    } else { watcher.disconnect(); back(); }
    button.textContent = lang === 'ko' ? 'EN' : 'KR';
    button.setAttribute('aria-label', lang === 'ko' ? 'Switch to English' : '한국어로 보기');
    button.lang = lang === 'ko' ? 'en' : 'ko';
  }
  button.addEventListener('click', function() {
    lang = lang === 'ko' ? 'en' : 'ko';
    try { localStorage.setItem(STORE, lang); } catch (e) {}
    apply();
  });
  apply();
})();
