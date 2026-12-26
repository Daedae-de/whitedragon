// Day and night. The choice stays in this browser (localStorage "wd_night").
// The script in the head sets data-night before the page is drawn.
(function () {
  var root = document.documentElement, buttons = document.querySelectorAll('[data-night-switch]');
  var MOON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M20.4 14.6A8.6 8.6 0 0 1 9.4 3.6a.6.6 0 0 0-.8-.7 9.7 9.7 0 1 0 12.5 12.5.6.6 0 0 0-.7-.8z"/></svg>';
  var SUN = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="4.6" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  function draw() {
    var night = root.hasAttribute('data-night'), label = night ? 'Day mode' : 'Night mode';
    buttons.forEach(function (button) {
      button.innerHTML = night ? SUN : MOON;
      if (button.id === 'wd-night') { button.setAttribute('aria-label', label); button.title = label; }
      else { var text = document.createElement('span'); text.textContent = label; button.appendChild(text); }
    });
  }
  buttons.forEach(function (button) {
    button.addEventListener('click', function () {
      var night = root.toggleAttribute('data-night');
      try { if (night) localStorage.setItem('wd_night', '1'); else localStorage.removeItem('wd_night'); } catch (e) {}
      draw();
    });
  });
  // The same site in another tab follows.
  addEventListener('storage', function (event) {
    if (event.key === 'wd_night') { root.toggleAttribute('data-night', event.newValue === '1'); draw(); }
  });
  draw();
})();
