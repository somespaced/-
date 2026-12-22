(function () {
  'use strict';

  const tracks = Array.from(document.querySelectorAll('.track'));
  let playbackOrder = tracks.slice();
  const player = document.getElementById('audioPlayer');
  const visualizer = document.getElementById('bgVisualizer');
  const seekBar = document.getElementById('seekBar');
  const volumeBar = document.getElementById('volumeBar');
  const muteBtn = document.getElementById('muteBtn');
  const playPause = document.getElementById('playPause');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');
  const timeCurrent = document.getElementById('timeCurrent');
  const timeTotal = document.getElementById('timeTotal');
  const speedControl = document.getElementById('speedControl');
  const speedBtn = document.getElementById('speedBtn');
  const speedLabel = document.getElementById('speedLabel');
  const speedOptions = Array.from(document.querySelectorAll('.speed-option'));
  const playerBar = document.getElementById('playerBar');
  const volumeWrap = document.getElementById('volumeWrap');
  const volumePopup = document.querySelector('.volume-popup');
  const moreWrap = document.getElementById('moreWrap');
  const moreBtn = document.getElementById('moreBtn');
  const extraControls = document.getElementById('extraControls');
  const uiToggleBtn = document.getElementById('uiToggleBtn');
  const visualToggleBtn = document.getElementById('visualToggleBtn');
  const paletteBtn = document.getElementById('paletteBtn');
  const npLabel = document.getElementById('nowPlayingLabel');
  const searchInput = document.getElementById('searchInput');
  const sortDateBtn = document.getElementById('sortDate');
  const sortNameBtn = document.getElementById('sortName');

  let audioCtx = null;
  let analyser = null;
  let gainNode = null;
  let sourceNode = null;
  let lowAnalyser = null;
  let midAnalyser = null;
  let highAnalyser = null;
  const GAIN_TARGET = 0.12; // target RMS (~-18 dBFS)
  const gainCache = {};
  let currentTrack = null;
  let currentTrackIndex = -1;
  let playbackSpeed = 1;

  // Palette registry lives in JS/palette.js so the header word, this page,
  // and any secret controls all share one list. Add palettes there.
  const paletteApi = window.somespacePalette;
  const palettes = paletteApi.palettes;
  const paletteOrder = paletteApi.order;
  let paletteIndex = typeof paletteApi.index === 'function' ? paletteApi.index() : 0;

  function currentPaletteName() {
    return paletteOrder[paletteIndex] || paletteOrder[0];
  }

  const viz = window.somespaceVisualizer.create({
    canvas: visualizer,
    palette: paletteApi,
    getPlaying: function () { return !player.paused; },
    getPaletteName: currentPaletteName
  });

  function fmtTime(s) {
    if (!isFinite(s)) return '0:00';
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return m + ':' + (sec < 10 ? '0' : '') + sec;
  }

  function setIcon(el, iconId) {
    if (!el) return;
    const use = el.querySelector('use');
    if (use) use.setAttribute('href', '#' + iconId);
  }

  function updateUI() {
    const cur = player.currentTime;
    const dur = player.duration;
    timeCurrent.textContent = fmtTime(cur);
    timeTotal.textContent = fmtTime(dur);
    if (dur > 0) seekBar.value = (cur / dur) * 100;
    setIcon(playPause, player.paused ? 'ti-play' : 'ti-pause');
    setIcon(muteBtn, player.muted || player.volume === 0 ? 'ti-mute' : 'ti-volume');
    volumeBar.value = player.muted ? 0 : player.volume;
  }

  function visualizerIcon() {
    const mode = viz.getMode();
    if (mode === 'waveform') return 'ti-wave';
    if (mode === 'spectrum') return 'ti-spectrum';
    return 'ti-off';
  }

  function updateVisualToggle() {
    setIcon(visualToggleBtn, visualizerIcon());
  }

  function setupAudio() {
    if (audioCtx) return;
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    sourceNode = audioCtx.createMediaElementSource(player);
    gainNode = audioCtx.createGain();
    gainNode.gain.value = 1;
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.8;
    sourceNode.connect(gainNode);
    gainNode.connect(analyser);
    analyser.connect(audioCtx.destination);

    // 3 Mel-scale bands
    const lowFilter = audioCtx.createBiquadFilter();
    lowFilter.type = 'lowpass';
    lowFilter.frequency.value = 300;
    const midFilter = audioCtx.createBiquadFilter();
    midFilter.type = 'bandpass';
    midFilter.frequency.value = 1000;
    midFilter.Q.value = 0.7;
    const highFilter = audioCtx.createBiquadFilter();
    highFilter.type = 'highpass';
    highFilter.frequency.value = 3000;

    lowAnalyser = audioCtx.createAnalyser();
    lowAnalyser.fftSize = 2048;
    lowAnalyser.smoothingTimeConstant = 0.8;
    midAnalyser = audioCtx.createAnalyser();
    midAnalyser.fftSize = 2048;
    midAnalyser.smoothingTimeConstant = 0.8;
    highAnalyser = audioCtx.createAnalyser();
    highAnalyser.fftSize = 2048;
    highAnalyser.smoothingTimeConstant = 0.8;

    gainNode.connect(lowFilter);
    lowFilter.connect(lowAnalyser);
    const lowMute = audioCtx.createGain();
    lowMute.gain.value = 0;
    lowAnalyser.connect(lowMute);
    lowMute.connect(audioCtx.destination);

    gainNode.connect(midFilter);
    midFilter.connect(midAnalyser);
    const midMute = audioCtx.createGain();
    midMute.gain.value = 0;
    midAnalyser.connect(midMute);
    midMute.connect(audioCtx.destination);

    gainNode.connect(highFilter);
    highFilter.connect(highAnalyser);
    const highMute = audioCtx.createGain();
    highMute.gain.value = 0;
    highAnalyser.connect(highMute);
    highMute.connect(audioCtx.destination);

    // load cached gains
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('somespace_gain_')) {
          gainCache[k.slice('somespace_gain_'.length)] = parseFloat(localStorage.getItem(k));
        }
      }
    } catch (e) { /* ignore */ }

    viz.setAnalysers({
      analyser: analyser,
      low: lowAnalyser,
      mid: midAnalyser,
      high: highAnalyser
    });
  }

  async function normalizeTrack(src) {
    if (!audioCtx) return;
    const stillCurrent = function () {
      return currentTrack && currentTrack.dataset.src === src;
    };
    // cached?
    if (gainCache[src] != null && isFinite(gainCache[src])) {
      gainNode.gain.setTargetAtTime(gainCache[src], audioCtx.currentTime, 0.05);
      return;
    }
    // skip heavy decode on touch devices
    if ((navigator.maxTouchPoints || 0) > 0) {
      gainNode.gain.setTargetAtTime(1, audioCtx.currentTime, 0.05);
      return;
    }
    try {
      const res = await fetch(src);
      const arr = await res.arrayBuffer();
      const buf = await audioCtx.decodeAudioData(arr);
      if (!stillCurrent()) return;
      // compute RMS over all channels
      let sum = 0, cnt = 0;
      for (let c = 0; c < buf.numberOfChannels; c++) {
        const data = buf.getChannelData(c);
        for (let i = 0; i < data.length; i++) {
          const v = data[i];
          sum += v * v;
          cnt++;
        }
      }
      const rms = cnt ? Math.sqrt(sum / cnt) : 0;
      let gain = rms > 0 ? (GAIN_TARGET / rms) : 1;
      // clamp
      gain = Math.max(0.4, Math.min(2.5, gain));
      gainCache[src] = gain;
      try { localStorage.setItem('somespace_gain_' + src, String(gain)); } catch (e) {}
      gainNode.gain.setTargetAtTime(gain, audioCtx.currentTime, 0.05);
    } catch (e) {
      // fallback: no normalization
      if (stillCurrent()) gainNode.gain.setTargetAtTime(1, audioCtx.currentTime, 0.05);
    }
  }

  function selectTrack(track) {
    tracks.forEach(t => t.classList.remove('active'));
    track.classList.add('active');
    currentTrack = track;
    currentTrackIndex = playbackOrder.indexOf(track);
    if (currentTrackIndex < 0) currentTrackIndex = 0;
    playerBar.classList.add('visible');

    const title = track.dataset.title;
    const src = track.dataset.src;
    document.title = title + ' — somespace';

    // Keep the spectrum history across tracks; clear the line/off modes.
    viz.resetTransition();
    if (viz.getMode() !== 'spectrum') viz.clear();

    player.src = src;
    player.setAttribute('playsinline', '');
    player.setAttribute('webkit-playsinline', '');
    try { player.load(); } catch (e) {}
    player.playbackRate = playbackSpeed;

    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: title,
        artist: 'somespace',
        album: 'somespace',
        artwork: [{ src: 'Media/Images/Square44x44Logo.targetsize-32.webp', sizes: '32x32', type: 'image/webp' }]
      });
    }

    const npTitle = document.getElementById('npTitle');
    const npMeta = document.getElementById('npMeta');
    if (npTitle) npTitle.textContent = title;
    if (npMeta) npMeta.textContent = track.dataset.meta || '';
  }

  function playTrack(track) {
    try { setupAudio(); } catch (e) { /* ignore */ }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    selectTrack(track);
    normalizeTrack(track.dataset.src);
    player.play();
    viz.ensureLoop();
  }

  function playNext() {
    if (playbackOrder.length === 0) return;
    const base = currentTrackIndex < 0 ? -1 : currentTrackIndex;
    const next = (base + 1) % playbackOrder.length;
    playTrack(playbackOrder[next]);
  }

  function playPrev() {
    if (playbackOrder.length === 0) return;
    if (currentTrackIndex < 0) { playTrack(playbackOrder[0]); return; }
    const prev = (currentTrackIndex - 1 + playbackOrder.length) % playbackOrder.length;
    playTrack(playbackOrder[prev]);
  }

  // track click -> select (and play)
  tracks.forEach(track => {
    const playTrigger = track.querySelector('.play-trigger');
    if (playTrigger) {
      playTrigger.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        playTrack(track);
      });
    }
    track.addEventListener('click', (e) => {
      if (e.target.closest('.track-actions')) return;
      playTrack(track);
    });
    track.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        playTrack(track);
      }
    });
    const dl = track.querySelector('.track-actions a');
    if (dl) {
      dl.addEventListener('click', (e) => e.stopPropagation());
    }
  });

  // search + sort (cycling buttons)
  const sortDirs = { date: 'desc', name: 'asc' };
  let sortKey = 'date';

  function rebuildPlaybackOrder() {
    const list = document.getElementById('trackList');
    playbackOrder = Array.from(list.querySelectorAll('.track')).filter(t => t.style.display !== 'none');
    if (currentTrack && playbackOrder.indexOf(currentTrack) < 0) {
      currentTrackIndex = -1;
    } else if (currentTrack) {
      currentTrackIndex = playbackOrder.indexOf(currentTrack);
    }
  }

  function applyFilter() {
    const q = (searchInput.value || '').toLowerCase().trim();
    tracks.forEach(t => {
      const title = (t.dataset.title || '').toLowerCase();
      const date = (t.dataset.meta || '').toLowerCase();
      t.style.display = (!q || title.includes(q) || date.includes(q)) ? '' : 'none';
    });
    rebuildPlaybackOrder();
  }

  function sortTracks() {
    const list = document.getElementById('trackList');
    const items = Array.from(list.querySelectorAll('.track'));
    items.sort((a, b) => {
      if (sortKey === 'name') {
        const cmp = (a.dataset.title || '').localeCompare(b.dataset.title || '');
        return sortDirs.name === 'asc' ? cmp : -cmp;
      }
      const da = a.dataset.meta || '';
      const db = b.dataset.meta || '';
      const cmp = da.localeCompare(db);
      return sortDirs.date === 'asc' ? cmp : -cmp;
    });
    items.forEach(el => list.appendChild(el));
    // update labels
    sortDateBtn.textContent = 'date ' + (sortKey === 'date' ? (sortDirs.date === 'desc' ? '\u2193' : '\u2191') : '');
    sortNameBtn.textContent = 'name ' + (sortKey === 'name' ? (sortDirs.name === 'desc' ? '\u2193' : '\u2191') : '');
    sortDateBtn.classList.toggle('active', sortKey === 'date');
    sortNameBtn.classList.toggle('active', sortKey === 'name');
    rebuildPlaybackOrder();
  }

  searchInput.addEventListener('input', applyFilter);
  sortDateBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (sortKey === 'date') sortDirs.date = sortDirs.date === 'desc' ? 'asc' : 'desc';
    else sortKey = 'date';
    sortTracks();
  });
  sortNameBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (sortKey === 'name') sortDirs.name = sortDirs.name === 'asc' ? 'desc' : 'asc';
    else sortKey = 'name';
    sortTracks();
  });
  // default sort: date desc
  sortTracks();

  // restore saved label position
  try {
    const pos = JSON.parse(localStorage.getItem('somespace_np_pos') || 'null');
    if (pos && npLabel) {
      npLabel.style.left = pos.left;
      npLabel.style.top = pos.top;
      npLabel.style.right = 'auto';
      npLabel.style.bottom = 'auto';
      npLabel.style.transform = 'none';
    }
  } catch (e) {}
  function showLabel() { document.body.classList.add('show-np'); }
  function hideLabel() { document.body.classList.remove('show-np'); }

  function updatePaletteButton() {
    if (!paletteBtn) return;
    const name = paletteOrder[paletteIndex];
    let colors = palettes[name];
    if (document.documentElement.getAttribute('data-theme') === 'light') {
      colors = colors.slice().reverse();
    }
    paletteBtn.querySelectorAll('.palette-swatch span').forEach((bar, i) => {
      bar.style.backgroundColor = colors[i] || colors[colors.length - 1];
    });
    paletteBtn.title = 'Color palette: ' + name;
    paletteBtn.setAttribute('aria-label', 'Color palette: ' + name);
  }

  function refreshAfterPaletteChange() {
    if (typeof paletteApi.index === 'function') paletteIndex = paletteApi.index();
    updatePaletteButton();
    if (viz.hasAnalyser() && viz.getMode() !== 'off') {
      viz.setPalette(currentPaletteName());
    }
  }

  function cyclePalette() {
    if (typeof paletteApi.next === 'function') {
      paletteApi.next(); // page-local; onChange below refreshes the UI
    } else {
      paletteIndex = (paletteIndex + 1) % paletteOrder.length;
      refreshAfterPaletteChange();
    }
  }

  // Refresh this page after its own palette button changes the selection.
  if (typeof paletteApi.onChange === 'function') {
    paletteApi.onChange(function (state) {
      if (state.mode !== 'fixed') return; // leave the visualizer alone while cycling
      refreshAfterPaletteChange();
    });
  }

  // Recolor the visualizer and swatch when the site switches dark/light.
  document.addEventListener('somespacethemachange', function () {
    refreshAfterPaletteChange();
  });

  let uiMode = 0; // 0 = full ui, 1 = song label only, 2 = blank
  function toggleUI() {
    uiMode = (uiMode + 1) % 3;
    const full = uiMode === 0;
    const labelOnly = uiMode === 1;
    const header = document.querySelector('header');
    const mw = document.querySelector('.music-wrapper');
    const h3 = document.querySelector('h3');
    // The site header stays visible in every mode, like the player bar.
    if (header) header.style.display = '';
    if (mw) mw.style.display = full ? '' : 'none';
    if (h3) h3.style.display = full ? '' : 'none';
    if (playerBar) playerBar.style.display = ''; // bottom controls always visible
    document.body.classList.toggle('ui-hidden', !full);
    if (labelOnly) showLabel();
    else hideLabel();
    if (uiToggleBtn) {
      setIcon(uiToggleBtn, full ? 'ti-eye' : (labelOnly ? 'ti-eye-off' : 'ti-off'));
      uiToggleBtn.setAttribute('aria-pressed', String(!full));
    }
  }

  function positionPopup(popup, wrap) {
    if (!popup || !wrap) return;
    const wrapRect = wrap.getBoundingClientRect();
    const barRect = playerBar.getBoundingClientRect();
    const offset = Math.max(6, Math.round(wrapRect.top - barRect.top + 6));
    popup.style.setProperty('--popup-offset', offset + 'px');
  }

  function positionMorePopup() {
    positionPopup(extraControls, moreWrap);
  }

  function positionVolumePopup() {
    positionPopup(volumePopup, volumeWrap);
  }

  if (moreBtn) {
    moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const open = !moreWrap.classList.contains('open');
      if (open) positionMorePopup();
      moreWrap.classList.toggle('open', open);
      moreBtn.setAttribute('aria-expanded', String(open));
      if (open) volumeWrap.classList.remove('open');
      else closeSpeedPopup();
    });
  }

  window.addEventListener('resize', () => {
    if (moreWrap.classList.contains('open')) positionMorePopup();
    if (volumeWrap.classList.contains('open')) positionVolumePopup();
  });

  if (uiToggleBtn) {
    uiToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      toggleUI();
      closeSpeedPopup();
    });
  }

  if (visualToggleBtn) {
    visualToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      cycleVisualizer();
      closeSpeedPopup();
    });
  }

  if (paletteBtn) {
    paletteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      cyclePalette();
      closeSpeedPopup();
    });
  }

  function cycleVisualizer() {
    viz.nextMode();
    updateVisualToggle();
  }

  updatePaletteButton();
  updateVisualToggle();

  // draggable now-playing label
  if (npLabel) {
    let dragging = false;
    let offsetX = 0;
    let offsetY = 0;
    npLabel.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.np-close')) return;
      dragging = true;
      const rect = npLabel.getBoundingClientRect();
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
      npLabel.setPointerCapture(e.pointerId);
      npLabel.style.cursor = 'grabbing';
    });
    npLabel.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const nx = e.clientX - offsetX;
      const ny = e.clientY - offsetY;
      const maxX = Math.max(0, window.innerWidth - npLabel.offsetWidth);
      const maxY = Math.max(0, window.innerHeight - npLabel.offsetHeight);
      const cx = Math.max(0, Math.min(maxX, nx));
      const cy = Math.max(0, Math.min(maxY, ny));
      npLabel.style.left = cx + 'px';
      npLabel.style.top = cy + 'px';
      npLabel.style.right = 'auto';
      npLabel.style.bottom = 'auto';
      npLabel.style.transform = 'none';
    });
    npLabel.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      npLabel.style.cursor = 'grab';
      try {
        localStorage.setItem('somespace_np_pos', JSON.stringify({ left: npLabel.style.left, top: npLabel.style.top }));
      } catch (err) {}
    });
  }

  // click on empty (non-interactive) areas toggles the visualizer
  document.addEventListener('click', (e) => {
    if (e.target.closest('button, a, input, select, .track, .player-bar-inner, .more-wrap, .now-playing-label')) return;
    // close extra popup when clicking outside
    if (moreWrap) moreWrap.classList.remove('open');
    if (moreBtn) moreBtn.setAttribute('aria-expanded', 'false');
    cycleVisualizer();
  });

  // keep canvas click working too
  visualizer.addEventListener('click', (e) => {
    e.stopPropagation();
    cycleVisualizer();
  });

  // close popup when clicking outside volume/more
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.volume-wrap')) {
      document.querySelectorAll('.volume-wrap.open').forEach(w => w.classList.remove('open'));
    }
    if (!e.target.closest('.more-wrap')) {
      if (moreWrap) moreWrap.classList.remove('open');
      if (moreBtn) moreBtn.setAttribute('aria-expanded', 'false');
    }
    if (!e.target.closest('.speed-control')) closeSpeedPopup();
  });

  // resize / orientation: rebuild the visualizer once the drag settles
  let visualizerResizeTimer = 0;
  window.addEventListener('resize', () => {
    if (visualizerResizeTimer) clearTimeout(visualizerResizeTimer);
    visualizerResizeTimer = setTimeout(() => viz.resize(), 120);
  });
  window.addEventListener('orientationchange', () => {
    setTimeout(() => viz.resize(), 250);
  });

  // controls
  playPause.addEventListener('click', () => {
    if (!currentTrack && tracks.length) { playTrack(tracks[0]); return; }
    if (player.paused) player.play();
    else player.pause();
  });

  prevBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    playPrev();
  });

  nextBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    playNext();
  });

  seekBar.addEventListener('input', () => {
    if (player.duration > 0) {
      player.currentTime = (parseFloat(seekBar.value) / 100) * player.duration;
    }
  });

  volumeBar.addEventListener('input', () => {
    player.volume = parseFloat(volumeBar.value);
    player.muted = (player.volume === 0);
    updateUI();
  });

  muteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = !volumeWrap.classList.contains('open');
    if (open) positionVolumePopup();
    volumeWrap.classList.toggle('open', open);
    if (open) {
      moreWrap.classList.remove('open');
      moreBtn.setAttribute('aria-expanded', 'false');
      closeSpeedPopup();
    }
  });

  function formatSpeed(speed) {
    return speed + '×';
  }

  function closeSpeedPopup() {
    if (!speedControl) return;
    speedControl.classList.remove('open');
    if (speedBtn) speedBtn.setAttribute('aria-expanded', 'false');
  }

  function setPlaybackSpeed(speed) {
    playbackSpeed = speed;
    player.playbackRate = speed;
    if (speedLabel) speedLabel.textContent = formatSpeed(speed);
    if (speedBtn) speedBtn.setAttribute('aria-label', 'Playback speed: ' + formatSpeed(speed));
    speedOptions.forEach((opt) => {
      opt.setAttribute('aria-checked', String(parseFloat(opt.dataset.speed) === speed));
    });
  }

  if (speedBtn) {
    speedBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const open = !speedControl.classList.contains('open');
      speedControl.classList.toggle('open', open);
      speedBtn.setAttribute('aria-expanded', String(open));
    });
  }

  speedOptions.forEach((opt) => {
    opt.addEventListener('click', (e) => {
      e.stopPropagation();
      setPlaybackSpeed(parseFloat(opt.dataset.speed));
      closeSpeedPopup();
    });
  });

  setPlaybackSpeed(1);

  // media session
  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('play', () => player.play());
    navigator.mediaSession.setActionHandler('pause', () => player.pause());
    navigator.mediaSession.setActionHandler('nexttrack', () => playNext());
    navigator.mediaSession.setActionHandler('previoustrack', () => playPrev());
    navigator.mediaSession.setActionHandler('seekto', (e) => {
      if (e.seekTime != null && player.duration) player.currentTime = e.seekTime;
    });
  }

  // player events
  player.addEventListener('timeupdate', () => updateUI());
  player.addEventListener('loadedmetadata', () => updateUI());
  player.addEventListener('play', () => {
    setIcon(playPause, 'ti-pause');
    updateUI();
    viz.ensureLoop();
  });
  player.addEventListener('pause', () => {
    setIcon(playPause, 'ti-play');
    updateUI();
    viz.stopLoop();
    // Freeze the last frame, then let any in-flight palette transition finish.
    viz.render(false);
    viz.ensureLoop();
  });
  player.addEventListener('ended', () => {
    viz.stopLoop();
    viz.clear();
    playNext();
  });

  // pause visualizer when tab is hidden (battery/CPU savings)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) viz.stopLoop();
    else viz.ensureLoop();
  });

  // keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === ' ') {
      e.preventDefault();
      if (!currentTrack && tracks.length) { playTrack(tracks[0]); return; }
      if (player.paused) player.play();
      else player.pause();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (player.duration) player.currentTime = Math.min(player.duration, player.currentTime + 5);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (player.duration) player.currentTime = Math.max(0, player.currentTime - 5);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      player.volume = Math.min(1, player.volume + 0.1);
      player.muted = (player.volume === 0);
      updateUI();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      player.volume = Math.max(0, player.volume - 0.1);
      player.muted = (player.volume === 0);
      updateUI();
    } else if (e.key === 'm' || e.key === 'M') {
      e.preventDefault();
      player.muted = !player.muted;
      updateUI();
    } else if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      playNext();
    } else if (e.key === 'p' || e.key === 'P') {
      e.preventDefault();
      playPrev();
    } else if (e.key === 'v' || e.key === 'V') {
      e.preventDefault();
      cycleVisualizer();
    } else if (e.key === 'h' || e.key === 'H') {
      e.preventDefault();
      toggleUI();
    }
  });
})();
