import Form from "next/form";
import Link from "next/link";
import { connection } from "next/server";
import { SetupContent } from "@/components/sections/setup/SetupContent";
import { StatusNote } from "@/components/sections/setup/StatusNote";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  TYPES,
  activityHref,
  parseFilters,
  type ActivityRow,
} from "@/lib/activity/view";
import { formatLocalDay, formatLocalTime } from "@/lib/inbox/format";
import { loadActivity, loadSuccessMetrics } from "@/server/activity/read";
import { logSafe } from "@/server/log";

// Every write the app performed, newest first, read-only (specs/010-activity-log).
export const instant = false;

const link = "text-ink underline underline-offset-4";

function Entry({ row }: { row: ActivityRow }) {
  return (
    <li className="grid gap-1 bw-b-hair py-3 sm:grid-cols-[auto_1fr] sm:gap-x-4">
      <time
        dateTime={row.at.toISOString()}
        className="tabular text-sm text-muted"
      >
        {formatLocalTime(row.at)}
      </time>
      <div className="flex min-w-0 flex-col gap-1 wrap-anywhere">
        <p className="m-0 flex flex-wrap items-center gap-2 text-sm text-ink">
          {row.what}
          {row.failed ? <Badge variant="destructive">Failed</Badge> : null}
        </p>
        {row.reason ? (
          <p className="m-0 text-sm text-ink-2">Reason: {row.reason}</p>
        ) : null}
        <p className="m-0 flex flex-wrap gap-x-3 text-sm text-ink-2">
          <span>{row.type}</span>
          {row.href ? (
            <Link href={row.href} className={link}>
              {row.repo}#{row.number}
            </Link>
          ) : (
            <span>{row.repo}</span>
          )}
          {row.github ? (
            <a
              href={row.github}
              target="_blank"
              rel="noreferrer"
              className={link}
              aria-label={`Open on GitHub: ${row.what}, ${row.repo}`}
            >
              GitHub
            </a>
          ) : null}
          <span>Source: {row.source}</span>
        </p>
      </div>
    </li>
  );
}

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const filters = parseFilters(await searchParams);
  const log = await loadActivity(filters).catch((error) => {
    logSafe("the activity log could not be read", error);
    return null;
  });
  const metrics = await loadSuccessMetrics().catch((error) => {
    logSafe("the success metrics could not be read", error);
    return null;
  });
  const filtered = Boolean(filters.repo || filters.type) || filters.page > 1;
  const days = Map.groupBy(log?.rows ?? [], (row) => formatLocalDay(row.at));

  return (
    <main className="mx-auto flex w-full max-w-(--container) flex-col gap-4 px-4 py-4 md:px-6 lg:px-8">
      {/* Marks the page interactive for the tests, as on Setup. */}
      <SetupContent>
        <h1 className="m-0 text-xl">Activity</h1>
      </SetupContent>
      <p className="m-0 max-w-prose text-sm text-muted">
        Everything the app wrote to GitHub, git or this machine for you.
      </p>
      {metrics ? (
        <details>
          <summary className="cursor-pointer text-sm text-ink">
            Success metrics
          </summary>
          <dl className="m-0 mt-2 flex max-w-prose flex-col">
            {metrics.map((metric) => (
              <div key={metric.label} className="bw-b-hair py-2">
                <dt className="text-sm text-ink">{metric.label}</dt>
                <dd className="tabular m-0 text-sm text-ink-2">
                  {metric.value ?? "No data yet"} · target {metric.target} ·{" "}
                  {metric.basis}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
      {log === null ? (
        <StatusNote kind="error">
          The activity log could not be read. Check that the local database is
          running, then reload.
        </StatusNote>
      ) : (
        <>
          {log.repositories.length > 0 ? (
            <Form
              key={activityHref(filters)}
              action="/activity"
              className="flex flex-wrap items-end gap-3"
            >
              <div className="flex max-w-full flex-col gap-1">
                <Label htmlFor="repo">Repository</Label>
                <Select id="repo" name="repo" defaultValue={filters.repo ?? ""}>
                  <option value="">All</option>
                  {log.repositories.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </Select>
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="type">Type</Label>
                <Select id="type" name="type" defaultValue={filters.type ?? ""}>
                  <option value="">All</option>
                  {Object.entries(TYPES).map(([key, { label }]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </Select>
              </div>
              <Button type="submit" variant="outline">
                Filter
              </Button>
            </Form>
          ) : null}
          {log.rows.length === 0 ? (
            <p className="m-0 text-sm text-ink-2">
              {filtered ? (
                <>
                  No entries match.{" "}
                  <Link href="/activity" className={link}>
                    Clear filters
                  </Link>
                </>
              ) : (
                "Nothing yet. Writes such as posted reviews and pushed commits will appear here."
              )}
            </p>
          ) : (
            [...days].map(([day, rows]) => (
              <section key={day} aria-label={day}>
                <h2 className="m-0 bw-b-hair pb-1 text-base">{day}</h2>
                <ul className="m-0 list-none p-0">
                  {rows.map((row) => (
                    <Entry key={row.id} row={row} />
                  ))}
                </ul>
              </section>
            ))
          )}
          {filters.page > 1 || log.older ? (
            <nav aria-label="Pages" className="flex gap-3">
              {filters.page > 1 ? (
                <Button asChild variant="outline">
                  <Link
                    href={activityHref({ ...filters, page: filters.page - 1 })}
                  >
                    Newer
                  </Link>
                </Button>
              ) : null}
              {log.older ? (
                <Button asChild variant="outline">
                  <Link
                    href={activityHref({ ...filters, page: filters.page + 1 })}
                  >
                    Older
                  </Link>
                </Button>
              ) : null}
            </nav>
          ) : null}
        </>
      )}
    </main>
  );
}
