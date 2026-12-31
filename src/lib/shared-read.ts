// [seg-5] One read of the base for everybody who asks within a few seconds.
//
// On a live night every open /en-vivo asks for the same rows every 20 s: with
// 1,000 people that was ~350 queries a second, all with the same answer. The
// answer is kept in THIS server's memory: with Vercel's fluid compute one
// instance serves many visitors at once, so the base sees one read per instance
// and window, whoever is watching.
//
// Memory and not unstable_cache, on purpose:
//   · unstable_cache serves an EXPIRED entry once more while it refreshes: the
//     first visitor after a quiet spell would see the night go backwards.
//   · a failed read is never kept: whoever is waiting for it gets the error (the
//     strict refresh needs to know) and the next one asks again.
//   · it keeps the objects as they are (Map), with no copy through JSON.
//
// 🪤 What it returns is SHARED between requests: never change it.

type Entry<T> = { key: string; at: number; pending: boolean; value: Promise<T> };

/**
 * `read` for one key at a time (the night's event): another key takes its place,
 * so it never grows. The window counts from the moment the read STARTED: nobody
 * gets data older than `ttlMs` plus what the read took. While one is in flight
 * everybody waits for that one, however slow it is.
 */
export function sharedRead<A extends unknown[], T>(
  ttlMs: number,
  read: (...args: A) => Promise<T>,
): (...args: A) => Promise<T> {
  let entry: Entry<T> | null = null;

  return (...args) => {
    const key = JSON.stringify(args);
    if (entry && entry.key === key && (entry.pending || Date.now() - entry.at < ttlMs)) {
      return entry.value;
    }
    const mine: Entry<T> = { key, at: Date.now(), pending: true, value: read(...args) };
    entry = mine;
    mine.value.then(
      () => {
        mine.pending = false;
      },
      () => {
        if (entry === mine) entry = null;
      },
    );
    return mine.value;
  };
}
