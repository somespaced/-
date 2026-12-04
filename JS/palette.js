/* Colors the letters of the header word "space" with the active palette. */
(function () {
  'use strict';

  var PALETTES = {
    grayscale: ["#000000", "#444444", "#888888", "#bbbbbb", "#ffffff"],
    frequencies: ["#2d1b69", "#6a1b9a", "#b02a7a", "#f07c2a", "#ffe600"],
    viridis: ["#440154", "#3b528b", "#21918c", "#5ec962", "#fde725"],
    inferno: ["#000004", "#57106e", "#bc3754", "#f98e09", "#fcffa4"],
    plasma: ["#0d0887", "#7e03a8", "#cc4778", "#f89540", "#f0f921"],
    cividis: ["#002051", "#3c4d6e", "#7f7c75", "#bbaf71", "#fdea45"]
  };
  var ORDER = ["grayscale", "frequencies", "viridis", "inferno"];

  function paletteIndex() {
    var i = 1;
    try {
      var saved = parseInt(localStorage.getItem("somespace_palette"), 10);
      if (!isNaN(saved) && saved >= 0 && saved < ORDER.length) i = saved;
    } catch (e) {}
    return i;
  }

  function paletteColors() {
    return PALETTES[ORDER[paletteIndex()]] || PALETTES.frequencies;
  }

  function hexToRgb(hex) {
    var h = hex.replace("#", "");
    var n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  /* Keep dark palette entries legible on the dark header. */
  function visible(hex) {
    var c = hexToRgb(hex);
    var brightness = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
    if (brightness >= 60) return hex;
    var f = (60 - brightness) / (255 - brightness);
    var r = Math.round(c.r + (255 - c.r) * f);
    var g = Math.round(c.g + (255 - c.g) * f);
    var b = Math.round(c.b + (255 - c.b) * f);
    return "rgb(" + r + ", " + g + ", " + b + ")";
  }

  function colorSpace(colors) {
    var el = document.getElementById("right");
    if (!el) return;
    var list = (colors && colors.length ? colors : paletteColors()).map(visible);
    var text = "space";
    el.textContent = "";
    for (var i = 0; i < text.length; i++) {
      var span = document.createElement("span");
      span.textContent = text.charAt(i);
      span.style.color = list[i % list.length];
      el.appendChild(span);
    }
    el.appendChild(document.createTextNode(" "));
  }

  window.somespacePalette = {
    palettes: PALETTES,
    order: ORDER,
    colors: paletteColors,
    colorSpace: colorSpace
  };

  window.addEventListener("storage", function (e) {
    if (e.key === "somespace_palette") colorSpace();
  });

  function init() {
    colorSpace();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
