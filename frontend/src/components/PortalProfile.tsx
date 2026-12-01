"use client";

import { createContext, useContext, type ReactNode } from "react";
import { getSchoolProfile, type SchoolProfile } from "@/lib/api";
import { useApi, type ApiState } from "@/lib/useApi";

type ProfileState = ApiState<SchoolProfile> & { reload: () => void };

const ProfileContext = createContext<ProfileState | null>(null);
const loadProfile = () => getSchoolProfile();
// Used when a provider already loads the profile: never settles, never fetches.
const idle = () => new Promise<never>(() => {});

/** Loads the signed-in user's school profile once, for the sidebar and the page inside it. */
export function PortalProfileProvider({ children }: { children: ReactNode }) {
  const state = useApi(loadProfile);
  return <ProfileContext.Provider value={state}>{children}</ProfileContext.Provider>;
}

/**
 * The school profile (class, teaching assignments). Shares the provider's
 * request when there is one; otherwise loads it itself (e.g. a page rendered alone in a test).
 */
export function useSchoolProfile(): ProfileState {
  const shared = useContext(ProfileContext);
  const own = useApi(shared ? idle : loadProfile);
  return shared ?? own;
}
