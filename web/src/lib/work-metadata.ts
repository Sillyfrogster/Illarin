import type { Metadata } from "next";
import type { WorkDetail } from "./api/query";
import { pictureAt, sharedMetadata } from "./link-address";
import { premiseOf } from "./page-view";
import { profileAddress, siteAddress } from "./site-address";
import { structuredData } from "./structured-data";
import { workDisplayName } from "./work-name";
import { TYPE_LABELS } from "./work-types";
import { workHref } from "./work-url";
import { shortName } from "./work-view";

export function workMetadata(work: WorkDetail): Metadata {
  if (work.lifecycle === "draft") {
    return { title: "Draft", robots: { index: false, follow: false } };
  }
  const { blurb, creator, id, type } = work;
  const name = workDisplayName(work.name);
  const said = work.isNsfw ? blurb : premiseOf(work, shortName(name));
  const cover = work.media.find((one) => one.isCover)?.detailUrl;
  return {
    ...sharedMetadata({
      description: said || `${TYPE_LABELS[type]} by ${creator}, on Illarin.`,
      picture: pictureAt(`/a/${id}`, [name, blurb, cover]),
      title: `${name} · ${TYPE_LABELS[type]} by ${creator}`,
      type: "article",
      url: workHref(id, work.name),
    }),
    ...(work.visibility === "unlisted" ? { robots: { index: false } } : {}),
    ...(work.isNsfw ? { other: { rating: "adult" } } : {}),
  };
}

// search results crop to a square, which would cut the lettering in the link picture
export function workStructuredData(work: WorkDetail): string | undefined {
  const cover = work.media.find((one) => one.isCover);
  if (!cover || work.lifecycle === "draft") return;
  return structuredData({
    "@type": "WebPage",
    name: workDisplayName(work.name),
    url: siteAddress(workHref(work.id, work.name)),
    primaryImageOfPage: {
      "@type": "ImageObject",
      url: siteAddress(cover.detailUrl),
      width: cover.width,
      height: cover.height,
    },
    author: {
      "@type": "Person",
      name: work.creator,
      url: profileAddress(work.creator),
    },
  });
}
