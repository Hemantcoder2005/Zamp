import { Suspense } from "react";
import { LoginScreen } from "../../components/auth/login-screen";
export const dynamic = "force-dynamic";
export default function LoginPage() {
  const showDemoCredentials =
    (process.env.DEMO_EMAIL || "demo@demo.com") === "demo@demo.com" &&
    (process.env.DEMO_PASSWORD || "demo123") === "demo123";
  return (
    <Suspense>
      <LoginScreen showDemoCredentials={showDemoCredentials} />
    </Suspense>
  );
}
