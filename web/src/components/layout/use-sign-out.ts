"use client";

import { useState } from "react";
import { useAuth } from "@/lib/auth";

export const SIGN_OUT_FAILURE =
  "You're still signed in. Check your connection and try again.";

// signing out loads the home page afresh, so nothing of the account stays on screen
export function useSignOut() {
  const { signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [failed, setFailed] = useState(false);

  async function run() {
    setSigningOut(true);
    setFailed(false);
    try {
      await signOut();
    } catch {
      setFailed(true);
      setSigningOut(false);
    }
  }

  return { signingOut, failed, signOut: () => void run() };
}
