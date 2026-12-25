import { NewPassword } from "@/components/account/NewPassword";
import { uploadCovers } from "@/lib/popular-works";

export const metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return <NewPassword covers={await uploadCovers()} token={token} />;
}
