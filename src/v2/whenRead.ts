/** Runs one of the two only while the caller still wants it; returns the function that stops it. */
export function whenRead<T>(job: Promise<T>, ok: (v: T) => void, bad: () => void): () => void {
  let live = true;
  job.then((v) => live && ok(v), () => live && bad());
  return () => { live = false; };
}
