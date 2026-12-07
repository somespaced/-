(function () {
  var span = document.getElementById('span');
  if (span) span.appendChild(document.createTextNode(new Date().getFullYear()));

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
})();
