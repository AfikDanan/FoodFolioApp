// The big cook-together countdown. `left` is the plan's estimate in minutes (it is rounded up per timer, so it only moves in steps),
// `now` ticks every second. The end moment `at` is kept between ticks so the seconds count down smoothly:
//  - while every timer is paused (`ticking` false) the remaining time is frozen;
//  - while the estimate is unchanged the display never falls more than a minute below it (a hands-on step that overruns holds);
//  - while the estimate says cooking is not finished (left > 0) the display never reaches 0:00: it floors at `ALMOST` and
//    reports `almost: true` so the screen can say "כמעט מוכן";
//  - when the estimate changes by more than a minute (steps finished early or late, a dish added) the end moment is re-anchored.
const MIN = 60000;
const ALMOST = 1000; // the lowest shown while unfinished

export function stepCountdown(prev, { left, now, ticking = true }) {
  const target = now + left * MIN;
  if (!prev) return result(target, left, now);
  let at = prev.at;
  if (!ticking) at += now - prev.now; // frozen: the end moment moves along with the clock
  const drift = target - at;
  if (left !== prev.left) {
    if (Math.abs(drift) > MIN) at = target; // a genuine change of the estimate
  } else if (drift > MIN) {
    at = target - MIN; // estimate unchanged but time ran on: hold at the lowest the estimate allows
  }
  return result(at, left, now);
}

function result(at, left, now) {
  let ms = Math.max(0, at - now);
  let almost = false;
  if (left > 0 && ms < ALMOST) {
    ms = ALMOST; // an overrun never reads 0:00 while the plan is unfinished
    almost = true;
    at = now + ALMOST;
  }
  return { at, left, now, ms, almost };
}
