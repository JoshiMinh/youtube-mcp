import { PageHeading } from "@/components/Shell";
import { AuthForm } from "@/components/AuthForm";
import { SetupNotice } from "@/components/SetupNotice";
import { configured } from "@/server/config";
export const dynamic = "force-dynamic";
export default function SignIn() {
  return (
    <>
      <PageHeading
        eyebrow="WELCOME TO THE PILOT"
        title="Your account. Your connection."
        description="Sign in with your invited Google account to get started."
      />
      {!configured() && <SetupNotice />}
      <section className="panel padded narrow">
        <h2>A secure place for your YouTube.</h2>
        <p className="muted">
          Google sign-in identifies your account. Connecting YouTube and
          granting its permissions is a separate step.
        </p>
        <AuthForm enabled={configured()} />
        <p className="small muted">
          Access is limited to invited pilot users. We never ask for your Google
          password.
        </p>
      </section>
    </>
  );
}
