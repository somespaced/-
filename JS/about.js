(function () {
  'use strict';

  var cycleBtn = document.getElementById('spaceCycleBtn');
  var palette = window.somespacePalette;
  if (!cycleBtn || !palette) return;

  function syncCycle() {
    var cycling = palette.mode() === 'cycle';
    cycleBtn.hidden = false;
    cycleBtn.setAttribute('aria-pressed', String(cycling));
    cycleBtn.title = cycling ? 'rainbow on' : 'rainbow off';
    cycleBtn.style.color = cycling ? palette.cycleColor() : '';
  }

  cycleBtn.addEventListener('click', function () {
    palette.toggleCycle();
  });
  palette.onChange(syncCycle);
  syncCycle();
})();
