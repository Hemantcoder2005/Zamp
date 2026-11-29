import { WorkspaceProvider } from "../../components/layout/workspace-provider";
import { AppShell } from "../../components/layout/app-shell";
export default function Layout({ children }) {
  return (
    <WorkspaceProvider>
      <AppShell>{children}</AppShell>
    </WorkspaceProvider>
  );
}
