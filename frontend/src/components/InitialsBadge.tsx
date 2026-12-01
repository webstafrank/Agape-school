import { initials } from "@/lib/format";

/** Round avatar with the person's initials (the portal never shows photos of children). */
export function InitialsBadge({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const sizing = { sm: "h-9 w-9 text-sm", md: "h-12 w-12 text-base", lg: "h-16 w-16 text-xl" }[size];
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-accent-300 font-display font-bold text-primary-950 ${sizing}`}
    >
      {initials(name)}
    </span>
  );
}
