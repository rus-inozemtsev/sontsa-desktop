/**
 * @see https://lucide.dev/guide/packages/lucide-react
 */
import { User } from "lucide-react";
import { getInitials } from "@/initials";

/** Renders a circle with the initials of the user, or an empty one if there is no user. */
export function Avatar({ name }: { name: string | null }) {
  if (name === null) {
    return (
      <span
        aria-hidden="true"
        className="flex size-7 shrink-0 items-center justify-center rounded-full border border-field text-muted"
      >
        <User className="size-4" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-semibold text-background"
    >
      {getInitials(name)}
    </span>
  );
}
