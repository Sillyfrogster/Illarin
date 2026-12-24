import { VerifyEmail } from "@/components/account/VerifyEmail";
import { uploadCovers } from "@/lib/home";
import { safeInternalReturnPath } from "@/lib/internal-return";

export const metadata = { title: "Verify your email" };

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[]; token?: string }>;
}) {
  const { returnTo, token } = await searchParams;
  return (
    <VerifyEmail
      covers={await uploadCovers()}
      returnTo={safeInternalReturnPath(returnTo)}
      token={token}
    />
  );
}
