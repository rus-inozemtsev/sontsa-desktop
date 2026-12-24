/**
 * @see https://v2.tauri.app/develop/calling-rust/
 * @see https://react.dev/reference/react/useEffect
 */
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "@/components/ui/button";

/** Retention periods of the pictures in days. No value keeps them without a time limit. */
const PERIODS = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: null, label: "Forever" },
];

/**
 * Renders the setting of the time during which the pictures are kept.
 *
 * - loads the current period
 * - saves the chosen period and passes the action to the callback that shows its error
 */
export function RetentionField({
  onChange,
}: {
  onChange: (run: () => Promise<void>) => Promise<void>;
}) {
  const [active, setActive] = useState<number | null>();

  useEffect(() => {
    invoke<number | null>("get_snapshot_retention").then(setActive, (error) =>
      console.error("Failed to load the retention period:", error),
    );
  }, []);

  /** Saves the chosen period. */
  async function choose(days: number | null) {
    await invoke("set_snapshot_retention", { days });
    setActive(days);
  }

  return (
    <section className="flex flex-col gap-1">
      <div className="flex items-center gap-3">
        <h3 className="mr-auto font-semibold">Keep pictures</h3>
        <div role="group" aria-label="Keep pictures" className="flex gap-1">
          {PERIODS.map(({ days, label }) => (
            <Button
              key={label}
              variant={days === active ? "active" : "ghost"}
              size="sm"
              aria-pressed={days === active}
              onClick={() => onChange(() => choose(days))}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      <p className="text-muted">
        Counted from the last change. Pinned pictures are always kept.
      </p>
    </section>
  );
}
