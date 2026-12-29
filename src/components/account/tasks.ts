// An approval and the job it starts share an ID, so each change is one entry.
import type { activity } from "@/server/dashboard";

type Recent = Awaited<ReturnType<typeof activity>>;

export type Task = {
  id: string;
  title: string;
  more: number;
  state: string;
  tone: "warning" | "good" | "";
  open: boolean;
  href: string;
  action: string;
  date: Date;
  progress?: { done: number; total: number };
};

const states: Record<string, [string, Task["tone"], boolean, string]> = {
  pending: ["Waiting for approval", "warning", true, "Review"],
  approved: ["Approved, not started", "", true, "View"],
  running: ["Running", "", true, "View"],
  paused: ["Paused", "warning", true, "Resume"],
  uncertain: ["Needs a check", "warning", true, "Check"],
  needs_review: ["Playlist changed", "warning", true, "View"],
  completed: ["Done", "good", false, "View"],
  cancelled: ["Stopped", "", false, "View"],
};

const words = (value: string) => {
  const text = value.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export function toTasks({ operations, jobs }: Recent): Task[] {
  const ids = new Set([...jobs, ...operations].map((x) => x.id));
  return [...ids]
    .map((id) => {
      const op = operations.find((x) => x.id === id);
      const job = jobs.find((x) => x.id === id);
      const status: string = job?.status ?? op!.status;
      const [state, tone, open, action] = states[status] ?? [
        words(status),
        "",
        false,
        "View",
      ];
      const summary: string[] = op?.summary ?? [];
      return {
        id,
        title: summary[0] ?? words(op?.kind ?? "playlist_job"),
        more: Math.max(summary.length - 1, 0),
        state,
        tone,
        open,
        action,
        href: job ? `/jobs/${id}` : `/approvals/${id}`,
        date: new Date((job ?? op!).created_at),
        ...(job?.total && {
          progress: { done: Number(job.cursor), total: Number(job.total) },
        }),
      };
    })
    .sort((a, b) => b.date.getTime() - a.date.getTime());
}
