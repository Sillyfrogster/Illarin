import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteProviders } from "@/app/(site)/site-providers";
import { StaffShell } from "@/components/staff/Shell";

export const metadata: Metadata = {
  title: "Staff",
  robots: { index: false, follow: false },
};

export default function StaffLayout({ children }: { children: ReactNode }) {
  return (
    <SiteProviders>
      <StaffShell>{children}</StaffShell>
    </SiteProviders>
  );
}
