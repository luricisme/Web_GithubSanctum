import { NavLinks } from "./NavLinks";
import { ThemeToggle } from "./ThemeToggle";

// The slim bar at the top of every page (feature 008): the product mark and name, Inbox and Setup,
// and the theme switch. It is not sticky, so it scrolls away and the review screen keeps its height.
export function AppNav() {
  return (
    <header className="h-(--nav-h) bw-b-hair border-b-rule bg-paper">
      <div className="mx-auto flex h-full max-w-(--container) items-center gap-4 px-4 sm:px-6">
        <p className="m-0 flex items-center gap-2 text-base font-medium text-ink">
          {/* The three source marks of the review screen: AI diamond, GitHub square, mine circle. */}
          <span
            data-app-mark=""
            aria-hidden="true"
            className="flex items-center gap-1"
          >
            <span className="size-3 bg-pastel-sky [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]" />
            <span className="size-3 rounded-control bg-pastel-grey" />
            <span className="size-3 rounded-pill bg-pastel-lilac" />
          </span>
          <span className="sr-only sm:not-sr-only">GithubSanctum</span>
        </p>
        <nav aria-label="Main" className="min-w-0">
          <NavLinks />
        </nav>
        <div className="ml-auto">
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
