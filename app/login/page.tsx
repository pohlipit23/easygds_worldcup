import { LoginForm } from "@/components/LoginForm";
import { hasKnockoutFixtures } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return <LoginForm hasKnockoutFixtures={hasKnockoutFixtures()} />;
}
