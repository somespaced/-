(function () {
  'use strict';

  const GAIN_TARGET = 0.12; // target RMS (~-18 dBFS)
  const GAIN_CACHE_KEY = 'somespace_gain_cache';
  const FFT_SIZE = 2048;
  const SMOOTHING = 0.8;
  const RMS_CHUNK = 200000;

  const WORKER_SOURCE = [
    'self.onmessage = function (event) {',
    '  var msg = event.data;',
    '  var sum = 0, count = 0;',
    '  for (var c = 0; c < msg.channels.length; c++) {',
    '    var data = new Float32Array(msg.channels[c]);',
    '    for (var i = 0; i < data.length; i++) { var v = data[i]; sum += v * v; }',
    '    count += data.length;',
    '  }',
    '  self.postMessage({ id: msg.id, rms: count ? Math.sqrt(sum / count) : 0 });',
    '};'
  ].join('\n');

  function createAudioEngine(options) {
    const media = options.media;
    const onAnalysers = options.onAnalysers;
    let graph = null;
    let normalizeToken = 0;
    const gainCache = {};
    let cacheLoaded = false;

    let rmsWorker = null;
    let rmsWorkerUrl = null;
    let rmsSeq = 0;
    const rmsPending = new Map();

    function loadGainCache() {
      if (cacheLoaded) return;
      cacheLoaded = true;
      try {
        const raw = localStorage.getItem(GAIN_CACHE_KEY);
        const data = raw ? JSON.parse(raw) : null;
        if (!data || typeof data !== 'object') return;
        Object.keys(data).forEach(function (key) {
          const value = Number(data[key]);
          if (isFinite(value)) gainCache[key] = value;
        });
      } catch (e) { /* ignore */ }
    }

    function persistGainCache() {
      try {
        localStorage.setItem(GAIN_CACHE_KEY, JSON.stringify(gainCache));
      } catch (e) { /* ignore */ }
    }

    function getWorker() {
      if (rmsWorker) return rmsWorker;
      if (typeof Worker !== 'function' || typeof Blob !== 'function') return null;
      try {
        rmsWorkerUrl = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
        rmsWorker = new Worker(rmsWorkerUrl);
      } catch (e) {
        rmsWorker = null;
        return null;
      }
      rmsWorker.onmessage = function (event) {
        const pending = rmsPending.get(event.data.id);
        if (!pending) return;
        rmsPending.delete(event.data.id);
        pending.resolve(event.data.rms);
      };
      rmsWorker.onerror = function () {
        const pending = Array.from(rmsPending.values());
        rmsPending.clear();
        if (rmsWorker) rmsWorker.terminate();
        rmsWorker = null;
        if (rmsWorkerUrl) {
          URL.revokeObjectURL(rmsWorkerUrl);
          rmsWorkerUrl = null;
        }
        pending.forEach(function (item) { item.reject(new Error('rms worker failed')); });
      };
      return rmsWorker;
    }

    function computeRmsInWorker(buf) {
      return new Promise(function (resolve, reject) {
        const worker = getWorker();
        if (!worker) {
          reject(new Error('no worker'));
          return;
        }
        const channels = [];
        for (let c = 0; c < buf.numberOfChannels; c++) {
          channels.push(new Float32Array(buf.getChannelData(c)).buffer);
        }
        const id = ++rmsSeq;
        rmsPending.set(id, { resolve: resolve, reject: reject });
        try {
          worker.postMessage({ id: id, channels: channels }, channels);
        } catch (e) {
          rmsPending.delete(id);
          reject(e);
        }
      });
    }

    /* Cooperative fallback when workers are unavailable. */
    async function computeRmsAsync(buf, isStale) {
      let sum = 0;
      let count = 0;
      for (let c = 0; c < buf.numberOfChannels; c++) {
        const data = buf.getChannelData(c);
        for (let i = 0; i < data.length; i += RMS_CHUNK) {
          const end = Math.min(data.length, i + RMS_CHUNK);
          for (let j = i; j < end; j++) {
            const v = data[j];
            sum += v * v;
          }
          count += end - i;
          if (isStale()) return null;
          await new Promise(function (resolve) { setTimeout(resolve, 0); });
        }
      }
      return count ? Math.sqrt(sum / count) : 0;
    }

    function makeAnalyser(ctx) {
      const analyser = ctx.createAnalyser();
      analyser.fftSize = FFT_SIZE;
      analyser.smoothingTimeConstant = SMOOTHING;
      return analyser;
    }

    function makeBand(ctx, source, type, frequency, q) {
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      if (q != null) filter.Q.value = q;
      const analyser = makeAnalyser(ctx);
      const mute = ctx.createGain();
      mute.gain.value = 0;
      source.connect(filter);
      filter.connect(analyser);
      analyser.connect(mute);
      mute.connect(ctx.destination);
      return analyser;
    }

    function buildGraph() {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) throw new Error('No AudioContext');
      const ctx = new Ctor();
      try {
        const source = ctx.createMediaElementSource(media);
        const gain = ctx.createGain();
        gain.gain.value = 1;
        const analyser = makeAnalyser(ctx);
        source.connect(gain);
        gain.connect(analyser);
        analyser.connect(ctx.destination);

        const low = makeBand(ctx, gain, 'lowpass', 300, null);
        const mid = makeBand(ctx, gain, 'bandpass', 1000, 0.7);
        const high = makeBand(ctx, gain, 'highpass', 3000, null);

        return {
          ctx: ctx,
          source: source,
          gain: gain,
          analyser: analyser,
          low: low,
          mid: mid,
          high: high
        };
      } catch (e) {
        try { ctx.close(); } catch (ignore) {}
        throw e;
      }
    }

    function ensure() {
      if (graph) return true;
      let built;
      try {
        built = buildGraph();
      } catch (e) {
        return false;
      }
      graph = built;
      loadGainCache();
      if (onAnalysers) {
        try {
          onAnalysers({
            analyser: built.analyser,
            low: built.low,
            mid: built.mid,
            high: built.high
          });
        } catch (e) { /* ignore */ }
      }
      return true;
    }

    function resume() {
      if (!graph || graph.ctx.state !== 'suspended') return;
      const result = graph.ctx.resume();
      if (result && result.catch) result.catch(function () {});
    }

    function setGain(target, value) {
      if (graph !== target) return;
      target.gain.gain.setTargetAtTime(value, target.ctx.currentTime, 0.05);
    }

    async function normalize(src) {
      const target = graph;
      if (!target) return;
      const token = ++normalizeToken;
      const isStale = function () { return token !== normalizeToken || graph !== target; };

      if (gainCache[src] != null && isFinite(gainCache[src])) {
        setGain(target, gainCache[src]);
        return;
      }
      // skip heavy decode on touch devices
      if ((navigator.maxTouchPoints || 0) > 0) {
        setGain(target, 1);
        return;
      }

      try {
        const res = await fetch(src);
        if (!res.ok) throw new Error('fetch failed');
        const arr = await res.arrayBuffer();
        if (isStale()) return;
        const buf = await target.ctx.decodeAudioData(arr);
        if (isStale()) return;

        let rms;
        try {
          rms = await computeRmsInWorker(buf);
        } catch (e) {
          rms = await computeRmsAsync(buf, isStale);
        }
        if (isStale() || rms == null) return;

        const gain = Math.max(0.4, Math.min(2.5, rms > 0 ? GAIN_TARGET / rms : 1));
        gainCache[src] = gain;
        persistGainCache();
        setGain(target, gain);
      } catch (e) {
        if (!isStale()) setGain(target, 1);
      }
    }

    return {
      ensure: ensure,
      resume: resume,
      normalize: normalize
    };
  }

  window.somespaceAudioEngine = { create: createAudioEngine };
})();
