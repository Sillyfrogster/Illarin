import { SignUp } from "@/components/account/SignUp";
import { uploadCovers } from "@/lib/home";
import { safeInternalReturnPath } from "@/lib/internal-return";

export const metadata = { title: "Create an account" };

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  const { returnTo } = await searchParams;
  return (
    <SignUp
      covers={await uploadCovers()}
      returnTo={safeInternalReturnPath(returnTo)}
    />
  );
}
