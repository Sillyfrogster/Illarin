import { SignIn } from "@/components/account/SignIn";
import { safeInternalReturnPath } from "@/lib/internal-return";
import { uploadCovers } from "@/lib/popular-works";
import { readSignInReason } from "@/lib/sign-in";

const DISCORD_ERRORS: Record<string, string> = {
  barred:
    "Staff closed the account that used this Discord or its email. You can't make another one with it.",
  cancelled: "You left Discord before signing in.",
  "email-conflict":
    "Another account already uses your Discord email. Sign in with email, then connect Discord in Settings.",
  failed: "Discord didn't sign you in. Try again.",
};

export const metadata = { title: "Sign in" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  return (
    <SignIn
      closed={query.closed !== undefined}
      code={query.step === "code"}
      covers={await uploadCovers()}
      discordTrouble={DISCORD_ERRORS[String(query.discord)]}
      reason={readSignInReason(query.to)}
      returnTo={safeInternalReturnPath(query.returnTo)}
    />
  );
}
