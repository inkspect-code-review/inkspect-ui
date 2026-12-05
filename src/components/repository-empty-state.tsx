import { DashboardIcon } from "./dashboard-icon";
import styles from "./repositories-workspace.module.css";

export function RepositoryEmptyState({ emptyBranch = false }: { emptyBranch?: boolean }) {
  return <div className={styles.descriptionEmpty} role="status"><DashboardIcon name="repositories" />
    <h3>{emptyBranch ? "The default branch is empty." : "This repository is empty."}</h3>
    <p>{emptyBranch ? "Add files to the default branch, then reindex to generate a description." : "Add your first commit, then index this repository."}</p>
  </div>;
}
