"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "./api";
import type { MyProfile } from "./types";

/** Loads the logged-in artist's profile. `missing` is true when no profile exists yet. */
export function useMyProfile() {
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [missing, setMissing] = useState(false);
  const [loading, setLoading] = useState(true);

  const apply = useCallback((p: MyProfile | null, err?: unknown) => {
    if (p) {
      setProfile(p);
      setMissing(false);
    } else if (err instanceof ApiError && err.status === 404) {
      setMissing(true);
    }
    setLoading(false);
    return p;
  }, []);

  const reload = useCallback(
    () => api<MyProfile>("/artist/profile").then((p) => apply(p), (e) => apply(null, e)),
    [apply],
  );

  useEffect(() => {
    api<MyProfile>("/artist/profile").then((p) => apply(p), (e) => apply(null, e));
  }, [apply]);

  return { profile, missing, loading, reload, setProfile };
}
