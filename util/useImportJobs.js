import { useEffect, useRef, useState } from "react";
import { listJobs, subscribe } from "./importQueue";

/**
 * The background imports ({ id, url, text, status, error, ... }, newest first). `onGone` runs when jobs leave
 * the list (a saved one is deleted), so a screen can reload the recipes.
 */
export function useImportJobs(onGone) {
  const [jobs, setJobs] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const seen = useRef([]);
  const goneRef = useRef(onGone);
  goneRef.current = onGone;

  useEffect(() => {
    let alive = true;
    const apply = (next) => {
      if (!alive) return;
      const ids = next.map((j) => j.id);
      if (seen.current.some((id) => !ids.includes(id))) goneRef.current?.();
      seen.current = ids;
      setJobs(next);
      setLoaded(true);
    };
    const unsubscribe = subscribe(apply);
    Promise.resolve()
      .then(listJobs)
      .then((rows) => apply(rows || []))
      .catch(() => alive && setLoaded(true)); // the list only adds rows: Home works without it
    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);

  return { jobs, loaded };
}
