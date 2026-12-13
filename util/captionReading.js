// One shared way to read an Instagram caption: a hidden WebView mounted once for the whole app
// (components/CaptionReaderHost.js) does the reading, and requests are served one at a time.
// With no host (web, tests, the feature switched off) every request resolves null right away.

let host = null; // { start(url), stop() }
let current = null; // { url, resolve, signal, onAbort }
const waiting = [];

function settle(job, text) {
  job.signal?.removeEventListener?.("abort", job.onAbort);
  job.resolve(text);
}

function pump() {
  if (current || !host) return;
  const next = waiting.shift();
  if (!next) return;
  current = next;
  host.start(next.url);
}

/** Called by the host when the WebView has read the page (text) or given up (null). */
export function completeCaption(text) {
  const job = current;
  if (!job) return;
  current = null;
  host?.stop();
  settle(job, text || null);
  pump();
}

/** The host registers itself on mount; returns the function that unregisters it. */
export function registerCaptionHost(h) {
  host = h;
  pump();
  return () => {
    if (host !== h) return;
    host = null;
    if (current) completeCaption(null);
    while (waiting.length) settle(waiting.shift(), null);
  };
}

/** Resolves the caption text, or null when it could not be read. `signal` (AbortSignal) cancels this request only. */
export function readCaption(url, { signal } = {}) {
  if (!host) return Promise.resolve(null);
  return new Promise((resolve) => {
    const job = { url, resolve, signal };
    job.onAbort = () => {
      const i = waiting.indexOf(job);
      if (i >= 0) {
        waiting.splice(i, 1);
        settle(job, null);
      } else if (current === job) completeCaption(null);
    };
    if (signal?.aborted) return resolve(null);
    signal?.addEventListener?.("abort", job.onAbort);
    waiting.push(job);
    pump();
  });
}

/** Stops reading `url` (or everything when omitted); the waiting callers get null. */
export function cancelCaption(url) {
  for (const job of [...waiting]) {
    if (url && job.url !== url) continue;
    waiting.splice(waiting.indexOf(job), 1);
    settle(job, null);
  }
  if (current && (!url || current.url === url)) completeCaption(null);
}
