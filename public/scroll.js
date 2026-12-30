// The visitor's scrolling drives the run list. The list stays in place, the four feature texts pass it,
// and every state is worked out from the scroll position alone, so scrolling back runs it backwards.
// Without this script, with reduced motion, large text or too little room, the finished page shows.
(function () {
  var story = document.querySelector('.story');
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
  var PLAIN = story.className;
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
  var y = scrollY;
  var place = null; // where the visitor was: the story time, and the px past its end (or from the top, before it)
  var still = y; // where the plain page was put
  var reading = null; // the text the visitor scrolled to in the plain page, -1 above them all
  var size = '';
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
    var states = PLAN.map((plan, i) => {
      var step = plan.filter((change) => change[0] <= now).pop();
      rows[i].dataset.s = step[1];
      rows[i].querySelector('.age').textContent = age(step[1], (now - step[0]) * MINUTES);
      return step[1];
    });
    // The app's own rule: failed goes first, then running, otherwise passed.
    icon.dataset.s = ['bad', 'run', 'ok'].find((state) => states.includes(state));
    demo.dataset.glow = icon.dataset.s;
    clocks.forEach((node) => { node.textContent = pair((LAST_CLOCK - (END - now) * MINUTES) / 60); });

    // The bright text is the one nearest the level of the list, for as long as all of it can be seen.
    var nearest = reach;
    current = -1;
    levels.forEach((level, i) => {
      var far = i === 3 ? Math.max(0, level - scrollY) : Math.abs(level - scrollY);
      if (far <= nearest) { nearest = far; current = i; }
    });
    texts.forEach((text, i) => {
      text.toggleAttribute('data-now', i === current);
      text.toggleAttribute('data-past', i !== current && scrollY > levels[i]);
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
    if (room() !== size) return;
    y = scrollY;
    if (stops) {
      now = convert(y, stops, TIMES);
      demo.style.setProperty('--turn', Math.round(y * 0.8) % 360 + 'deg');
      draw();
    } else reading = Math.abs(y - still) > 40 ? nearest() : null;
  }

  // The plain page's text nearest the middle of the window.
  function nearest() {
    var far = texts.map((node) => Math.abs(top(node) + node.offsetHeight / 2 - y - innerHeight / 2));
    return top(heading) - y > innerHeight / 2 ? -1 : far.indexOf(Math.min(...far));
  }

  function measure(name, value) { story.parentNode.style.setProperty('--' + name, Math.round(value) + 'px'); }
  function room() { return probe.offsetWidth + ' ' + probe.offsetHeight; }
  function top(node) { return node.getBoundingClientRect().top + scrollY; }

  // Returns the scroll positions of the story, or null when the effect must stay off.
  function arrange() {
    if (reduced.matches || parseFloat(getComputedStyle(document.body).fontSize) > 21) return null;
    var view = probe.offsetHeight; // the height with the phone browser's toolbars showing, so it does not change as they hide
    var side = !narrow.matches;
    var row = Math.max(intro.offsetHeight, demo.offsetHeight); // both are centered in the plain page
    measure('row', row);
    measure('start', (row - demo.offsetHeight) / 2);
    ['lift', 'pin', 'gap', 'hold', 'tail', 'after'].forEach((name) => { measure(name, 0); });
    story.classList.add('pinned', side ? 'side' : 'stack');
    if (!side && demo.offsetHeight > view / 2) story.classList.add('low');

    var list = demo.offsetHeight;
    var text = Math.max(...texts.map((node) => node.offsetHeight));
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

    levels = texts.map((node) => top(node) + node.offsetHeight / 2 - line);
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
    var from = scrollY;
    var first = !size;
    var sameWindow = stops && room() === size; // only the text's height changed, as when the heading font arrives
    if (stops) place = { now, past: y - (now && stops[4]) };
    story.className = PLAIN;
    stops = arrange();
    if (!stops) story.className = PLAIN;
    size = room();
    picture.setAttribute('aria-label', stops ? PLAYING : FINISHED);
    if (!stops) {
      if (current > -1) texts[current].scrollIntoView({ block: 'center' });
      y = scrollY;
      still = reading === null ? y : Infinity; // a visitor who has scrolled stays the one who decides
      now = END;
      levels = [];
      return draw();
    }
    // The browser puts a page that is opened again where it was: neither the first layout nor a late font may move it.
    // After a resize or a rotation, stay at the same moment of the story, or at the text read since.
    var to = first ? scrollY : y;
    if (sameWindow) to = from;
    else if (reading !== null) to = levels[reading] || y;
    else if (place) to = place.now % END ? convert(place.now, TIMES, stops) : place.past + (place.now && stops[4]);
    reading = null;
    if (to !== scrollY) scrollTo(0, to);
    follow();
    requestAnimationFrame(() => requestAnimationFrame(() => { if (stops) story.classList.add('live'); }));
  }

  // Its size changes with the window and the text size, but not when a phone browser hides its toolbars.
  var probe = document.createElement('div');
  probe.className = 'probe';
  document.body.appendChild(probe);

  function check() {
    var sizes = [room(), intro.offsetWidth, intro.offsetHeight].join();
    if (sizes !== seen) layout();
    seen = sizes;
  }
  // A browser that lacks one of these two stops here and keeps the finished page, so nothing may lay out before them.
  var watcher = new ResizeObserver(check);
  reduced.addEventListener('change', layout);
  addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(follow); }, { passive: true });
  watcher.observe(probe);
  watcher.observe(intro); // the font arrived
  check();
})();
