"use client";

import { portalHome, portals } from "@/content/portal";
import { ProfileSummary } from "./ProfileSummary";
import { usePortalUser } from "./PortalShell";

/** Greeting band at the top of the student, staff and bursar home pages, with the profile summary card. */
export function PortalWelcome() {
  const user = usePortalUser();
  const role = user.role;
  return (
    <header className="rounded-3xl bg-gradient-to-br from-primary-950 via-primary-900 to-primary-700 p-5 text-ink-inverse shadow-sm sm:p-8">
      <div className="grid gap-4 md:grid-cols-2 md:items-center md:gap-6">
        <div>
          <p className="text-sm font-bold uppercase tracking-widest text-accent-300">{portals[role].title}</p>
          <h1 className="mt-2 text-3xl font-bold text-ink-inverse sm:text-4xl">{portalHome.welcome(user.first_name || user.username)}</h1>
          {/* Phones: the greeting and the details card only, so the first action is on the first screen. */}
          <p className="mt-3 hidden text-lg text-primary-100 md:block">{portals[role].lead}</p>
        </div>
        <ProfileSummary />
      </div>
    </header>
  );
}
