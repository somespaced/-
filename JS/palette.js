/* Palette engine for the header word "space".
 *
 * Loads synchronously in <head> so the colors are written to <html> before the
 * first paint. The default is the original "reload" behavior: a random color
 * is picked each time a page loads (the generateRandomColor idea by Otto
 * Benson). Nothing is persisted, so every page starts fresh.
 *
 * Controls are page-local. The music page's palette button only changes that
 * page, and the about page's rainbow button only changes that page.
 * Hex colors are nudged for contrast against the active light/dark theme.
 *
 * Adding a palette (site-wide registry):
 *   - Add an entry to PALETTES below, and add its name to ORDER if the music
 *     page's palette button should include it.
 *   - Or from any page, after this script:
 *       somespacePalette.register("ocean", ["#001f3f", "#0074d9", "#39cccc",
 *                                          "#7fdbff", "#b10dc9"]);
 *     Pass { activate: true } to switch to it immediately, or { order: false }
 *     to keep it out of the normal cycle.
 *
 * Controlling the word from any page:
 *   somespacePalette.set("ocean")       // fixed palette, this page only
 *   somespacePalette.next()             // next palette in ORDER, this page only
 *   somespacePalette.setMode("cycle")   // random color cycling, this page only
 *   somespacePalette.setMode("load")    // back to random-on-reload
 *   somespacePalette.toggleCycle()      // cycling on/off, this page only
 *   somespacePalette.onChange(fn)       // notified on palette/mode changes
 */
(function () {
  'use strict';

  var STALE_KEYS = ["somespace_palette", "somespace_palette_mode"];
  var DEFAULT_PALETTE = "frequencies";
  var LETTER_SLOTS = 12;                           // words up to 12 letters
  var CYCLE_MS = 220;

  var PALETTES = {
    grayscale: ["#000000", "#444444", "#888888", "#bbbbbb", "#ffffff"],
    frequencies: ["#2d1b69", "#6a1b9a", "#b02a7a", "#f07c2a", "#ffe600"],
    viridis: ["#440154", "#3b528b", "#21918c", "#5ec962", "#fde725"],
    inferno: ["#000004", "#57106e", "#bc3754", "#f98e09", "#fcffa4"],
    plasma: ["#0d0887", "#7e03a8", "#cc4778", "#f89540", "#f0f921"],
    cividis: ["#002051", "#3c4d6e", "#7f7c75", "#bbaf71", "#fdea45"],
    flexoki: ["#641f46", "#9d4310", "#ad8301", "#879a39", "#a2dece"]
  };
  var ORDER = ["grayscale", "frequencies", "viridis", "inferno", "flexoki"];

  var mode = "load";                 // "load" | "fixed" | "cycle"
  var selectedName = DEFAULT_PALETTE;
  var timer = null;
  var cycleStep = 0;
  var lastApplied = [];
  var listeners = [];
  var rulesInjected = false;

  function indexFor(name) {
    for (var i = 0; i < ORDER.length; i++) {
      if (ORDER[i] === name) return i;
    }
    return -1;
  }

  /* Accept a palette name, an index, or an old numeric value. */
  function nameFor(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === "number") return ORDER[value] || null;
    if (PALETTES[value]) return value;
    if (/^\d+$/.test(value)) return ORDER[parseInt(value, 10)] || null;
    return null;
  }

  function selectedIndex() {
    return Math.max(0, indexFor(selectedName));
  }

  function selectedColors() {
    return PALETTES[selectedName] || PALETTES[DEFAULT_PALETTE];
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

  function isLightTheme() {
    return document.documentElement.getAttribute("data-theme") === "light";
  }

  /* Keep hex entries legible against the current header background:
     darken light colors on paper, lighten dark colors on black. */
  function visible(color) {
    if (!color || color.charAt(0) !== "#") return color;
    var c = hexToRgb(color);
    var brightness = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
    if (isLightTheme()) {
      var max = 140;
      if (brightness <= max) return color;
      var f = (brightness - max) / brightness;
      var r = Math.round(c.r * (1 - f));
      var g = Math.round(c.g * (1 - f));
      var b = Math.round(c.b * (1 - f));
      return "rgb(" + r + ", " + g + ", " + b + ")";
    }
    if (brightness >= 60) return color;
    var g2 = (60 - brightness) / (255 - brightness);
    var r2 = Math.round(c.r + (255 - c.r) * g2);
    var gr2 = Math.round(c.g + (255 - c.g) * g2);
    var b2 = Math.round(c.b + (255 - c.b) * g2);
    return "rgb(" + r2 + ", " + gr2 + ", " + b2 + ")";
  }

  /* The original reload behavior: one random color for the whole word. */
  function randomHex() {
    var n = Math.floor(Math.random() * 0x1000000);
    var hex = n.toString(16);
    while (hex.length < 6) hex = "0" + hex;
    return "#" + hex;
  }

  /* Random cycling: a rotating rainbow with a little jitter per letter. */
  function cyclingColors(count) {
    cycleStep = (cycleStep + 23) % 360;
    var spread = 360 / count;
    var lightness = isLightTheme() ? 45 : 63;
    var list = [];
    for (var i = 0; i < count; i++) {
      var hue = (cycleStep + i * spread + Math.random() * 14) % 360;
      list.push("hsl(" + Math.round(hue) + ", 85%, " + lightness + "%)");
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
    } else if (mode === "load") {
      stopTimer();
      applyColors([randomHex()]);
    } else {
      stopTimer();
      applyColors(selectedColors());
    }
  }

  function emit() {
    var state = {
      name: selectedName,
      index: selectedIndex(),
      mode: mode,
      colors: selectedColors(),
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
    if (!name) return selectedIndex();
    selectedName = name;
    mode = "fixed";
    applyCurrent();
    emit();
    return indexFor(name);
  }

  function nextPalette() {
    return setPalette(ORDER[(selectedIndex() + 1) % ORDER.length]);
  }

  function setMode(next) {
    if (next === "cycle") {
      mode = "cycle";
    } else if (next === "load" || next === "random") {
      mode = "load";
    } else {
      mode = "fixed";
    }
    applyCurrent();
    emit();
    return mode;
  }

  function toggleCycle() {
    return setMode(mode === "cycle" ? "load" : "cycle");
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
    applyColors(colors && colors.length ? colors : selectedColors());
  }

  window.somespacePalette = {
    palettes: PALETTES,
    order: ORDER,
    index: selectedIndex,
    name: function () { return selectedName; },
    colors: selectedColors,
    displayColors: function () { return lastApplied.slice(); },
    mode: function () { return mode; },
    set: setPalette,
    next: nextPalette,
    setMode: setMode,
    toggleCycle: toggleCycle,
    register: register,
    colorSpace: colorSpace,
    hexToRgb: hexToRgb,
    onChange: function (fn) {
      if (typeof fn !== "function") return function () {};
      listeners.push(fn);
      return function () {
        var i = listeners.indexOf(fn);
        if (i !== -1) listeners.splice(i, 1);
      };
    }
  };

  /* Re-apply colors so they stay legible after a light/dark switch. */
  document.addEventListener("somespacethemachange", function () {
    applyCurrent();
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

  /* Older versions saved a site-wide palette; drop those keys. */
  try {
    for (var k = 0; k < STALE_KEYS.length; k++) {
      localStorage.removeItem(STALE_KEYS[k]);
    }
  } catch (e) {}

  injectLetterRules();
  applyCurrent();
})();
