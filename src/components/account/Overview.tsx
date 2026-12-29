import Link from "next/link";
import type { Task } from "./tasks";

const day = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

function Tasks({ tasks }: { tasks: Task[] }) {
  return (
    <ul className="rows">
      {tasks.map((task) => (
        <li className="task" key={task.id}>
          <div className="task-text">
            <Link href={task.href} className="task-title">
              {task.title}
            </Link>
            <p>
              <span className={`tag ${task.tone}`}>{task.state}</span>
              {task.more > 0 && <span>+{task.more} more</span>}
              {task.progress && (
                <span>
                  {task.progress.done} of {task.progress.total} steps
                </span>
              )}
              <time dateTime={task.date.toISOString()}>
                {day.format(task.date)}
              </time>
            </p>
          </div>
          <Link
            href={task.href}
            className={`button small ${task.open ? "primary" : "secondary"}`}
          >
            {task.action}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Activity({ tasks }: { tasks: Task[] }) {
  const open = tasks.filter((task) => task.open),
    past = tasks.filter((task) => !task.open);
  return (
    <section id="overview" className="panel" aria-labelledby="activity-heading">
      <div className="panel-heading">
        <h2 id="activity-heading">Waiting for you</h2>
        <Link href="/docs#permissions" className="text-link">
          How approval works
        </Link>
      </div>
      {open.length ? (
        <Tasks tasks={open} />
      ) : (
        <p className="panel-empty">
          Nothing waiting. Changes your assistant proposes appear here.
        </p>
      )}
      {past.length > 0 && (
        <details className="disclosure">
          <summary>Finished ({past.length})</summary>
          <Tasks tasks={past} />
        </details>
      )}
    </section>
  );
}
