import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { setTeamPassSchedule } from "@/lib/api/team-pass.functions";
import { DAY_NAMES, dailyTarget, fromSlot, nextCheckAt, type PassSchedule } from "@/lib/pass-schedule";

const OFFSETS = Array.from({ length: 27 }, (_, i) => i - 12);
const utc = (o: number) => `UTC${o < 0 ? "−" : "+"}${Math.abs(o)}`;
const hourLabel = (h: number) => `${h % 12 || 12}:00 ${h < 12 ? "AM" : "PM"}`;
const selectClass = "rounded-md border border-border bg-background px-2 py-1 text-xs";

/** When the room's minimum points come off for everyone, with the curator's controls to change it. */
export function PassScheduleBar({
  kind,
  id,
  schedule,
  periodDays,
  min,
  canEdit,
  autoRemoveOn,
  onSaved,
}: {
  kind: "room" | "team" | "osg";
  id: string;
  schedule: PassSchedule;
  periodDays: number;
  min: number;
  canEdit: boolean;
  autoRemoveOn: boolean;
  onSaved: () => unknown;
}) {
  const saveFn = useServerFn(setTeamPassSchedule);
  const current = schedule.slot === null ? { day: 0, hour: 6 } : fromSlot(schedule.slot, schedule.offset);
  const [enabled, setEnabled] = useState(schedule.slot !== null);
  const [day, setDay] = useState(current.day);
  const [hour, setHour] = useState(current.hour);
  const [offset, setOffset] = useState(schedule.offset);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setEnabled(schedule.slot !== null);
    setDay(current.day);
    setHour(current.hour);
    setOffset(schedule.offset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schedule.slot, schedule.offset]);

  const changed =
    enabled !== (schedule.slot !== null) ||
    (enabled && (day !== current.day || hour !== current.hour || offset !== schedule.offset));

  const save = async () => {
    setSaving(true);
    try {
      await saveFn({ data: { kind, id, enabled, day, hour, offset } });
      await onSaved();
      toast.success(enabled ? "Points check time saved" : "Automatic points check turned off");
    } catch (e: any) {
      toast.error(e?.message ?? "Could not save the time");
    } finally {
      setSaving(false);
    }
  };

  if (schedule.slot === null && !canEdit) return null;

  let next = "";
  if (schedule.slot !== null) {
    const local = new Date(nextCheckAt(schedule.slot, periodDays) + schedule.offset * 3600000);
    const date = local.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
    next = `${date}, ${hourLabel(local.getUTCHours())} (${utc(schedule.offset)})`;
  }

  return (
    <div className="mt-3 w-full rounded-md border border-border bg-muted/40 p-3 text-xs">
      <p className="flex items-start gap-2">
        <CalendarClock className="h-4 w-4 shrink-0 text-primary" />
        {schedule.slot === null ? (
          <span>Automatic points check is off. Passes are given by hand.</span>
        ) : (
          <span>
            <span className="font-semibold">Next points check: {next}.</span> Everyone with the minimum gets their pass
            together. Daily target: <span className="font-semibold">{dailyTarget(min, periodDays)} pts</span>.
            {autoRemoveOn && " Tracks come off after 2 days under it, unless you are ahead in points."}
          </span>
        )}
      </p>
      {canEdit && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select
            className={selectClass}
            aria-label="Automatic points check"
            value={enabled ? "on" : "off"}
            onChange={(e) => setEnabled(e.target.value === "on")}
          >
            <option value="on">Remove min pts automatically</option>
            <option value="off">Automatic: Off</option>
          </select>
          {enabled && (
            <>
              {periodDays !== 1 && (
                <select className={selectClass} aria-label="Check day" value={day} onChange={(e) => setDay(Number(e.target.value))}>
                  {DAY_NAMES.map((n, i) => (
                    <option key={n} value={i}>{n}</option>
                  ))}
                </select>
              )}
              <select className={selectClass} aria-label="Check time" value={hour} onChange={(e) => setHour(Number(e.target.value))}>
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>{hourLabel(h)}</option>
                ))}
              </select>
              <select className={selectClass} aria-label="Time zone" value={offset} onChange={(e) => setOffset(Number(e.target.value))}>
                {OFFSETS.map((o) => (
                  <option key={o} value={o}>{utc(o)}</option>
                ))}
              </select>
            </>
          )}
          <button
            type="button"
            onClick={save}
            disabled={!changed || saving}
            className="rounded-md border border-border px-2 py-1 font-medium hover:border-primary hover:text-primary disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save time"}
          </button>
        </div>
      )}
    </div>
  );
}
