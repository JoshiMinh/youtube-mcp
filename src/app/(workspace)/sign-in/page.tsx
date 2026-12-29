import { AuthForm } from "@/components/AuthForm";
import { SetupNotice } from "@/components/SetupNotice";
import { configured } from "@/server/config";
export const dynamic = "force-dynamic";
export default function SignIn() {
  return (
    <div className="narrow">
      {!configured() && <SetupNotice />}
      <section className="panel panel-body">
        <h1>Sign in</h1>
        <p className="muted">
          Google sign-in identifies your account. Connecting YouTube and granting
          its permissions is a separate step.
        </p>
        <AuthForm enabled={configured()} />
        <p className="small muted">
          Access is limited to invited pilot users. We never ask for your Google
          password.
        </p>
      </section>
    </div>
  );
}
