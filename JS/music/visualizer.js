(function () {
  'use strict';

  const SPEC_MORPH_MS = 450; // palette transition length

  function createVisualizer(options) {
    const canvas = options.canvas;
    const palette = options.palette || {};
    const paletteMap = palette.palettes || {};
    const paletteOrder = palette.order || [];
    const hexToRgb = palette.hexToRgb;
    const getPlaying = options.getPlaying || function () { return false; };
    const getPaletteName = options.getPaletteName || function () { return ''; };

    const visCtx = canvas.getContext('2d');
    visCtx.imageSmoothingEnabled = false;

    let analyser = null;
    let lowAnalyser = null;
    let midAnalyser = null;
    let highAnalyser = null;
    let wafRaf = null;

    let waveformMode = localStorage.getItem('wfMode') || 'spectrum';
    let specHist = null;          // offscreen waterfall history, circular by column
    let specHistCtx = null;
    let specHead = 0;             // x of the oldest column == next write slot
    let specNorm = null;          // intensity byte per pixel; palette-independent
    let specCol = null;           // 1xth ImageData for the newest column
    let specCol32 = null;
    let specFreq = null;          // reused analyser frequency buffer
    let specB0 = null;            // precomputed mel -> bin tables (per row)
    let specB1 = null;
    let specFrac = null;
    let specRepaint = null;       // full-size scratch used only on palette swaps
    let specRepaint32 = null;
    let specLut = null;           // 256-entry packed RGBA lookup for the active palette
    let specLutName = null;
    let specFade = null;          // { canvas, start, shift } crossfade after a palette swap
    let fadeCanvas = null;
    let waveColors = null;        // current RGB stops used by waveform mode
    let waveMorph = null;         // { from, to, start } color ease for waveform mode

    const paletteRgbCache = {};

    function isLightTheme() {
      return document.documentElement.getAttribute('data-theme') === 'light';
    }

    /* Palettes are authored bright-on-dark; reverse them on the light paper
       background so quiet frequencies stay faint and loud ones stay visible. */
    function paletteKey(name) {
      return name + (isLightTheme() ? ':light' : ':dark');
    }

    /* Cached hex palettes as {r,g,b} stop arrays. */
    function paletteRgb(name) {
      const key = paletteKey(name);
      if (paletteRgbCache[key]) return paletteRgbCache[key];
      let colors = paletteMap[name] || paletteMap[paletteOrder[0]] || [];
      if (isLightTheme()) colors = colors.slice().reverse();
      const stops = colors.map(hexToRgb);
      paletteRgbCache[key] = stops;
      return stops;
    }

    function sampleStops(stops, t) {
      t = Math.max(0, Math.min(1, t));
      const n = stops.length - 1;
      if (n < 1) return stops[0] || { r: 0, g: 0, b: 0 };
      const i = Math.min(n - 1, Math.floor(t * n));
      const f = t * n - i;
      const a = stops[i];
      const b = stops[i + 1];
      return {
        r: Math.round(a.r + (b.r - a.r) * f),
        g: Math.round(a.g + (b.g - a.g) * f),
        b: Math.round(a.b + (b.b - a.b) * f)
      };
    }

    const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

    /* Pack an r/g/b color + alpha into the native Uint32 order for ImageData. */
    function packRgba(c, a) {
      if (LITTLE_ENDIAN) {
        return ((a << 24) | (c.b << 16) | (c.g << 8) | c.r) >>> 0;
      }
      return ((c.r << 24) | (c.g << 16) | (c.b << 8) | a) >>> 0;
    }

    /* Palette -> intensity LUT used for both new columns and full recolors. */
    const specLutCache = new Map();
    function buildSpecLut(name) {
      const key = paletteKey(name);
      let lut = specLutCache.get(key);
      if (!lut) {
        const stops = paletteRgb(name);
        lut = new Uint32Array(256);
        for (let v = 0; v < 256; v++) {
          const norm = Math.sqrt(v / 255);
          lut[v] = (norm < 0.08) ? 0 : packRgba(sampleStops(stops, norm), 255);
        }
        specLutCache.set(key, lut);
      }
      specLut = lut;
      specLutName = key;
    }

    function rgbCss(c) {
      return 'rgb(' + c.r + ',' + c.g + ',' + c.b + ')';
    }

    /* Create/resize the offscreen history canvas and its per-frame buffers. */
    function setupSpecSurface(tw, th) {
      if (!specHist) specHist = document.createElement('canvas');
      specHist.width = tw;
      specHist.height = th;
      specHistCtx = specHist.getContext('2d');
      specNorm = new Uint8Array(tw * th);
      specCol = specHistCtx.createImageData(1, th);
      specCol32 = new Uint32Array(specCol.data.buffer);
      specRepaint = null;
      specRepaint32 = null;
      specHead = 0;
      buildSpecBins(th);
      specFade = null; // a resized buffer invalidates the snapshot
    }

    /* Precompute the mel-scale row -> analyser bin mapping once per resize. */
    function buildSpecBins(th) {
      const rate = analyser.context.sampleRate || 44100;
      const binWidth = rate / analyser.fftSize;
      const minFreq = 20;
      const maxFreq = Math.min(20000, rate / 2);
      const melMin = 2595 * Math.log10(1 + minFreq / 700);
      const melMax = 2595 * Math.log10(1 + maxFreq / 700);
      const bins = analyser.frequencyBinCount;
      specB0 = new Uint16Array(th);
      specB1 = new Uint16Array(th);
      specFrac = new Float32Array(th);
      for (let row = 0; row < th; row++) {
        const tt = 1 - row / (th - 1 || 1);
        const mel = melMin + tt * (melMax - melMin);
        const freq = 700 * (Math.pow(10, mel / 2595) - 1);
        const binF = freq / binWidth;
        const b0 = Math.max(0, Math.min(bins - 1, Math.floor(binF)));
        specB0[row] = b0;
        specB1[row] = Math.min(bins - 1, b0 + 1);
        specFrac[row] = binF - b0;
      }
    }

    /* Repaint the whole history from stored intensities (palette swap only). */
    function repaintSpecHist() {
      if (!specHist || !specNorm || !specLut) return;
      const tw = specHist.width;
      const th = specHist.height;
      if (!specRepaint || specRepaint.width !== tw || specRepaint.height !== th) {
        specRepaint = specHistCtx.createImageData(tw, th);
        specRepaint32 = new Uint32Array(specRepaint.data.buffer);
      }
      const lut = specLut;
      const out = specRepaint32;
      const norm = specNorm;
      for (let i = 0; i < norm.length; i++) {
        out[i] = lut[norm[i]];
      }
      // Logical order goes straight in, so the ring restarts at column 0.
      specHistCtx.putImageData(specRepaint, 0, 0);
      specHead = 0;
    }

    /* Snapshot the visible frame so it can crossfade into the recolor. */
    function beginPaletteFade() {
      if (!specHist) return;
      const sw = canvas.width;
      const sh = canvas.height;
      if (sw <= 0 || sh <= 0) return;
      if (!fadeCanvas) fadeCanvas = document.createElement('canvas');
      if (fadeCanvas.width !== sw || fadeCanvas.height !== sh) {
        fadeCanvas.width = sw;
        fadeCanvas.height = sh;
      }
      const fctx = fadeCanvas.getContext('2d');
      fctx.imageSmoothingEnabled = false;
      fctx.setTransform(1, 0, 0, 1, 0, 0);
      fctx.clearRect(0, 0, sw, sh);
      fctx.drawImage(canvas, 0, 0, sw, sh, 0, 0, sw, sh);
      specFade = { canvas: fadeCanvas, start: performance.now(), shift: 0 };
    }

    function startWaveMorph(name) {
      const target = paletteRgb(name).map(c => ({ r: c.r, g: c.g, b: c.b }));
      if (!waveColors) {
        waveColors = target;
        waveMorph = null;
        return;
      }
      waveMorph = {
        from: waveColors.map(c => ({ r: c.r, g: c.g, b: c.b })),
        to: target,
        start: performance.now()
      };
    }

    function updateWaveMorph() {
      if (!waveMorph || !waveColors) return;
      const t = Math.min(1, (performance.now() - waveMorph.start) / SPEC_MORPH_MS);
      const e = 1 - Math.pow(1 - t, 3);
      for (let i = 0; i < waveColors.length; i++) {
        const a = waveMorph.from[i] || waveMorph.to[i] || waveColors[i];
        const b = waveMorph.to[i] || a;
        const c = waveColors[i] || (waveColors[i] = { r: 0, g: 0, b: 0 });
        c.r = Math.round(a.r + (b.r - a.r) * e);
        c.g = Math.round(a.g + (b.g - a.g) * e);
        c.b = Math.round(a.b + (b.b - a.b) * e);
      }
      if (t >= 1) waveMorph = null;
    }

    function getMaxDpr() {
      return (navigator.maxTouchPoints || 0) > 0 ? 1.5 : 2;
    }

    function sizeCanvas() {
      const dpr = Math.min(window.devicePixelRatio || 1, getMaxDpr());
      const w = canvas.clientWidth || window.innerWidth || 300;
      const h = canvas.clientHeight || window.innerHeight || 300;
      const tw = Math.max(1, Math.round(w * dpr));
      const th = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== tw || canvas.height !== th) {
        canvas.width = tw;
        canvas.height = th;
      }
      return { dpr, w, h, tw, th };
    }

    // Single owner of the animation loop. Manual redraws never schedule.
    function waveTick() {
      wafRaf = null;
      const playing = getPlaying();
      renderVisualizer(playing);
      if (analyser && waveformMode !== 'off' &&
          (playing || specFade || waveMorph)) {
        wafRaf = requestAnimationFrame(waveTick);
      }
    }

    function ensureLoop() {
      if (wafRaf || !analyser || waveformMode === 'off') return;
      if (getPlaying() || specFade || waveMorph) {
        wafRaf = requestAnimationFrame(waveTick);
      }
    }

    function stopLoop() {
      if (wafRaf) { cancelAnimationFrame(wafRaf); wafRaf = null; }
    }

    function clear() {
      const { tw, th } = sizeCanvas();
      visCtx.setTransform(1, 0, 0, 1, 0, 0);
      visCtx.clearRect(0, 0, tw, th);
      specFade = null;
      waveMorph = null;
    }

    function renderVisualizer(advance) {
      if (waveformMode === 'off') {
        stopLoop();
        const { tw, th } = sizeCanvas();
        visCtx.setTransform(1, 0, 0, 1, 0, 0);
        visCtx.clearRect(0, 0, tw, th);
        specFade = null;
        waveMorph = null;
        return;
      }
      if (!analyser) return;

      const { dpr, w, h, tw, th } = sizeCanvas();
      if (waveformMode === 'spectrum') {
        renderSpectrum(tw, th, advance);
      } else {
        renderWaveBands(dpr, w, h);
      }
    }

    function renderSpectrum(tw, th, advance) {
      if (tw <= 0 || th <= 0) return;

      const name = getPaletteName();
      if (specLutName !== paletteKey(name)) {
        buildSpecLut(name);
        // The palette may have changed while in waveform/off mode; recolor
        // the stored history so switching back doesn't show the old palette.
        if (specHist && specNorm && specHist.width === tw && specHist.height === th) {
          repaintSpecHist();
        }
      }

      if (!specHist || specHist.width !== tw || specHist.height !== th) {
        setupSpecSurface(tw, th);
      }

      if (advance) {
        if (!specFreq || specFreq.length !== analyser.frequencyBinCount) {
          specFreq = new Uint8Array(analyser.frequencyBinCount);
        }
        const data = specFreq;
        analyser.getByteFrequencyData(data);

        // One flat shift. Every row's last cell picks up the next row's first
        // value, but the new column below overwrites all of those cells.
        specNorm.copyWithin(0, 1);

        const col = specCol;
        const col32 = specCol32;
        const lut = specLut;
        const norm = specNorm;
        for (let row = 0; row < th; row++) {
          const b0 = specB0[row];
          const b1 = specB1[row];
          const f = specFrac[row];
          const val = data[b0] * (1 - f) + data[b1] * f;
          const vb = val < 0 ? 0 : (val > 255 ? 255 : Math.round(val));
          norm[row * tw + tw - 1] = vb;
          col32[row] = lut[vb];
        }

        // Circular history: overwrite the oldest column, then move the head.
        specHistCtx.putImageData(col, specHead, 0);
        specHead = (specHead + 1) % tw;
      }

      visCtx.setTransform(1, 0, 0, 1, 0, 0);
      visCtx.clearRect(0, 0, tw, th);
      composeSpectrum(tw, th);
      renderSpectrumFade(advance);
    }

    /* Draw the ring in logical order with at most two 1:1 blits. */
    function composeSpectrum(tw, th) {
      visCtx.imageSmoothingEnabled = false;
      const sx = specHead;
      if (sx === 0) {
        visCtx.drawImage(specHist, 0, 0);
        return;
      }
      const len = tw - sx;
      visCtx.drawImage(specHist, sx, 0, len, th, 0, 0, len, th);
      visCtx.drawImage(specHist, 0, 0, sx, th, len, 0, sx, th);
    }

    /* Palette crossfade. The snapshot has the same structure as the new frame,
       so an alpha blend is equivalent to interpolating palette stops. */
    function renderSpectrumFade(advance) {
      if (!specFade) return;
      if (advance) specFade.shift += 1;
      const t = Math.min(1, (performance.now() - specFade.start) / SPEC_MORPH_MS);
      if (t >= 1) {
        specFade = null;
        fadeCanvas = null;
        return;
      }
      const ease = 1 - Math.pow(1 - t, 3);
      visCtx.globalAlpha = 1 - ease;
      visCtx.drawImage(specFade.canvas, -specFade.shift, 0);
      visCtx.globalAlpha = 1;
    }

    function renderWaveBands(dpr, w, h) {
      visCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      visCtx.clearRect(0, 0, w, h);
      const name = getPaletteName();
      if (!waveColors) {
        waveColors = paletteRgb(name).map(c => ({ r: c.r, g: c.g, b: c.b }));
      }
      updateWaveMorph();
      const pick = function (i) {
        return waveColors[Math.min(i, waveColors.length - 1)] || waveColors[0];
      };
      const bufferLength = analyser.fftSize;
      const bands = [
        { analyser: lowAnalyser || analyser, color: rgbCss(pick(0)) },
        { analyser: midAnalyser || analyser, color: rgbCss(pick(2)) },
        { analyser: highAnalyser || analyser, color: rgbCss(pick(4)) }
      ];
      const amp = h * 0.45;
      const baseY = h / 2;
      bands.forEach((band) => {
        const data = new Uint8Array(bufferLength);
        if (band.analyser) band.analyser.getByteTimeDomainData(data);
        visCtx.lineWidth = 2;
        visCtx.strokeStyle = band.color;
        visCtx.beginPath();
        const sliceWidth = w / (bufferLength - 1);
        let x = 0;
        for (let i = 0; i < bufferLength; i++) {
          const v = data[i] / 128.0;
          const y = baseY + (v - 1) * amp;
          if (i === 0) visCtx.moveTo(x, y);
          else visCtx.lineTo(x, y);
          x += sliceWidth;
        }
        visCtx.stroke();
      });
    }

    function setMode(mode) {
      waveformMode = mode;
      try { localStorage.setItem('wfMode', mode); } catch (e) { /* ignore */ }
      specFade = null;
      waveMorph = null;
      if (mode === 'waveform') {
        waveColors = paletteRgb(getPaletteName()).map(c => ({ r: c.r, g: c.g, b: c.b }));
      }
      if (analyser) {
        renderVisualizer(false);
        ensureLoop();
      } else {
        clear();
      }
    }

    function nextMode() {
      const next = waveformMode === 'waveform'
        ? 'spectrum'
        : (waveformMode === 'spectrum' ? 'off' : 'waveform');
      setMode(next);
      return next;
    }

    function setPalette(name) {
      if (!analyser || waveformMode === 'off') return;
      if (waveformMode === 'spectrum') {
        // Snapshot the old look, then recolor the whole waterfall in one pass.
        if (specHist && specNorm) {
          beginPaletteFade();
          buildSpecLut(name);
          repaintSpecHist();
        }
      } else {
        // Waveform lines already redraw every frame; just ease their colors.
        startWaveMorph(name);
      }
      renderVisualizer(false);
      ensureLoop();
    }

    function resize() {
      if (!analyser || waveformMode === 'off') return;
      stopLoop();
      renderVisualizer(false);
      ensureLoop();
    }

    function setAnalysers(next) {
      analyser = next.analyser || null;
      lowAnalyser = next.low || null;
      midAnalyser = next.mid || null;
      highAnalyser = next.high || null;
    }

    return {
      setAnalysers,
      getMode: function () { return waveformMode; },
      hasAnalyser: function () { return !!analyser; },
      setMode,
      nextMode,
      setPalette,
      render: renderVisualizer,
      clear,
      resetTransition: function () { specFade = null; waveMorph = null; },
      ensureLoop,
      stopLoop,
      resize
    };
  }

  window.somespaceVisualizer = { create: createVisualizer };
})();
