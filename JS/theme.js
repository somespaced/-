/* Light/dark theme for the site.
 *
 * Loads synchronously in <head> so data-theme is written to <html> before the
 * first paint. The visitor's choice is saved in localStorage; with no saved
 * choice the site follows the OS color-scheme preference (dark by default).
 * The toggle button is injected at the top-right of the page header, aligned
 * with the header line (or fixed top-right when a page has no header).
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'somespace_theme';
  var THEME_COLOR = { dark: '#100F0F', light: '#FFFCF0' };
  var root = document.documentElement;
  var transitionTimer = null;
  var media = window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: light)')
    : null;

  var SUN_ICON =
    '<svg class="theme-icon theme-icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="4"/>' +
    '<path d="M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7"/>' +
    '</svg>';
  var MOON_ICON =
    '<svg class="theme-icon theme-icon-moon" viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true">' +
    '<path d="M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454z"/>' +
    '</svg>';

  /* Duration comes from the shared CSS token so the page fade, visualizer
     morph, and transition cleanup always agree. */
  function morphMs() {
    var value = parseFloat(
      getComputedStyle(root).getPropertyValue('--morph-duration')
    );
    return value > 0 ? value : 450;
  }

  function stored() {
    try {
      var value = localStorage.getItem(STORAGE_KEY);
      return value === 'light' || value === 'dark' ? value : null;
    } catch (e) {
      return null;
    }
  }

  function systemTheme() {
    return media && media.matches ? 'light' : 'dark';
  }

  function currentTheme() {
    return root.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  function updateMeta(theme) {
    var color = document.querySelector('meta[name="theme-color"]');
    if (color) color.setAttribute('content', THEME_COLOR[theme]);
  }

  function updateToggle(theme) {
    var btn = document.querySelector('.theme-toggle');
    if (!btn) return;
    var next = theme === 'dark' ? 'light' : 'dark';
    // Swap via a data attribute instead of replacing the SVG, so the clicked
    // icon stays in the DOM and click targets keep their button ancestor.
    btn.setAttribute('data-next', next);
    var label = 'Switch to ' + next + ' mode';
    btn.setAttribute('aria-label', label);
    btn.title = label;
  }

  function startTransition() {
    if (!document.body) return;
    root.classList.add('theme-transition');
    if (transitionTimer) clearTimeout(transitionTimer);
    transitionTimer = setTimeout(function () {
      root.classList.remove('theme-transition');
      transitionTimer = null;
    }, morphMs() + 50);
  }

  function apply(theme, persist, initial) {
    var next = theme === 'light' ? 'light' : 'dark';
    var changed = root.getAttribute('data-theme') !== next;
    if (changed && !initial) startTransition();
    root.setAttribute('data-theme', next);
    updateMeta(next);
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch (e) {}
    }
    updateToggle(next);
    if (changed && !initial) {
      document.dispatchEvent(
        new CustomEvent('somespacethemachange', { detail: { theme: next } })
      );
    }
  }

  function toggle() {
    apply(currentTheme() === 'dark' ? 'light' : 'dark', true, false);
  }

  function injectToggle() {
    if (document.querySelector('.theme-toggle')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-toggle';
    btn.innerHTML = SUN_ICON + MOON_ICON;
    var spot = document.querySelector('header h1') || document.querySelector('header');
    if (spot) {
      btn.classList.add('theme-toggle--corner');
      spot.appendChild(btn);
    } else if (document.body) {
      btn.classList.add('theme-toggle--floating');
      document.body.insertBefore(btn, document.body.firstChild);
    }
    btn.addEventListener('click', toggle);
    updateToggle(currentTheme());
  }

  apply(stored() || systemTheme(), false, true);

  if (media) {
    var onSystemChange = function () {
      if (!stored()) apply(systemTheme(), false, false);
    };
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onSystemChange);
    } else if (typeof media.addListener === 'function') {
      media.addListener(onSystemChange);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      injectToggle();
      updateMeta(currentTheme());
    });
  } else {
    injectToggle();
    updateMeta(currentTheme());
  }

  window.somespaceTheme = {
    get: currentTheme,
    set: function (theme) {
      apply(theme, true, false);
    },
    toggle: toggle
  };
})();
