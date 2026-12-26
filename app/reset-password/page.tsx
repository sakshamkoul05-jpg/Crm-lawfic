import { AuthFrame, ResetPasswordForm } from "@/components/auth-forms";

export const metadata = { title: "Set new password" };

export default function ResetPasswordPage() {
  return (
    <AuthFrame title="Choose a new password" sub="Use at least 8 characters. You will stay signed in on this device.">
      <ResetPasswordForm />
    </AuthFrame>
  );
}
