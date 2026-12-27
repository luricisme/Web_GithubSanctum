import type { RepositoriesPage } from "@/lib/settings/repositories";
import { RepoPicker } from "./RepoPicker";
import { ReposFolderForm } from "./ReposFolderForm";
import { ScopeControls } from "./ScopeControls";

export function RepositoriesPanel({ page }: { page: RepositoriesPage }) {
  return (
    <section
      aria-labelledby="repositories-title"
      className="flex flex-col gap-6"
    >
      <header className="flex flex-col gap-1">
        <h1 id="repositories-title" className="m-0 text-2xl font-bold">
          Repositories
        </h1>
        <p className="m-0 text-sm text-ink-2">
          Choose which repositories appear in your inbox. A change shows in the
          inbox straight away; nothing is fetched again.
        </p>
      </header>
      <ScopeControls
        mode={page.settings.repoScope}
        keepReviewed={page.settings.keepReviewed}
        alsoResolve={page.settings.alsoResolveDefault}
      />
      <div className="flex flex-col gap-2">
        <h2 className="m-0 text-lg font-bold">Repository list</h2>
        <RepoPicker
          groups={page.groups}
          rules={page.rules}
          mode={page.settings.repoScope}
          listedAt={page.listedAt}
          linkedIssues={page.linkedIssues}
          quickChecks={page.quickChecks}
        />
      </div>
      <div className="flex flex-col gap-2">
        <h2 className="m-0 text-lg font-bold">Repos folder</h2>
        <ReposFolderForm saved={page.settings.reposFolder} />
      </div>
    </section>
  );
}
