"use client";

import { useQuery } from "@tanstack/react-query";
import { useInView } from "framer-motion";
import Link from "next/link";
import { useRef } from "react";
import { SupportButterfly } from "@/components/support/SupportButterfly";
import { fetchBill, monthOf, sharePaid } from "@/lib/support";

export function FooterBill() {
  const link = useRef<HTMLAnchorElement>(null);
  const near = useInView(link, { margin: "600px", once: true });
  const seen = useInView(link, { once: true });
  const { data: bill } = useQuery({
    enabled: near,
    queryFn: fetchBill,
    queryKey: ["support", "bill"],
    staleTime: 300_000,
  });
  const share = bill ? sharePaid(bill) : 0;
  return (
    <Link
      className="footer-bill group flex w-fit items-center gap-4 rounded-art text-ink"
      data-seen={seen && Boolean(bill)}
      href="/support"
      ref={link}
    >
      <SupportButterfly className="w-20 shrink-0 sm:w-24" fill={share} />
      <span className="leading-snug">
        <span className="block text-section font-medium tracking-[-0.01em]">
          {bill
            ? `${monthOf(bill)} is ${share}% paid for`
            : "What Illarin costs"}
        </span>
        <span className="mt-0.5 block text-ui text-mute group-hover:text-accent">
          See the bill
        </span>
      </span>
    </Link>
  );
}
