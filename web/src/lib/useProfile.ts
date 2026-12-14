"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "./api";
import type { MyProfile } from "./types";

/**
 * Loads the logged-in artist's profile. `missing` is true when no profile exists yet (404).
 * Any other failure sets `error`; call `reload` to try again.
 */
export function useMyProfile() {
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [missing, setMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const apply = useCallback((p: MyProfile | null, err?: unknown) => {
    if (p) {
      setProfile(p);
      setMissing(false);
      setError("");
    } else if (err instanceof ApiError && err.status === 404) {
      setMissing(true);
      setError("");
    } else {
      setError(err instanceof ApiError ? err.message : "Could not load your artist profile.");
    }
    setLoading(false);
    return p;
  }, []);

  const fetchProfile = useCallback(
    () => api<MyProfile>("/artist/profile").then((p) => apply(p), (e) => apply(null, e)),
    [apply],
  );

  const reload = useCallback(() => {
    setError("");
    setLoading(true);
    return fetchProfile();
  }, [fetchProfile]);

  useEffect(() => {
    void fetchProfile();
  }, [fetchProfile]);

  return { profile, missing, loading, error, reload, setProfile };
}
