// The visitor's scrolling drives the run list. The list stays in place, the four feature texts pass it,
// and every state is worked out from the scroll position alone, so scrolling back runs it backwards.
// Without this script, with reduced motion, large text or too little room, the finished page shows.
(function () {
  var story = document.querySelector('.story');
  if (!story || !('ResizeObserver' in window)) return;
  var main = story.parentNode;
  var intro = story.querySelector('.intro');
  var demo = story.querySelector('.demo');
  var picture = demo.querySelector('.screen');
  var icon = demo.querySelector('.icon');
  var clocks = demo.querySelectorAll('.clock');
  var rows = demo.querySelectorAll('li');
  var what = story.querySelector('.what');
  var heading = what.querySelector('h2');
  var texts = Array.from(what.querySelectorAll('dl > div'));
  var reduced = matchMedia('(prefers-reduced-motion: reduce)');
  var narrow = matchMedia('(max-width: 60em)');
  var FINISHED = picture.getAttribute('aria-label');
  var PLAYING = 'Shipwatcher in the Mac menu bar: a list of runs. As you scroll, they go from queued to passed. One fails and turns the icon red, then a new run of the same change passes.';

  // Story time runs from 0 to END. TIMES are its fixed points: the start, the failure, the new run,
  // the new run has passed, the end. arrange() decides where on the page each of them happens.
  // Each row lists its changes. The app has one row per branch, so the new run restarts the failed row.
  var TIMES = [0, 2.35, 3.35, 3.95, 4.2];
  var END = 4.2;
  var PLAN = [
    [[0, 'queued'], [0.7, 'run'], [2.35, 'bad'], [3.35, 'run'], [3.95, 'ok']],
    [[0, 'queued'], [0.35, 'run'], [1.9, 'ok']],
    [[0, 'queued'], [0.12, 'run'], [1.3, 'ok']],
    [[-2.2, 'ok']],
    [[-32, 'ok']]
  ];
  var MINUTES = 2; // made-up minutes per unit of story time
  var LAST_CLOCK = 14 * 60 + 32.2; // the clock at the end, in minutes

  var stops = null; // the scroll position of each of TIMES; null when the effect is off
  var levels = []; // the scroll positions where each text is level with the list
  var reach = 0; // how far a text can be from there and still be in full view
  var headingEnd = 0; // the scroll position where a phone's list reaches the heading
  var current = -1; // the bright text
  var now = END;
  var width = 0;
  var seen = '';
  var frame = 0;

  // 2.5 becomes 2:30: minutes and seconds, or hours and minutes.
  function pair(n) { return Math.floor(n) + ':' + String(Math.floor(n % 1 * 60)).padStart(2, '0'); }

  function age(state, minutes) {
    if (state === 'queued') return state;
    if (state === 'run') return pair(minutes);
    return minutes < 1 ? 'now' : minutes < 60 ? Math.floor(minutes) + ' min' : Math.floor(minutes / 60) + ' h';
  }

  function draw() {
    var states = PLAN.map(function (plan, i) {
      var step = plan.filter(function (change) { return change[0] <= now; }).pop();
      rows[i].dataset.s = step[1];
      rows[i].querySelector('.age').textContent = age(step[1], (now - step[0]) * MINUTES);
      return step[1];
    });
    // The app's own rule: failed goes first, then running, otherwise passed.
    icon.dataset.s = ['bad', 'run', 'ok'].find(function (state) { return states.includes(state); });
    clocks.forEach(function (node) { node.textContent = pair((LAST_CLOCK - (END - now) * MINUTES) / 60); });

    // The bright text is the one nearest the level of the list, for as long as all of it can be seen.
    var nearest = reach;
    current = -1;
    if (stops) levels.forEach(function (level, i) {
      var far = i === 3 ? Math.max(0, level - scrollY) : Math.abs(level - scrollY);
      if (far <= nearest) { nearest = far; current = i; }
    });
    texts.forEach(function (text, i) {
      text.toggleAttribute('data-now', i === current);
      text.toggleAttribute('data-past', !!stops && i < 3 && i !== current && scrollY > levels[i]);
    });
    heading.toggleAttribute('data-past', !!stops && scrollY > headingEnd);
  }

  // Finds where a value lies in one list of numbers and returns the same place in the other.
  function convert(value, from, to) {
    for (var i = 1; i < from.length - 1 && value > from[i]; i++);
    var part = Math.max(0, Math.min(1, (value - from[i - 1]) / (from[i] - from[i - 1])));
    return to[i - 1] + part * (to[i] - to[i - 1]);
  }

  function follow() {
    frame = 0;
    // A window that was just turned scrolls by itself; layout() then goes back to the right place.
    if (!stops || probe.offsetWidth !== width) return;
    now = convert(scrollY, stops, TIMES);
    demo.style.setProperty('--turn', Math.round(scrollY * 0.8) % 360 + 'deg');
    draw();
  }

  function measure(name, value) { main.style.setProperty('--' + name, Math.round(value) + 'px'); }
  function top(node) { return node.getBoundingClientRect().top + scrollY; }

  // Returns the scroll positions of the story, or null when the effect must stay off.
  function arrange() {
    if (reduced.matches || parseFloat(getComputedStyle(document.body).fontSize) > 21) return null;
    var view = probe.offsetHeight; // the height with the phone browser's toolbars showing, so it does not change as they hide
    var side = !narrow.matches;
    var row = Math.max(intro.offsetHeight, demo.offsetHeight); // both are centered in the plain page
    measure('row', row);
    measure('start', (row - demo.offsetHeight) / 2);
    ['lift', 'pin', 'gap', 'hold', 'tail', 'after'].forEach(function (name) { measure(name, 0); });
    delete story.dataset.low;
    story.dataset.mode = side ? 'side' : 'stack';
    if (!side && demo.offsetHeight > view / 2) story.dataset.low = '';

    var list = demo.offsetHeight;
    var text = Math.max.apply(null, texts.map(function (node) { return node.offsetHeight; }));
    var free = view - list;
    var pitch = Math.min(view * 0.6, 360); // from one text to the next
    var pin = 0, line;
    if (side) {
      if (free < 48) return null;
      // The middle of the window. A tall window moves the first screen down, so that the list starts there.
      pin = free / 2;
      measure('lift', Math.max(0, pin - top(intro) - (intro.offsetHeight - list) / 2));
      line = pin + list / 2;
      reach = line - text / 2;
    } else {
      // Narrower than 350 the rows do not fit; lower than this there is no time to read a text.
      if (innerWidth < 350 || free < text + 64) return null;
      line = list + Math.min(free / 2, 260);
      reach = line - list - text / 2;
      // The next text takes over before the bright one reaches the list.
      pitch = Math.max(text, Math.min(pitch, 2 * reach - 16));
    }
    measure('pin', pin);
    measure('gap', pitch - text);

    levels = texts.map(function (node) { return top(node) + node.offsetHeight / 2 - line; });
    headingEnd = top(heading) - list;
    // The failure and the new run last as long as it takes to notice them, however close the texts are.
    var beat = Math.max(pitch * 0.9, 340);
    // Nothing fails before the first text has had its turn, also where the texts are close together.
    var rerun = Math.max(levels[2], levels[0] + beat);
    var end = Math.max(levels[3] + 120, rerun + beat + 60);
    // On a phone the story starts where the whole list is in view.
    var start = side ? 0 : Math.max(0, top(intro) + intro.offsetHeight + 44 + list - view);

    // At the end the list and the last text let go together.
    measure('level', line - texts[3].offsetHeight / 2);
    measure('hold', end - levels[3]);
    var tail = end + pin + list - top(what) - what.offsetHeight;
    measure('tail', tail);
    // Room below, so that the end can be reached and the list is seen leaving.
    var rest = document.documentElement.scrollHeight - top(story.nextElementSibling);
    measure('after', Math.max(56 - Math.min(0, tail), view * 1.12 - pin - list - rest));
    return [Math.min(start, rerun - beat - 200), rerun - beat, rerun, rerun + beat, end];
  }

  function layout() {
    var before = stops && stops[4]; // where the story ended until now
    var from = scrollY;
    delete story.dataset.live;
    delete story.dataset.mode;
    stops = arrange();
    if (!stops) delete story.dataset.mode;
    width = probe.offsetWidth;
    picture.setAttribute('aria-label', stops ? PLAYING : FINISHED);
    // After a resize or a rotation, stay at the same moment of the story.
    if (stops) {
      var to = before === null || !now ? from : now < END ? convert(now, TIMES, stops) : stops[4] + Math.max(0, from - before);
      if (to !== scrollY) scrollTo(0, to);
    } else if (before && current > -1 && now < END) texts[current].scrollIntoView({ block: 'center' });
    now = END;
    if (!stops) return draw();
    follow();
    requestAnimationFrame(function () { requestAnimationFrame(function () { story.dataset.live = ''; }); });
  }

  // Its size changes with the window and the text size, but not when a phone browser hides its toolbars.
  var probe = document.createElement('div');
  probe.className = 'probe';
  document.body.appendChild(probe);

  function check() {
    var size = [probe.offsetWidth, probe.offsetHeight, intro.offsetWidth, intro.offsetHeight].join();
    if (size !== seen) layout();
    seen = size;
  }
  check();
  var watcher = new ResizeObserver(check);
  watcher.observe(probe);
  watcher.observe(intro); // the font arrived
  reduced.addEventListener('change', layout);
  addEventListener('scroll', function () { if (!frame) frame = requestAnimationFrame(follow); }, { passive: true });
})();
