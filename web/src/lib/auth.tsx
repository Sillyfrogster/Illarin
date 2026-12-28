"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api } from "@/lib/api/client";
import type { Account, AccountLock, SessionState } from "@/lib/api/shapes";
import { signInHref } from "@/lib/sign-in";
import { keepColor } from "@/lib/site-color";

export type SignedInAccount = Account;

type AuthContextValue = {
  account: SignedInAccount | null | undefined;
  writer: boolean;
  identity: OwnIdentity;
  closesAt?: string;
  lock?: AccountLock;
  owner: boolean;
  twoStep: boolean;
  asksAge: boolean;
  refresh: () => Promise<void>;
  setAccount: (account: SignedInAccount | null) => void;
  signOut: () => Promise<void>;
};

export type OwnIdentity = Pick<
  SessionState,
  "displayName" | "avatarUrl" | "siteColor" | "support"
>;

const NO_IDENTITY: OwnIdentity = {};
// a session request that fails says nothing about who is signed in, so it is asked again
const ASK_AGAIN_MS = 5000;

const AuthContext = createContext<AuthContextValue | null>(null);

// the Back button can bring back a whole page kept from before a sign-in or sign-out
function reloadKeptPage(event: PageTransitionEvent) {
  if (event.persisted) window.location.reload();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<SignedInAccount | null | undefined>(
    undefined,
  );
  const [writer, setWriter] = useState(false);
  const [identity, setIdentity] = useState<OwnIdentity>(NO_IDENTITY);
  const [closesAt, setClosesAt] = useState<string>();
  const [lock, setLock] = useState<AccountLock>();
  const [owner, setOwner] = useState(false);
  const [twoStep, setTwoStep] = useState(false);
  const [asksAge, setAsksAge] = useState(false);

  const clear = useCallback(() => {
    setAccount(null);
    setWriter(false);
    setIdentity(NO_IDENTITY);
    keepColor();
    setClosesAt(undefined);
    setLock(undefined);
    setOwner(false);
    setTwoStep(false);
    setAsksAge(false);
  }, []);

  const [unanswered, setUnanswered] = useState(0);
  const refresh = useCallback(async () => {
    try {
      const { data: state, response } = await api<SessionState>(
        "GET",
        "/v1/auth/session",
        { cache: "no-store" },
      );
      if (response.status >= 500) return setUnanswered((before) => before + 1);
      setUnanswered(0);
      if (!state) return clear();
      setAccount(state.user);
      setWriter(state.writer);
      setIdentity({
        displayName: state.displayName,
        avatarUrl: state.avatarUrl,
        siteColor: state.siteColor,
        support: state.support,
      });
      keepColor(state.siteColor);
      setClosesAt(state.closesAt);
      setLock(state.lock);
      setOwner(state.owner);
      setTwoStep(state.twoStep);
      setAsksAge(state.user !== null && state.adult === false);
    } catch {
      setUnanswered((before) => before + 1);
    }
  }, [clear]);

  useEffect(() => {
    if (!unanswered) return;
    const again = setTimeout(() => void refresh(), ASK_AGAIN_MS);
    return () => clearTimeout(again);
  }, [refresh, unanswered]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    window.addEventListener("pageshow", reloadKeptPage);
    return () => window.removeEventListener("pageshow", reloadKeptPage);
  }, []);

  const signOut = useCallback(async () => {
    const { response } = await api<void>("POST", "/v1/auth/sign-out");
    if (!response.ok) throw new Error("You're still signed in");
    window.location.assign("/");
  }, []);

  const value = useMemo(
    () => ({
      account,
      asksAge,
      closesAt,
      identity,
      lock,
      owner,
      refresh,
      setAccount,
      signOut,
      twoStep,
      writer,
    }),
    [
      account,
      asksAge,
      closesAt,
      identity,
      lock,
      owner,
      refresh,
      signOut,
      twoStep,
      writer,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}

// useOwnAccount leaves for the sign-in page when a kept page outlives the sign-in it was made for
export function useOwnAccount(first: SignedInAccount) {
  const { account } = useAuth();
  const gone = account === null;
  useEffect(() => {
    if (gone) window.location.replace(signInHref(window.location.pathname));
  }, [gone]);
  return gone ? null : (account ?? first);
}
