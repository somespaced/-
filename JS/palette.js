/* Palette engine for the header word "space".
 *
 * This file loads synchronously in <head> so the colors are written to the
 * <html> element before the first paint. Navigating between pages therefore
 * never flashes white.
 *
 * Adding a palette (site-wide):
 *   - Add an entry to PALETTES below, and add its name to ORDER if the music
 *     page's palette button should include it.
 *   - Or from any page, after this script:
 *       somespacePalette.register("ocean", ["#001f3f", "#0074d9", "#39cccc",
 *                                          "#7fdbff", "#b10dc9"]);
 *     Pass { activate: true } to switch to it immediately, or { order: false }
 *     to keep it out of the normal cycle.
 *
 * Controlling the word from any page:
 *   somespacePalette.set("ocean")       // fixed palette, persists site-wide
 *   somespacePalette.next()             // next palette in ORDER
 *   somespacePalette.setMode("cycle")   // random color cycling
 *   somespacePalette.toggleCycle()      // cycling on/off, persists
 *   somespacePalette.onChange(fn)       // notified on palette/mode changes
 */
(function () {
  'use strict';

  var STORAGE_PALETTE = "somespace_palette";       // fixed palette name
  var STORAGE_MODE = "somespace_palette_mode";     // "fixed" | "cycle"
  var DEFAULT_PALETTE = "frequencies";
  var LETTER_SLOTS = 12;                           // words up to 12 letters
  var CYCLE_MS = 220;

  var PALETTES = {
    grayscale: ["#000000", "#444444", "#888888", "#bbbbbb", "#ffffff"],
    frequencies: ["#2d1b69", "#6a1b9a", "#b02a7a", "#f07c2a", "#ffe600"],
    viridis: ["#440154", "#3b528b", "#21918c", "#5ec962", "#fde725"],
    inferno: ["#000004", "#57106e", "#bc3754", "#f98e09", "#fcffa4"],
    plasma: ["#0d0887", "#7e03a8", "#cc4778", "#f89540", "#f0f921"],
    cividis: ["#002051", "#3c4d6e", "#7f7c75", "#bbaf71", "#fdea45"]
  };
  var ORDER = ["grayscale", "frequencies", "viridis", "inferno"];

  var mode = "fixed";
  var timer = null;
  var cycleStep = 0;
  var lastApplied = [];
  var listeners = [];
  var rulesInjected = false;

  function safeGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function safeSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) {}
  }

  function indexFor(name) {
    for (var i = 0; i < ORDER.length; i++) {
      if (ORDER[i] === name) return i;
    }
    return -1;
  }

  /* Accept a palette name, an index, or an old numeric storage value. */
  function nameFor(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === "number") return ORDER[value] || null;
    if (PALETTES[value]) return value;
    if (/^\d+$/.test(value)) return ORDER[parseInt(value, 10)] || null;
    return null;
  }

  function currentName() {
    var saved = safeGet(STORAGE_PALETTE);
    if (saved === null) return DEFAULT_PALETTE;
    return nameFor(saved) || DEFAULT_PALETTE;
  }

  function currentIndex() {
    return Math.max(0, indexFor(currentName()));
  }

  function paletteColors() {
    return PALETTES[currentName()] || PALETTES[DEFAULT_PALETTE];
  }

  function readMode() {
    return safeGet(STORAGE_MODE) === "cycle" ? "cycle" : "fixed";
  }

  function hexToRgb(hex) {
    var h = hex.replace("#", "");
    if (h.length === 3) {
      h = h.charAt(0) + h.charAt(0) +
          h.charAt(1) + h.charAt(1) +
          h.charAt(2) + h.charAt(2);
    }
    var n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  /* Keep dark hex entries legible on the dark header; leave other formats. */
  function visible(color) {
    if (!color || color.charAt(0) !== "#") return color;
    var c = hexToRgb(color);
    var brightness = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
    if (brightness >= 60) return color;
    var f = (60 - brightness) / (255 - brightness);
    var r = Math.round(c.r + (255 - c.r) * f);
    var g = Math.round(c.g + (255 - c.g) * f);
    var b = Math.round(c.b + (255 - c.b) * f);
    return "rgb(" + r + ", " + g + ", " + b + ")";
  }

  /* Random cycling: a rotating rainbow with a little jitter per letter. */
  function cyclingColors(count) {
    cycleStep = (cycleStep + 23) % 360;
    var spread = 360 / count;
    var list = [];
    for (var i = 0; i < count; i++) {
      var hue = (cycleStep + i * spread + Math.random() * 14) % 360;
      list.push("hsl(" + Math.round(hue) + ", 85%, 63%)");
    }
    return list;
  }

  function applyColors(list) {
    var root = document.documentElement;
    if (!root || !list || !list.length) return;
    lastApplied = [];
    for (var i = 0; i < LETTER_SLOTS; i++) {
      var color = visible(list[i % list.length]);
      lastApplied.push(color);
      root.style.setProperty("--palette-" + (i + 1), color);
    }
  }

  /* Generate one rule per letter instead of hard-coding them in the CSS. */
  function injectLetterRules() {
    if (rulesInjected || !document.head) return;
    var css = "";
    for (var i = 1; i <= LETTER_SLOTS; i++) {
      css += "#right span:nth-child(" + i + "){color:var(--palette-" + i + ");}";
    }
    var style = document.createElement("style");
    style.id = "space-palette-rules";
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
      applyColors(cyclingColors(LETTER_SLOTS));
    }, CYCLE_MS);
  }

  function applyCurrent() {
    if (mode === "cycle") {
      applyColors(cyclingColors(LETTER_SLOTS));
      startTimer();
    } else {
      stopTimer();
      applyColors(paletteColors());
    }
  }

  function emit() {
    var state = {
      name: currentName(),
      index: currentIndex(),
      mode: mode,
      colors: paletteColors(),
      displayColors: lastApplied.slice()
    };
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](state); } catch (e) {}
    }
    try {
      document.dispatchEvent(new CustomEvent("somespacepalettechange", { detail: state }));
    } catch (e) {}
  }

  function setPalette(value) {
    var name = nameFor(value);
    if (!name) return currentIndex();
    safeSet(STORAGE_PALETTE, name);
    if (mode === "cycle") {
      mode = "fixed";
      safeSet(STORAGE_MODE, mode);
    }
    applyCurrent();
    emit();
    return indexFor(name);
  }

  function nextPalette() {
    return setPalette(ORDER[(currentIndex() + 1) % ORDER.length]);
  }

  function setMode(next) {
    mode = next === "cycle" ? "cycle" : "fixed";
    safeSet(STORAGE_MODE, mode);
    applyCurrent();
    emit();
    return mode;
  }

  function toggleCycle() {
    return setMode(mode === "cycle" ? "fixed" : "cycle");
  }

  function register(name, colors, options) {
    if (!name || !colors || !colors.length) return false;
    PALETTES[name] = colors.slice();
    if (!options || options.order !== false) {
      if (indexFor(name) === -1) ORDER.push(name);
    }
    if (options && options.activate) setPalette(name);
    return true;
  }

  /* Kept for backwards compatibility with pages that called colorSpace(). */
  function colorSpace(colors) {
    applyColors(colors && colors.length ? colors : paletteColors());
  }

  window.somespacePalette = {
    palettes: PALETTES,
    order: ORDER,
    index: currentIndex,
    name: currentName,
    colors: paletteColors,
    displayColors: function () { return lastApplied.slice(); },
    mode: function () { return mode; },
    set: setPalette,
    next: nextPalette,
    setMode: setMode,
    toggleCycle: toggleCycle,
    register: register,
    colorSpace: colorSpace,
    onChange: function (fn) {
      if (typeof fn !== "function") return function () {};
      listeners.push(fn);
      return function () {
        var i = listeners.indexOf(fn);
        if (i !== -1) listeners.splice(i, 1);
      };
    }
  };

  window.addEventListener("storage", function (e) {
    if (e.key !== STORAGE_PALETTE && e.key !== STORAGE_MODE) return;
    mode = readMode();
    applyCurrent();
    emit();
  });

  /* Pause the cycle while the tab is hidden. */
  document.addEventListener("visibilitychange", function () {
    if (mode !== "cycle") return;
    if (document.hidden) {
      stopTimer();
    } else {
      applyColors(cyclingColors(LETTER_SLOTS));
      startTimer();
    }
  });

  mode = readMode();
  injectLetterRules();
  applyCurrent();
})();
