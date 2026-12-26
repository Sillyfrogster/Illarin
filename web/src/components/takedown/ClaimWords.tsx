import type { BrowseType } from "@/lib/api/query";
import { type Claim, withoutScheme } from "@/lib/takedowns";
import { TYPE_LABELS } from "@/lib/work-types";

export function ClaimWords({
  claim,
  type,
}: {
  claim: Claim;
  type: BrowseType;
}) {
  return (
    <div className="text-ui text-ink">
      <p>
        {claim.claimant} says this {TYPE_LABELS[type].toLowerCase()} uses their
        work:
      </p>
      <blockquote className="mt-2 border-l-2 border-ink/25 pl-3 whitespace-pre-line wrap-anywhere">
        {claim.what}
        {claim.whatLink ? (
          <a
            className="mt-1 block truncate text-accent underline-offset-4 hover:underline"
            href={claim.whatLink}
            rel="noopener noreferrer nofollow"
            target="_blank"
          >
            {withoutScheme(claim.whatLink)}
          </a>
        ) : null}
      </blockquote>
    </div>
  );
}
