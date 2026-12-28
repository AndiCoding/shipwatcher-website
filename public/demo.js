// The run list in the hero plays once when it comes into view, 8 seconds, then stands still.
// Without this script the finished list shows.
(function () {
  var demo = document.querySelector('.demo');
  if (!demo) return;
  var again = demo.querySelector('.again');
  var icon = demo.querySelector('.icon');
  var END = 8;
  var ICON_GREEN = 6.8;
  var PLAN = [[0, 3.2, 132], [1.6, 6.6, 0], [0, 5, 41]]; // start, finish, seconds already run
  var now = END; // seconds into the demo
  var since = 0; // clock reading at which `now` was 0
  var timer = 0;

  function draw() {
    PLAN.forEach(function (row, i) {
      var from = row[0], to = row[1], ran = row[2];
      var li = demo.querySelector('[data-row="' + i + '"]');
      var state = now < from ? 'queued' : now < to ? 'run' : 'ok';
      if (li.dataset.s !== state) li.dataset.s = state;
      var sec = Math.floor(ran + now - from);
      li.querySelector('.age').textContent = state === 'queued' ? 'queued' : state === 'ok' ? '1 min'
        : Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
    });
    var state = now < ICON_GREEN ? 'run' : 'ok';
    if (icon.dataset.s !== state) icon.dataset.s = state;
  }

  // The spoken name starts with the word on the button.
  function label(word) {
    again.textContent = word;
    again.setAttribute('aria-label', word + ' the demo');
  }

  // Read from the clock, not counted in ticks: a background tab gets its ticks late.
  function tick() {
    now = Math.min(END, (performance.now() - since) / 1000);
    draw();
    if (now >= END) stop();
  }

  function stop() {
    clearInterval(timer);
    timer = 0;
    delete demo.dataset.playing;
    label(now >= END ? 'Replay' : 'Play');
  }

  function play() {
    if (now >= END) now = 0;
    since = performance.now() - now * 1000;
    demo.dataset.playing = '';
    label('Pause');
    draw();
    timer = setInterval(tick, 100);
  }

  var watcher = null; // waits for the list to come into view

  function unwatch() {
    if (watcher) watcher.disconnect();
    watcher = null;
  }

  again.addEventListener('click', function () {
    unwatch(); // the visitor has taken over
    if (!timer) return play();
    tick();
    if (timer) stop();
  });
  label('Replay');
  again.hidden = false;

  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!('IntersectionObserver' in window)) return play();
  // Wait at the start until the last running row is in view: on a phone the list is below the first screen.
  now = 0;
  draw();
  stop();
  watcher = new IntersectionObserver(function (entries) {
    // Just under 1: rounding at some zoom levels keeps a whole row from reporting exactly 1.
    if (!entries.some(function (entry) { return entry.intersectionRatio >= 0.99; })) return;
    unwatch();
    play();
  }, { threshold: 0.99 });
  watcher.observe(demo.querySelector('[data-row="2"]'));
})();
