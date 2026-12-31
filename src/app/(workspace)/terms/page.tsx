import { PageHeading } from "@/components/Shell";
export default function Terms() {
  return (
    <div className="narrow wide">
      <PageHeading
        title="Terms"
        description="An independent open-source tool, with your account under your control."
      />
      <article className="prose">
        <section>
          <h2>Use of the service</h2>
          <p>
            By using YouTube MCP, you agree to these terms, its privacy policy,
            and the{" "}
            <a href="https://www.youtube.com/t/terms">
              YouTube Terms of Service
            </a>
            . Only authorize accounts you control. Do not use this service for
            spam, harassment, misleading activity, quota circumvention, or other
            violations of Google’s policies.
          </p>
          <h2>Changes to YouTube</h2>
          <p>
            You are responsible for the changes you request through an
            authorized assistant. YouTube operations can partially complete.
            Cancellation stops future steps, and already completed steps stay on
            YouTube.
          </p>
          <h2>Availability</h2>
          <p>
            The private hosted service operates within free service limits. It
            can pause, change, or become unavailable. Google authorization,
            quotas, client permissions, and platform review can restrict
            functionality.
          </p>
          <h2>Open-source software</h2>
          <p>
            The repository is provided under the MIT license, without warranty
            to the extent permitted by law. That license governs the code; these
            terms govern this hosted instance. This project is not affiliated
            with Google, YouTube, OpenAI, or Anthropic.
          </p>
          <h2>Contact</h2>
          <p>
            For support, use{" "}
            <a href="https://github.com/JoshiMinh/youtube-mcp/issues">
              GitHub Issues
            </a>
            . For privacy matters, use the operator contact shown in the{" "}
            <a href="/privacy">privacy policy</a>.
          </p>
        </section>
      </article>
    </div>
  );
}
