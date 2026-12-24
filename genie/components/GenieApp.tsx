"use client";

import { useEffect, useState } from "react";
import type { Profile } from "@/lib/types";
import AuthForm from "./AuthForm";
import ChatScreen from "./ChatScreen";

export default function GenieApp() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => setProfile((data?.profile as Profile) ?? null))
      .catch(() => setProfile(null))
      .finally(() => setChecking(false));
  }, []);

  if (checking) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-slate-400">Loading Genie…</div>;
  }
  return profile ? <ChatScreen profile={profile} onLogout={() => setProfile(null)} /> : <AuthForm onAuthed={setProfile} />;
}
