"use client";

import { useEffect, useState } from "react";
import type { Profile } from "@/lib/types";
import AuthForm from "./AuthForm";
import ChatScreen from "./ChatScreen";
import GenieAvatar from "./GenieAvatar";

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
    return (
      <div role="status" className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#FEF8EC] text-sm text-slate-600">
        <GenieAvatar size={56} className="animate-pulse" />
        Loading Genie…
      </div>
    );
  }
  return profile ? <ChatScreen profile={profile} onLogout={() => setProfile(null)} onProfileChange={setProfile} /> : <AuthForm onAuthed={setProfile} />;
}
