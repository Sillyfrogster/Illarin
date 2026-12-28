"use client";

import { Flag, Link2, MoreHorizontal, Paintbrush } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import { PageFrame } from "@/components/work-page/PageFrame";
import { type Built, usePage } from "@/components/work-page/page-context";
import {
  type ProfilePictureKind,
  recommendWork,
  removeProfilePicture,
  removeRecommendation,
  saveFeaturedWorks,
  saveProfile,
  saveProfilePicture,
} from "@/lib/api/profile";
import type {
  BrowseFilters,
  BrowsePage,
  DeletedWork,
  Profile,
} from "@/lib/api/query";
import type { Answer } from "@/lib/api/request";
import type { DeletedSetup, SaveProfileRequest } from "@/lib/api/shapes";
import { useAuth } from "@/lib/auth";
import type { Tone } from "@/lib/dress";
import { FIRST, type PageTheme } from "@/lib/page-theme";
import type { PageView } from "@/lib/page-view";
import type { ShownWork } from "@/lib/profile-shown";
import type { SetupCardView } from "@/lib/setups";
import type { FrameView, Picture } from "@/lib/work-view";
import { FollowButton } from "./FollowButton";
import { Opening } from "./Opening";
import {
  type ProfilePage,
  ProfileProvider,
  useProfile,
} from "./profile-context";
import { Recommended } from "./Recommended";
import { ReportProfile } from "./ReportProfile";
import { RestrictedControl } from "./RestrictedControl";
import { Setups } from "./Setups";
import { Works } from "./Works";

const panel = () => import("./Panel");
const Choices = dynamic(() => panel().then((all) => all.Choices));
const Details = dynamic(() => panel().then((all) => all.Details));
const Layouts = dynamic(() => panel().then((all) => all.Layouts));

const wordsOf = (profile: Profile): SaveProfileRequest => ({
  biography: profile.biography,
  contactEmail: profile.contactEmail,
  displayName: profile.displayName,
  links: profile.links,
  reviews: profile.reviews,
  status: profile.status,
});

// a creator with little to say gets their name across the page instead of a near-empty card
const firstLayout = (profile: Profile) =>
  profile.biography.trim() ||
  profile.links.length ||
  profile.recommendations.length
    ? "sidebar"
    : "banner";

export function ProfileFrame({
  address,
  all,
  deleted,
  deletedSetups,
  filters,
  first,
  initial,
  lookCovers,
  setups,
  showcase,
  start,
  tones,
}: {
  address: string;
  all: BrowsePage | null;
  deleted: DeletedWork[];
  deletedSetups: DeletedSetup[];
  filters: BrowseFilters;
  first: BrowsePage | null;
  initial: Profile;
  lookCovers: Picture[];
  setups: SetupCardView[];
  showcase: ShownWork[];
  start: PageTheme | null;
  tones: Tone[];
}) {
  const router = useRouter();
  const { refresh } = useAuth();
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState<Partial<SaveProfileRequest>>({});
  const [busy, setBusy] = useState<ProfilePage["busy"]>();
  const [failed, setFailed] = useState({ field: "", words: "" });
  useEffect(() => setSaved(initial), [initial]);

  const profile = useMemo(() => ({ ...saved, ...draft }), [draft, saved]);
  const narrowed = Boolean(filters.type || filters.q);
  const name = profile.displayName.trim() || profile.handle;

  function hear(answer: Answer<Profile>): boolean {
    if (!answer.value) {
      setFailed({
        field: answer.refusal?.field ?? "",
        words: answer.error ?? "Illarin could not save that. Try again.",
      });
      return false;
    }
    setFailed({ field: "", words: "" });
    setSaved(answer.value);
    return true;
  }

  async function act(
    kind: NonNullable<ProfilePage["busy"]>,
    ask: Promise<Answer<Profile>>,
  ) {
    setBusy(kind);
    const done = hear(await ask);
    setBusy(undefined);
    if (done) router.refresh();
    if (kind === "avatar") void refresh();
  }

  async function save(look: PageTheme, changed: boolean): Promise<boolean> {
    if (!changed && !Object.keys(draft).length) return true;
    const words = { ...wordsOf(saved), ...draft };
    const links = words.links.filter((one) => one.address || one.label);
    const reviews = Object.fromEntries(
      saved.recommendations.map(({ id }) => [id, words.reviews[id] ?? ""]),
    );
    const done = hear(await saveProfile({ ...words, links, look, reviews }));
    if (done) {
      setDraft({});
      router.refresh();
    }
    return done;
  }

  const page: ProfilePage = {
    address,
    all,
    busy,
    deleted,
    deletedSetups,
    draft: wordsOf(profile),
    failed,
    feature: (ids) => void act("featured", saveFeaturedWorks(ids)),
    filters,
    first,
    narrowed,
    picture: (kind: ProfilePictureKind, file) =>
      void act(
        kind,
        file ? saveProfilePicture(kind, file) : removeProfilePicture(kind),
      ),
    profile,
    recommend: (id, on) =>
      void act(
        "recommended",
        on ? recommendWork(id) : removeRecommendation(id),
      ),
    setProfile: setSaved,
    setups,
    showcase,
    updated: useMemo(
      () =>
        Object.fromEntries(
          [...saved.recentVersions]
            .reverse()
            .map((one) => [one.workId, one.recordedAt]),
        ),
      [saved.recentVersions],
    ),
    write: (part) => setDraft((now) => ({ ...now, ...part })),
  };

  const view = useMemo((): FrameView => {
    const own = (["avatar", "banner"] as const).flatMap((kind) => {
      const one = profile[kind];
      return one && !profile.restricted
        ? [
            {
              ...one,
              id: kind,
              moving: one.movingUrl,
              thumb: one.url,
              expression: false,
            },
          ]
        : [];
    });
    const covers = showcase.flatMap(({ cover, id, isNsfw }) =>
      cover && !isNsfw
        ? [{ ...cover, id, thumb: cover.url, expression: false }]
        : [],
    );
    return {
      id: `profile-${profile.id}`,
      name,
      type: "profile",
      blurb: "",
      creator: profile.handle,
      adult: false,
      preference: all?.nsfwPreference ?? "blurred",
      pictures: [...own, ...covers, ...lookCovers],
      lines: [],
      parts: [],
      tags: [],
      downloads: 0,
      tones,
    };
  }, [all?.nsfwPreference, lookCovers, name, profile, showcase, tones]);

  const content = useMemo(
    (): PageView => ({
      short: name,
      called: { one: "work", many: "works" },
      premise: "",
      lines: [],
      lore: [],
      captions: {},
      notes: "",
    }),
    [name],
  );

  const listed =
    narrowed ||
    profile.works > showcase.length ||
    Boolean(
      all?.items.some((one) => one.ownerState && one.ownerState !== "draft"),
    );
  const recommends = profile.recommendations.length > 0 && !profile.restricted;
  const gathers =
    setups.length > 0 ||
    (profile.isOwner && !profile.restricted && profile.works > 0);
  const built = useMemo(
    (): Built[] => [
      ...(listed ? [{ id: "works", label: "Works", Draw: Works }] : []),
      ...(gathers ? [{ id: "setups", label: "Setups", Draw: Setups }] : []),
      ...(recommends
        ? [
            {
              id: "recommended",
              label: "Recommends",
              Draw: Recommended,
              last: true,
            },
          ]
        : []),
    ],
    [gathers, listed, recommends],
  );
  const usual: PageTheme = { ...FIRST, layout: firstLayout(initial) };

  return (
    <ProfileProvider value={page}>
      <PageFrame
        actions={<Actions />}
        built={built}
        content={content}
        creator={null}
        Details={Details}
        end={
          <RestrictedControl
            handle={profile.handle}
            restricted={profile.restricted}
          />
        }
        face={profile.restricted ? null : (profile.avatar?.url ?? null)}
        facts={[]}
        inBar={<BarAction />}
        key={profile.restricted ? "restricted" : "open"}
        Layouts={Layouts}
        LeadOptions={Choices}
        more={null}
        onDone={initial.isOwner ? save : undefined}
        Opening={Opening}
        parts={{ title: "", all: [] }}
        start={start ?? usual}
        unsaved={Object.keys(draft).length > 0}
        usual={usual}
        view={view}
      />
    </ProfileProvider>
  );
}

function Follow() {
  const { profile, setProfile } = useProfile();
  return (
    <FollowButton
      following={profile.following ?? false}
      handle={profile.handle}
      onChange={(following, followers) =>
        setProfile((now) => ({ ...now, followers, following }))
      }
    />
  );
}

function Actions() {
  const { address, profile } = useProfile();
  return (
    <div className="flex gap-1" data-get="">
      {profile.isOwner ? (
        <Customize className="px-3 font-semibold" />
      ) : (
        <Follow />
      )}
      {profile.isOwner ? (
        <CopyButton label="Copy this profile's address" text={address} />
      ) : (
        <Others />
      )}
    </div>
  );
}

// the server refuses every edit until the owner's email is verified
function Customize({ className }: { className?: string }) {
  const { account } = useAuth();
  const { profile } = useProfile();
  const { edit, editing } = usePage();
  if (profile.restricted) return null;
  if (account && !account.emailVerified)
    return (
      <Button
        render={
          <Link
            href={`/verify-email?returnTo=${encodeURIComponent(`/@${profile.handle}`)}`}
          />
        }
        className={className}
        variant="primary"
      >
        Verify email
      </Button>
    );
  return (
    <Button
      className={className}
      disabled={editing}
      onClick={() => edit(true)}
      variant="primary"
    >
      <Paintbrush aria-hidden="true" /> Customize
    </Button>
  );
}

function Others() {
  const { address, profile } = useProfile();
  const [reporting, setReporting] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button aria-label="More" size="icon" variant="ghost" />}
        >
          <MoreHorizontal aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onClick={() => {
              void navigator.clipboard
                .writeText(address)
                .then(() => toast.success("Link copied"))
                .catch(() => toast.error(`Could not copy. ${address}`));
            }}
          >
            <Link2 aria-hidden="true" /> Copy link
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setReporting(true)}>
            <Flag aria-hidden="true" /> Report @{profile.handle}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ReportProfile onOpenChange={setReporting} open={reporting} />
    </>
  );
}

function BarAction() {
  const { profile } = useProfile();
  return profile.isOwner ? <Customize /> : <Follow />;
}
