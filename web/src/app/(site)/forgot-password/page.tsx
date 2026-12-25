import { ForgotPassword } from "@/components/account/ForgotPassword";
import { uploadCovers } from "@/lib/popular-works";

export const metadata = { title: "Reset your password" };

export default async function ForgotPasswordPage() {
  return <ForgotPassword covers={await uploadCovers()} />;
}
