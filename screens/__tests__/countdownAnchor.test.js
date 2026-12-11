import { stepCountdown } from "../countdownAnchor";

const T0 = 1_000_000;
const run = (steps, init) => steps.reduce((p, s) => stepCountdown(p, s), init || null);

it("ticks second by second while running with a steady estimate", () => {
  let st = stepCountdown(null, { left: 10, now: T0 });
  expect(st.ms).toBe(600000);
  st = stepCountdown(st, { left: 10, now: T0 + 1000 });
  expect(st.ms).toBe(599000);
  st = stepCountdown(st, { left: 10, now: T0 + 30000 });
  expect(st.ms).toBe(570000);
});

it("does not jump back when the rounded estimate steps down each minute", () => {
  let st = stepCountdown(null, { left: 10, now: T0 });
  const seen = [];
  for (let t = 1; t <= 300; t++) {
    const left = 10 - Math.floor(t / 60); // estimate steps down once a minute
    st = stepCountdown(st, { left, now: T0 + t * 1000 });
    seen.push(st.ms);
  }
  seen.forEach((v, i) => i && expect(v).toBeLessThanOrEqual(seen[i - 1]));
  expect(st.ms).toBe(600000 - 300000);
});

it("holds while every timer is paused", () => {
  let st = stepCountdown(null, { left: 10, now: T0 });
  st = stepCountdown(st, { left: 10, now: T0 + 20000 });
  const held = st.ms;
  for (let t = 21; t <= 400; t += 20) st = stepCountdown(st, { left: 10, now: T0 + t * 1000, ticking: false });
  expect(st.ms).toBe(held);
});

it("resumes ticking from the held value", () => {
  let st = stepCountdown(null, { left: 10, now: T0 });
  st = stepCountdown(st, { left: 10, now: T0 + 100000, ticking: false });
  st = stepCountdown(st, { left: 10, now: T0 + 105000 });
  expect(st.ms).toBe(600000 - 5000);
});

it("holds at the lowest the estimate allows when a hands-on step overruns", () => {
  let st = stepCountdown(null, { left: 5, now: T0 });
  st = stepCountdown(st, { left: 5, now: T0 + 10 * 60000 });
  expect(st.ms).toBe(4 * 60000);
});

it("re-anchors when the estimate genuinely changes by more than a minute", () => {
  let st = stepCountdown(null, { left: 10, now: T0 });
  st = stepCountdown(st, { left: 10, now: T0 + 5000 });
  st = stepCountdown(st, { left: 15, now: T0 + 6000 }); // a dish was added
  expect(st.ms).toBe(15 * 60000);
  st = stepCountdown(st, { left: 3, now: T0 + 7000 }); // steps skipped
  expect(st.ms).toBe(3 * 60000);
});
