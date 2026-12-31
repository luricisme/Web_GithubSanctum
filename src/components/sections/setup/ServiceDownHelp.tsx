import { isDesktop } from "@/lib/desktop/bridge";

// Shown on the Schedule section when the database cannot be read, which is also where the inbox's
// "service not running" state sends people. It names what is missing and how to start it, and never
// shows a connection string or an error text.
export function ServiceDownHelp({
  title = "Schedule",
  subject = "the schedule",
}: {
  title?: string;
  subject?: string;
}) {
  return (
    <section
      aria-labelledby="service-down-title"
      className="flex flex-col gap-4"
    >
      <header className="flex flex-col gap-1">
        <h1 id="service-down-title" className="m-0 text-2xl font-bold">
          {title}
        </h1>
        <p className="m-0 text-sm text-ink">
          The local database is not running, so {subject} cannot be read.
        </p>
      </header>
      {isDesktop() ? (
        <p className="m-0 text-sm text-ink-2">
          Quit GithubSanctum, then open it again: it starts its database itself.
          Your data is kept.
        </p>
      ) : (
        <StartSteps />
      )}
    </section>
  );
}

function StartSteps() {
  return (
    <ol className="m-0 flex list-decimal flex-col gap-2 pl-5 text-sm text-ink-2">
      <li>
        Open a terminal in the project folder and run <code>npm run db:up</code>
        . This needs Podman to be running.
      </li>
      <li>
        Check that the <code>.env</code> file in the project folder has a{" "}
        <code>DATABASE_URL</code> line (copy it from <code>.env.example</code>{" "}
        if it is missing).
      </li>
      <li>
        Run <code>npm run db:migrate</code> once, then reload this page.
      </li>
    </ol>
  );
}
