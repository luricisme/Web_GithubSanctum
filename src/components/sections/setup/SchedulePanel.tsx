import type { SchedulePage } from "@/lib/settings/schedule-page";
import { NotificationControls } from "./NotificationControls";
import { ScheduleForm } from "./ScheduleForm";
import { SignInControls } from "./SignInControls";

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 bw-b-hair py-2 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="text-sm font-bold">{term}</dt>
      <dd className="m-0 text-sm text-ink-2">{children}</dd>
    </div>
  );
}

// Fetch time, notification, the last fetch and the service state (contracts/setup-page.md,
// Schedule). The start-at-sign-in switches are added by the sign-in story.
export function SchedulePanel({ page }: { page: SchedulePage }) {
  const { lastFetch, service } = page;
  return (
    <section aria-labelledby="schedule-title" className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 id="schedule-title" className="m-0 text-2xl font-bold">
          Schedule
        </h1>
        <p className="m-0 text-sm text-ink-2">
          The app fetches your pull requests once a day, so the inbox is ready
          when you start. If the computer was off or asleep at that time, it
          fetches once when it is back.
        </p>
      </header>

      <div className="flex flex-col gap-2">
        <h2 className="m-0 text-lg font-bold">Daily fetch</h2>
        <ScheduleForm
          fetchTime={page.fetchTime}
          nextFetchLabel={page.nextFetchLabel}
        />
      </div>

      <div className="flex flex-col gap-2">
        <h2 className="m-0 text-lg font-bold">Notification</h2>
        <NotificationControls
          enabled={page.notifications}
          disabledReason={
            page.notificationsAvailability.available
              ? null
              : page.notificationsAvailability.reason
          }
        />
      </div>

      <div className="flex flex-col gap-2">
        <h2 className="m-0 text-lg font-bold">Start at sign-in</h2>
        <SignInControls signIn={page.signIn} />
      </div>

      <div className="flex flex-col gap-2">
        <h2 className="m-0 text-lg font-bold">Status</h2>
        <dl className="m-0 bw-t-hair border-rule">
          <Row term="Last fetch">
            {lastFetch ? (
              <>
                <span className="font-medium text-ink">
                  {lastFetch.outcome}
                </span>{" "}
                on {lastFetch.whenLabel} ({lastFetch.triggerLabel}).
                {lastFetch.sentence ? <> {lastFetch.sentence}</> : null}
                {lastFetch.notificationLabel ? (
                  <> {lastFetch.notificationLabel}.</>
                ) : null}
              </>
            ) : (
              "No fetch has run yet."
            )}
          </Row>
          <Row term="Service">
            {service.disabledReason ??
              `The app is running in the background, since ${service.runningSince}.`}
          </Row>
          <Row term="Database">Reachable (this page could read it).</Row>
        </dl>
      </div>
    </section>
  );
}
