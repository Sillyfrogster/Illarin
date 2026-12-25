import type { SignedInAccount } from "@/lib/auth";

const UPLOAD_RETURN = encodeURIComponent("/upload");

export type Destination = { label: string; href: string };

export const BROWSE: Destination = { label: "Browse", href: "/browse" };

// a work's own page has the Publish button; the upload page asks for sign-in after the press
export const UPLOAD: Destination = { label: "Upload", href: "/upload" };

export type AccountDestination = Destination & {
  id: "settings" | "posts" | "staff" | "verify";
};

export function accountDestinations(
  account: SignedInAccount,
  writer: boolean,
): AccountDestination[] {
  const staff = account.role === "admin" || account.role === "moderator";
  return [
    ...(account.emailVerified
      ? []
      : [
          {
            id: "verify" as const,
            label: "Verify your email",
            href: `/verify-email?returnTo=${UPLOAD_RETURN}`,
          },
        ]),
    ...(writer
      ? [{ id: "posts" as const, label: "Your posts", href: "/posts" }]
      : []),
    { id: "settings", label: "Settings", href: "/settings" },
    ...(staff
      ? [{ id: "staff" as const, label: "Staff", href: "/staff" }]
      : []),
  ];
}

export function isCurrentPage(pathname: string, href: string) {
  const [path] = href.split("?");
  return pathname === path || pathname.startsWith(`${path}/`);
}
