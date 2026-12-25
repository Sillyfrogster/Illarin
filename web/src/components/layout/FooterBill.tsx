"use client";

import { useInView } from "framer-motion";
import Link from "next/link";
import { useRef } from "react";
import { SupportButterfly } from "@/components/support/SupportButterfly";

export function FooterBill({ month, share }: { month: string; share: number }) {
  const link = useRef<HTMLAnchorElement>(null);
  const seen = useInView(link, { once: true });
  return (
    <Link
      className="footer-bill group flex w-fit items-center gap-4 rounded-art text-ink"
      data-seen={seen}
      href="/support"
      ref={link}
    >
      <SupportButterfly className="w-20 shrink-0 sm:w-24" fill={share} />
      <span className="leading-snug">
        <span className="block text-section font-medium tracking-[-0.01em]">
          {month} is {share}% paid for
        </span>
        <span className="mt-0.5 block text-ui text-mute group-hover:text-accent">
          See the bill
        </span>
      </span>
    </Link>
  );
}
