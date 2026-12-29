import { Star } from "lucide-react";
import { noPassStars } from "@/lib/pass-schedule";

/** One small red star per day (max 7) a member has gone without a curator pass. */
export function NoPassStars({
  lastDeductionAt,
  joinedAt,
  periodDays = 7,
  slot = null,
}: {
  lastDeductionAt: string | null;
  joinedAt: string | null;
  periodDays?: number;
  /** The room's shared check time, when it has one. */
  slot?: number | null;
}) {
  const count = noPassStars(lastDeductionAt, joinedAt, periodDays, slot);
  return (
    <span
      className="inline-flex items-center"
      aria-label={`${count} day${count === 1 ? "" : "s"} without a pass`}
      title={`${count} day${count === 1 ? "" : "s"} without a pass`}
    >
      {Array.from({ length: count }).map((_, i) => (
        <Star key={i} className="h-3 w-3 fill-current text-destructive" />
      ))}
    </span>
  );
}
