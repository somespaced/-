(function () {
  'use strict';

  const INTERACTIVE = 'input, textarea, select, button, a, [role="button"], [contenteditable]';

  function create(config) {
    const player = config.player;
    const viz = config.viz;
    const actions = config.actions;
    const el = config.elements;
    const speedPopover = config.speedPopover;

    function setIcon(target, iconId) {
      const use = target.querySelector('use');
      if (use) use.setAttribute('href', '#' + iconId);
    }

    function formatTime(seconds) {
      if (!isFinite(seconds)) return '0:00';
      const minutes = Math.floor(seconds / 60);
      const secs = Math.floor(seconds % 60);
      return minutes + ':' + (secs < 10 ? '0' : '') + secs;
    }

    function updateUI() {
      const current = player.currentTime;
      const duration = player.duration;
      el.timeCurrent.textContent = formatTime(current);
      el.timeTotal.textContent = formatTime(duration);
      if (duration > 0) el.seekBar.value = (current / duration) * 100;
      setIcon(el.playPause, player.paused ? 'ti-play' : 'ti-pause');
      setIcon(el.muteBtn, player.muted || player.volume === 0 ? 'ti-mute' : 'ti-volume');
      el.volumeBar.value = player.muted ? 0 : player.volume;
    }

    function updateVisualToggle() {
      const mode = viz.getMode();
      const icon = mode === 'waveform' ? 'ti-wave' : (mode === 'spectrum' ? 'ti-spectrum' : 'ti-off');
      setIcon(el.visualToggleBtn, icon);
    }

    el.playPause.addEventListener('click', actions.togglePlayback);
    el.prevBtn.addEventListener('click', actions.playPrev);
    el.nextBtn.addEventListener('click', actions.playNext);
    el.seekBar.addEventListener('input', function () {
      actions.seekRatio(el.seekBar.value);
    });
    el.volumeBar.addEventListener('input', function () {
      actions.setVolume(parseFloat(el.volumeBar.value));
    });

    el.speedOptions.forEach(function (option) {
      option.addEventListener('click', function () {
        actions.setPlaybackSpeed(parseFloat(option.dataset.speed));
        if (speedPopover) speedPopover.close();
      });
    });

    el.uiToggleBtn.addEventListener('click', actions.toggleUI);
    el.visualToggleBtn.addEventListener('click', actions.cycleVisualizer);
    el.paletteBtn.addEventListener('click', actions.cyclePalette);

    player.addEventListener('timeupdate', updateUI);
    player.addEventListener('loadedmetadata', updateUI);
    player.addEventListener('play', function () {
      setIcon(el.playPause, 'ti-pause');
      updateUI();
      viz.ensureLoop();
    });
    player.addEventListener('pause', function () {
      setIcon(el.playPause, 'ti-play');
      updateUI();
      viz.stopLoop();
      // Freeze the last frame, then let any in-flight palette transition finish.
      viz.render(false);
      viz.ensureLoop();
    });
    player.addEventListener('ended', function () {
      viz.stopLoop();
      viz.clear();
      actions.playNext();
    });

    // Pause the visualizer when the tab is hidden (battery/CPU savings).
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) viz.stopLoop();
      else viz.ensureLoop();
    });

    if ('mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', actions.play);
      navigator.mediaSession.setActionHandler('pause', actions.pause);
      navigator.mediaSession.setActionHandler('nexttrack', actions.playNext);
      navigator.mediaSession.setActionHandler('previoustrack', actions.playPrev);
      navigator.mediaSession.setActionHandler('seekto', function (details) {
        actions.seekTo(details.seekTime);
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      if (target && target.closest && target.closest(INTERACTIVE)) return;

      if (e.key === ' ') {
        e.preventDefault();
        actions.togglePlayback();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        actions.seekBy(5);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        actions.seekBy(-5);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        actions.stepVolume(0.1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        actions.stepVolume(-0.1);
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        actions.toggleMute();
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        actions.playNext();
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        actions.playPrev();
      } else if (e.key === 'v' || e.key === 'V') {
        e.preventDefault();
        actions.cycleVisualizer();
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        actions.toggleUI();
      }
    });

    return {
      setIcon: setIcon,
      updateUI: updateUI,
      updateVisualToggle: updateVisualToggle
    };
  }

  window.somespacePlayerControls = { create: create };
})();
