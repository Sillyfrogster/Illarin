import { VerifyEmail } from "@/components/account/VerifyEmail";
import { safeInternalReturnPath } from "@/lib/internal-return";
import { uploadCovers } from "@/lib/popular-works";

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
