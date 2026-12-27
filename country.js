// Country fields suggest countries while you type: with flag, by keyboard or
// click. "Deutschland" or "독일" find Germany too. The names come from the
// country list of the profile form, so every saved country has its flag.
(function () {
  var COUNTRIES;
  function plain(text) { return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
  function load() {
    var names = [];
    ['en', navigator.language, 'de', 'ko', 'es', 'fr'].forEach(function (lang) { try { names.push(new Intl.DisplayNames([lang], { type: 'region' })); } catch (e) {} });
    var seen = {};
    COUNTRIES = [].slice.call(document.querySelectorAll('#edit-country-select option')).map(function (option) {
      var flag = getMemberFlag({ country: option.value }), code = (/alt="([A-Z]{2}) flag"/.exec(flag) || [])[1];
      var words = [option.value, option.textContent];
      if (code) names.forEach(function (list) { try { words.push(list.of(code)); } catch (e) {} });
      if (code === 'US') words.push('America');
      if (code === 'GB') words.push('England', 'Great Britain', 'UK');
      return { value: option.value, label: option.textContent.replace(/^[^A-Za-z\u00C0-\u024F]+/, '').trim(), code: code, flag: flag, words: words.map(plain) };
    }).filter(function (item) {
      if (!item.code || item.code === 'EU' || item.code === 'UM' || seen[item.code]) return false;
      return seen[item.code] = true;
    });
  }
  // Read now, while the page is still English: lang.js translates later.
  load();
  function find(text) {
    var wanted = plain(text), named = [], first = [], second = [];
    if (!wanted) return [];
    COUNTRIES.forEach(function (item) {
      // English names first: "pol" means Poland before Polynesia in other languages.
      if (plain(item.label).indexOf(wanted) === 0 || item.words.indexOf(wanted) >= 0) named.push(item);
      else if (item.words.some(function (word) { return word.indexOf(wanted) === 0; })) first.push(item);
      else if (wanted.length > 1 && item.words.some(function (word) { return word.indexOf(' ' + wanted) > 0; })) second.push(item);
    });
    // The exact name first, then by alphabet.
    [named, first].forEach(function (group) { group.sort(function (a, b) { return (b.words.indexOf(wanted) >= 0) - (a.words.indexOf(wanted) >= 0) || a.label.localeCompare(b.label); }); });
    return named.concat(first, second).slice(0, 6);
  }

  ['application-country', 'new-mem-country', 'wdsl-country'].forEach(function (id) {
    var input = document.getElementById(id);
    if (!input) return;
    var box = wdNode('div', 'country-box'), list = wdNode('ul', 'country-list'), shown = [], at = -1, own = false;
    input.replaceWith(box); box.append(input, list);
    list.id = id + '-list'; list.hidden = true; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Countries');
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', list.id); input.autocomplete = 'off';

    function mark(index) {
      at = index;
      [].forEach.call(list.children, function (node, i) { node.setAttribute('aria-selected', String(i === at)); if (i === at) node.scrollIntoView({ block: 'nearest' }); });
      if (at < 0) input.removeAttribute('aria-activedescendant'); else input.setAttribute('aria-activedescendant', list.id + '-' + at);
    }
    function close() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); mark(-1); }
    function open() {
      shown = find(input.value);
      if (!shown.length || (shown.length === 1 && shown[0].value === input.value)) { close(); return; }
      list.replaceChildren.apply(list, shown.map(function (item, i) {
        var node = wdNode('li'), flag = wdNode('i');
        flag.innerHTML = item.flag; flag.setAttribute('aria-hidden', 'true');
        node.id = list.id + '-' + i; node.setAttribute('role', 'option');
        node.append(flag, wdNode('span', '', item.label));
        node.addEventListener('pointerdown', function (event) { event.preventDefault(); });
        node.addEventListener('click', function () { choose(item); });
        return node;
      }));
      list.hidden = false; input.setAttribute('aria-expanded', 'true'); mark(0);
    }
    function choose(item) {
      input.value = item.value; close();
      own = true; input.dispatchEvent(new Event('input', { bubbles: true })); own = false;
    }
    input.addEventListener('input', function () { if (!own) open(); });
    input.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (list.hidden) open(); else mark((at + (event.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length);
        event.preventDefault();
      } else if (event.key === 'Enter' && !list.hidden) { event.preventDefault(); choose(shown[at]); }
      else if (event.key === 'Escape' && !list.hidden) { event.preventDefault(); event.stopPropagation(); close(); }
    });
    // Leaving the field turns "germany" or "Deutschland" into "Germany".
    input.addEventListener('blur', function () {
      var wanted = plain(input.value), hit = wanted && find(input.value).filter(function (item) { return item.words.indexOf(wanted) >= 0; })[0];
      if (hit && hit.value !== input.value) choose(hit); else close();
    });
  });
})();
