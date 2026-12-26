// Picks the note under the button. Nothing is stored or sent.
(function () {
  var agent = navigator.userAgent;
  // An iPad says it is a Mac; a Mac has no touch screen.
  var touchMac = /Macintosh/.test(agent) && navigator.maxTouchPoints > 1;
  var device = 'other';
  if (/iPhone|iPad|iPod|Android/.test(agent) || touchMac) device = 'phone';
  else if (/Windows/.test(agent)) device = 'windows';
  else if (/Macintosh/.test(agent)) device = 'mac';
  document.documentElement.dataset.device = device;
})();
