(function () {
  'use strict';

  const player = document.getElementById('audioPlayer');
  const playerBar = document.getElementById('playerBar');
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
  const volumeWrap = document.getElementById('volumeWrap');
  const volumePopup = document.querySelector('.volume-popup');
  const moreWrap = document.getElementById('moreWrap');
  const moreBtn = document.getElementById('moreBtn');
  const extraControls = document.getElementById('extraControls');
  const uiToggleBtn = document.getElementById('uiToggleBtn');
  const visualToggleBtn = document.getElementById('visualToggleBtn');
  const paletteBtn = document.getElementById('paletteBtn');
  const npTitle = document.getElementById('npTitle');
  const npMeta = document.getElementById('npMeta');
  const npLabel = document.getElementById('nowPlayingLabel');
  const searchInput = document.getElementById('searchInput');
  const sortDateBtn = document.getElementById('sortDate');
  const sortNameBtn = document.getElementById('sortName');
  const trackListEl = document.getElementById('trackList');

  const paletteApi = window.somespacePalette;
  const viz = window.somespaceVisualizer.create({
    canvas: document.getElementById('bgVisualizer'),
    getPlaying: function () { return !player.paused; },
    palette: paletteApi.resolve()
  });
  const audio = window.somespaceAudioEngine.create({
    media: player,
    onAnalysers: function (analysers) { viz.setAnalysers(analysers); }
  });

  let currentTrack = null;
  let playbackSpeed = 1;
  let controls = null;
  let trackList = null;

  const UI_MODES = ['full', 'label', 'blank'];

  function safePlay() {
    const result = player.play();
    if (result && result.catch) {
      result.catch(function () {
        if (controls) controls.updateUI();
      });
    }
  }

  function play() {
    if (!currentTrack) {
      const first = trackList ? trackList.order()[0] : null;
      if (first) playTrack(first);
      return;
    }
    if (player.paused) safePlay();
  }

  function pause() {
    if (!player.paused) player.pause();
  }

  function syncTrackButtons() {
    if (trackList) trackList.setPlaying(currentTrack, !player.paused);
  }

  function activateTrack(track) {
    if (track === currentTrack) {
      togglePlayback();
      return;
    }
    playTrack(track);
  }

  function togglePlayback() {
    if (!currentTrack) {
      const first = trackList ? trackList.order()[0] : null;
      if (first) playTrack(first);
      return;
    }
    if (player.paused) safePlay();
    else player.pause();
  }

  function selectTrack(track) {
    trackList.setActive(track);
    currentTrack = track;
    playerBar.classList.add('visible');
    syncVisualizerBounds();
    viz.resize();

    document.title = track.title + ' — somespace';
    viz.resetTransition();
    if (viz.getMode() !== 'spectrum') viz.clear();

    player.src = track.src;
    player.setAttribute('playsinline', '');
    player.setAttribute('webkit-playsinline', '');
    player.load();
    player.playbackRate = playbackSpeed;

    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: 'somespace',
        album: 'somespace',
        artwork: [{ src: 'Media/Images/Square44x44Logo.targetsize-32.webp', sizes: '32x32', type: 'image/webp' }]
      });
    }

    npTitle.textContent = track.title;
    npMeta.textContent = track.meta || '';
    syncTrackButtons();
  }

  function playTrack(track) {
    audio.ensure();
    audio.resume();
    selectTrack(track);
    audio.normalize(track.src);
    safePlay();
    viz.ensureLoop();
  }

  function playNext() {
    if (!trackList) return;
    const order = trackList.order();
    if (!order.length) return;
    const index = order.indexOf(currentTrack);
    const next = (index + 1) % order.length;
    playTrack(order[next]);
  }

  function playPrev() {
    if (!trackList) return;
    const order = trackList.order();
    if (!order.length) return;
    const index = order.indexOf(currentTrack);
    const prev = index < 0 ? 0 : (index - 1 + order.length) % order.length;
    playTrack(order[prev]);
  }

  function seekTo(seconds) {
    if (!isFinite(seconds) || !player.duration) return;
    player.currentTime = Math.max(0, Math.min(player.duration, seconds));
  }

  function seekBy(delta) {
    if (!player.duration) return;
    seekTo(player.currentTime + delta);
  }

  function seekRatio(percent) {
    if (!player.duration) return;
    seekTo((parseFloat(percent) / 100) * player.duration);
  }

  function setVolume(value) {
    const next = Math.max(0, Math.min(1, value));
    player.volume = next;
    player.muted = next === 0;
    if (controls) controls.updateUI();
  }

  function stepVolume(delta) {
    setVolume(player.volume + delta);
  }

  function toggleMute() {
    player.muted = !player.muted;
    if (controls) controls.updateUI();
  }

  function setPlaybackSpeed(speed) {
    playbackSpeed = speed;
    player.playbackRate = speed;
    const label = speed + '×';
    speedLabel.textContent = label;
    speedBtn.setAttribute('aria-label', 'Playback speed: ' + label);
    speedOptions.forEach(function (option) {
      option.setAttribute('aria-checked', String(parseFloat(option.dataset.speed) === speed));
    });
  }

  function toggleUI() {
    const current = document.body.getAttribute('data-ui') || 'full';
    const index = UI_MODES.indexOf(current);
    const next = index === -1 ? 'full' : UI_MODES[(index + 1) % UI_MODES.length];
    document.body.setAttribute('data-ui', next);
    syncUiToggle();
  }

  function syncUiToggle() {
    const mode = UI_MODES.indexOf(document.body.getAttribute('data-ui')) === -1
      ? 'full'
      : document.body.getAttribute('data-ui');
    if (!document.body.hasAttribute('data-ui')) document.body.setAttribute('data-ui', mode);
    if (!controls) return;
    const icon = mode === 'full' ? 'ti-eye' : (mode === 'label' ? 'ti-eye-off' : 'ti-off');
    controls.setIcon(uiToggleBtn, icon);
    uiToggleBtn.setAttribute('aria-pressed', String(mode !== 'full'));
  }

  function cycleVisualizer() {
    viz.nextMode();
    if (controls) controls.updateVisualToggle();
  }

  function updatePaletteButton() {
    const resolved = paletteApi.resolve();
    const swatch = resolved.swatch;
    paletteBtn.querySelectorAll('.palette-swatch span').forEach(function (bar, i) {
      bar.style.backgroundColor = swatch[i] || swatch[swatch.length - 1];
    });
    const label = 'Color palette: ' + resolved.name;
    paletteBtn.title = label;
    paletteBtn.setAttribute('aria-label', label);
  }

  function refreshAfterPaletteChange() {
    updatePaletteButton();
    viz.setPalette(paletteApi.resolve());
  }

  function cyclePalette() {
    paletteApi.next();
  }

  function positionPopup(popup, wrap) {
    const wrapRect = wrap.getBoundingClientRect();
    const barRect = playerBar.getBoundingClientRect();
    const offset = Math.max(6, Math.round(wrapRect.top - barRect.top + 6));
    popup.style.setProperty('--popup-offset', offset + 'px');
  }

  const popovers = window.somespacePopover.create();
  popovers.register({
    root: volumeWrap,
    trigger: muteBtn,
    position: function () { positionPopup(volumePopup, volumeWrap); }
  });
  popovers.register({
    root: moreWrap,
    trigger: moreBtn,
    position: function () { positionPopup(extraControls, moreWrap); }
  });
  const speedPopover = popovers.register({
    root: speedControl,
    trigger: speedBtn
  });

  trackList = window.somespaceTrackList.create({
    list: trackListEl,
    search: searchInput,
    sortDate: sortDateBtn,
    sortName: sortNameBtn,
    onPlay: function (track) { activateTrack(track); }
  });

  player.addEventListener('play', syncTrackButtons);
  player.addEventListener('pause', syncTrackButtons);
  player.addEventListener('ended', syncTrackButtons);
  syncTrackButtons();

  window.somespaceNowPlayingLabel.create({ label: npLabel });

  const actions = {
    play: play,
    pause: pause,
    togglePlayback: togglePlayback,
    playNext: playNext,
    playPrev: playPrev,
    seekTo: seekTo,
    seekBy: seekBy,
    seekRatio: seekRatio,
    setVolume: setVolume,
    stepVolume: stepVolume,
    toggleMute: toggleMute,
    setPlaybackSpeed: setPlaybackSpeed,
    toggleUI: toggleUI,
    cycleVisualizer: cycleVisualizer,
    cyclePalette: cyclePalette
  };

  controls = window.somespacePlayerControls.create({
    player: player,
    viz: viz,
    actions: actions,
    elements: {
      playPause: playPause,
      prevBtn: prevBtn,
      nextBtn: nextBtn,
      seekBar: seekBar,
      volumeBar: volumeBar,
      muteBtn: muteBtn,
      timeCurrent: timeCurrent,
      timeTotal: timeTotal,
      speedBtn: speedBtn,
      speedOptions: speedOptions,
      uiToggleBtn: uiToggleBtn,
      visualToggleBtn: visualToggleBtn,
      paletteBtn: paletteBtn
    },
    speedPopover: speedPopover
  });

  paletteApi.onChange(function () {
    refreshAfterPaletteChange();
  });

  setPlaybackSpeed(1);
  updatePaletteButton();
  controls.updateVisualToggle();
  controls.updateUI();
  syncUiToggle();

  function syncVisualizerBounds() {
    const open = playerBar.classList.contains('visible');
    document.body.classList.toggle('player-bar-open', open);
    if (open) {
      const height = Math.round(playerBar.getBoundingClientRect().height);
      document.body.style.setProperty('--player-bar-height', height + 'px');
    } else {
      document.body.style.removeProperty('--player-bar-height');
    }
  }

  // resize / orientation: rebuild the visualizer once the drag settles
  let visualizerResizeTimer = 0;
  window.addEventListener('resize', function () {
    if (visualizerResizeTimer) clearTimeout(visualizerResizeTimer);
    visualizerResizeTimer = setTimeout(function () {
      syncVisualizerBounds();
      viz.resize();
    }, 120);
  });
  window.addEventListener('orientationchange', function () {
    setTimeout(function () {
      syncVisualizerBounds();
      viz.resize();
    }, 250);
  });
})();
