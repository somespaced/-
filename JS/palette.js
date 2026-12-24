/* Palette engine for the header word "space". See README.md for the API. */
(function () {
  'use strict';

  var STALE_KEYS = ['somespace_palette', 'somespace_palette_mode'];
  var DEFAULT_PALETTE = 'frequencies';
  var LETTER_SLOTS = 12; // words up to 12 letters
  var CYCLE_MS = 220;
  var HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

  var PALETTES = {
    grayscale: ['#000000', '#444444', '#888888', '#bbbbbb', '#ffffff'],
    frequencies: ['#2d1b69', '#6a1b9a', '#b02a7a', '#f07c2a', '#ffe600'],
    viridis: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'],
    inferno: ['#000004', '#57106e', '#bc3754', '#f98e09', '#fcffa4'],
    plasma: ['#0d0887', '#7e03a8', '#cc4778', '#f89540', '#f0f921'],
    cividis: ['#002051', '#3c4d6e', '#7f7c75', '#bbaf71', '#fdea45'],
    flexoki: ['#641f46', '#9d4310', '#ad8301', '#879a39', '#a2dece']
  };
  var ORDER = ['grayscale', 'frequencies', 'viridis', 'inferno', 'flexoki'];

  var mode = 'load'; // "load" | "fixed" | "cycle"
  var selectedName = DEFAULT_PALETTE;
  var timer = null;
  var cycleStep = 0;
  var lastSource = []; // raw source colors before theme visibility filtering
  var lastApplied = []; // visible()-adjusted CSS colors for the word
  var listeners = [];
  var rulesInjected = false;

  function isHex(value) {
    return typeof value === 'string' && HEX_RE.test(value);
  }

  function validColors(colors) {
    if (!Array.isArray(colors) || !colors.length) return false;
    for (var i = 0; i < colors.length; i++) {
      if (!isHex(colors[i])) return false;
    }
    return true;
  }

  function indexFor(name) {
    for (var i = 0; i < ORDER.length; i++) {
      if (ORDER[i] === name) return i;
    }
    return -1;
  }

  /* Accept a palette name, an index, or an old numeric value. */
  function nameFor(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === 'number') return ORDER[value] || null;
    if (PALETTES[value] && validColors(PALETTES[value])) return value;
    if (/^\d+$/.test(value)) return ORDER[parseInt(value, 10)] || null;
    return null;
  }

  function selectedIndex() {
    return Math.max(0, indexFor(selectedName));
  }

  function selectedColors() {
    var colors = PALETTES[selectedName];
    return validColors(colors) ? colors : PALETTES[DEFAULT_PALETTE];
  }

  function hexToRgb(hex) {
    if (!isHex(hex)) return null;
    var h = hex.replace('#', '');
    if (h.length === 3) {
      h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    }
    var n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function isLightTheme() {
    return document.documentElement.getAttribute('data-theme') === 'light';
  }

  /* Keep hex entries legible against the current header background:
     darken light colors on paper, lighten dark colors on black. */
  function visible(color) {
    if (!isHex(color)) return color;
    var c = hexToRgb(color);
    var brightness = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
    if (isLightTheme()) {
      var max = 140;
      if (brightness <= max) return color;
      var f = (brightness - max) / brightness;
      return 'rgb(' + Math.round(c.r * (1 - f)) + ', ' +
        Math.round(c.g * (1 - f)) + ', ' + Math.round(c.b * (1 - f)) + ')';
    }
    if (brightness >= 60) return color;
    var g2 = (60 - brightness) / (255 - brightness);
    return 'rgb(' + Math.round(c.r + (255 - c.r) * g2) + ', ' +
      Math.round(c.g + (255 - c.g) * g2) + ', ' +
      Math.round(c.b + (255 - c.b) * g2) + ')';
  }

  /* The original reload behavior: one random color for the whole word. */
  function randomHex() {
    var n = Math.floor(Math.random() * 0x1000000);
    var hex = n.toString(16);
    while (hex.length < 6) hex = '0' + hex;
    return '#' + hex;
  }

  function cycleLightness() {
    return isLightTheme() ? 45 : 63;
  }

  function hslColor(hue) {
    return 'hsl(' + Math.round(hue) + ', 85%, ' + cycleLightness() + '%)';
  }

  /* Random cycling: a rotating rainbow with a little jitter per letter. */
  function cyclingColors(count) {
    cycleStep = (cycleStep + 23) % 360;
    var spread = 360 / count;
    var list = [];
    for (var i = 0; i < count; i++) {
      var hue = (cycleStep + i * spread + Math.random() * 14) % 360;
      list.push(hslColor(hue));
    }
    return list;
  }

  /* One fresh hue for the about page's secret button. */
  function cycleColor() {
    return hslColor(Math.random() * 360);
  }

  function applyRaw(list) {
    if (!list || !list.length) return;
    lastSource = list.slice();
    var root = document.documentElement;
    if (!root) return;
    lastApplied = [];
    for (var i = 0; i < LETTER_SLOTS; i++) {
      var color = visible(list[i % list.length]);
      lastApplied.push(color);
      root.style.setProperty('--palette-' + (i + 1), color);
    }
  }

  /* Generate one rule per letter instead of hard-coding them in the CSS. */
  function injectLetterRules() {
    if (rulesInjected || !document.head) return;
    var css = '';
    for (var i = 1; i <= LETTER_SLOTS; i++) {
      css += '#right span:nth-child(' + i + '){color:var(--palette-' + i + ');}';
    }
    var style = document.createElement('style');
    style.id = 'space-palette-rules';
    style.textContent = css;
    document.head.appendChild(style);
    rulesInjected = true;
  }

  function stopTimer() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function startTimer() {
    if (timer) return;
    timer = setInterval(function () {
      applyRaw(cyclingColors(LETTER_SLOTS));
    }, CYCLE_MS);
  }

  function applyCurrent() {
    if (mode === 'cycle') {
      applyRaw(cyclingColors(LETTER_SLOTS));
      startTimer();
    } else if (mode === 'load') {
      stopTimer();
      applyRaw([randomHex()]);
    } else {
      stopTimer();
      applyRaw(selectedColors());
    }
  }

  /* Theme-resolved palette for the player swatch and visualizer. */
  function resolve(name) {
    var target = PALETTES[name] ? name : selectedName;
    var raw = PALETTES[target];
    if (!validColors(raw)) raw = PALETTES[DEFAULT_PALETTE];
    var light = isLightTheme();
    var ordered = light ? raw.slice().reverse() : raw.slice();
    var stops = [];
    for (var i = 0; i < ordered.length; i++) {
      var c = hexToRgb(ordered[i]);
      if (c) stops.push(c);
    }
    var css = stops.map(function (c) {
      return 'rgb(' + c.r + ',' + c.g + ',' + c.b + ')';
    });
    return {
      name: target,
      theme: light ? 'light' : 'dark',
      raw: raw.slice(),
      stops: stops,
      css: css,
      swatch: ordered
    };
  }

  function state() {
    return {
      name: selectedName,
      index: selectedIndex(),
      mode: mode,
      theme: isLightTheme() ? 'light' : 'dark',
      colors: selectedColors().slice(),
      displayColors: lastApplied.slice(),
      resolved: resolve(selectedName)
    };
  }

  function emit() {
    var current = state();
    for (var i = 0; i < listeners.length; i++) {
      listeners[i](current);
    }
  }

  function setPalette(value) {
    var name = nameFor(value);
    if (!name) return selectedIndex();
    selectedName = name;
    mode = 'fixed';
    applyCurrent();
    emit();
    return indexFor(name);
  }

  function nextPalette() {
    return setPalette(ORDER[(selectedIndex() + 1) % ORDER.length]);
  }

  function setMode(next) {
    if (next === 'cycle') {
      mode = 'cycle';
    } else if (next === 'load' || next === 'random') {
      mode = 'load';
    } else {
      mode = 'fixed';
    }
    applyCurrent();
    emit();
    return mode;
  }

  function toggleCycle() {
    return setMode(mode === 'cycle' ? 'load' : 'cycle');
  }

  function register(name, colors, options) {
    if (typeof name !== 'string' || !name || !validColors(colors)) return false;
    PALETTES[name] = colors.slice();
    if (!options || options.order !== false) {
      if (indexFor(name) === -1) ORDER.push(name);
    }
    if (options && options.activate) setPalette(name);
    return true;
  }

  window.somespacePalette = {
    palettes: PALETTES,
    order: ORDER,
    index: selectedIndex,
    name: function () { return selectedName; },
    colors: selectedColors,
    displayColors: function () { return lastApplied.slice(); },
    mode: function () { return mode; },
    state: state,
    resolve: resolve,
    cycleColor: cycleColor,
    set: setPalette,
    next: nextPalette,
    setMode: setMode,
    toggleCycle: toggleCycle,
    register: register,
    hexToRgb: hexToRgb,
    onChange: function (fn) {
      if (typeof fn !== 'function') return function () {};
      listeners.push(fn);
      return function () {
        var i = listeners.indexOf(fn);
        if (i !== -1) listeners.splice(i, 1);
      };
    }
  };

  /* Re-filter the current raw colors when the theme flips, then notify
     every consumer through the same onChange path. */
  document.addEventListener('somespacethemachange', function () {
    if (lastSource.length) applyRaw(lastSource);
    else applyCurrent();
    emit();
  });

  /* Pause the cycle while the tab is hidden. */
  document.addEventListener('visibilitychange', function () {
    if (mode !== 'cycle') return;
    if (document.hidden) {
      stopTimer();
    } else {
      applyRaw(cyclingColors(LETTER_SLOTS));
      startTimer();
    }
  });

  /* Older versions saved a site-wide palette; drop those keys. */
  try {
    for (var k = 0; k < STALE_KEYS.length; k++) {
      localStorage.removeItem(STALE_KEYS[k]);
    }
  } catch (e) {}

  injectLetterRules();
  applyCurrent();
})();
