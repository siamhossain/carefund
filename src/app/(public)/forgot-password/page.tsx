import { AuthShell } from "../auth-shell";
import { ForgotForm } from "./forgot-form";

/** Public: "Forgot password?" from the sign-in page. */
export default function ForgotPasswordPage() {
  return (
    <AuthShell title="Forgot your password?" description="Enter your email and we'll send you a link to set a new one.">
      <ForgotForm />
    </AuthShell>
  );
}
