import { AuthFrame, ForgotPasswordForm } from "@/components/auth-forms";

export const metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <AuthFrame title="Reset your password" sub="Enter your team email and we will send a secure reset link.">
      <ForgotPasswordForm />
    </AuthFrame>
  );
}
