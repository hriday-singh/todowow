"use client";

import { useEffect, useState } from "react";
import type { InboxScope } from "@todowow/shared";
import { EmptyState } from "@/components/ds/EmptyState";
import { SignInForm } from "@/components/ds/SignInForm";
import { Workspace } from "@/components/Workspace";
import { inboxRemote, InboxRemoteError } from "@/lib/inbox-remote";

async function authenticate(action: string, body: object) {
  const response = await fetch("/api/auth/" + action, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!response || response.status >= 500) throw new Error("Could not reach TodoWow. Try again.");
  if (response.status === 429) throw new Error("Too many attempts. Try again in a minute.");
  if (!response.ok) throw new Error(action === "accept-invite"
    ? "Check the invited email and password length, or request a new invitation."
    : "Could not sign in. Check your email and password.");
}

const channelName = "todowow:session";
function notifyTabs() {
  const channel = new BroadcastChannel(channelName);
  channel.postMessage("changed");
  channel.close();
}

export default function HomePage() {
  const [session, setSession] = useState<InboxScope | "loading" | "error" | "signed-out">("loading");
  const [invite, setInvite] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const channel = new BroadcastChannel(channelName);
    channel.onmessage = () => {
      setSession("loading");
      setAttempt(value => value + 1);
    };
    const readInvitation = () => setInvite(new URLSearchParams(location.hash.slice(1)).get("invite") ?? "");
    window.addEventListener("hashchange", readInvitation);
    inboxRemote.scope().then(scope => {
      if (active) {
        readInvitation();
        setSession(scope);
      }
    }).catch(error => {
      if (!active) return;
      if (error instanceof InboxRemoteError && error.kind === "auth") {
        readInvitation();
        setSession("signed-out");
      } else setSession("error");
    });
    return () => {
      active = false;
      channel.close();
      window.removeEventListener("hashchange", readInvitation);
    };
  }, [attempt]);

  if (typeof session === "object") {
    return <Workspace key={JSON.stringify(session)} scope={session}
      onSignedOut={() => setSession("signed-out")}
      signOut={async () => {
        await authenticate("sign-out", {});
        setSession("signed-out");
        notifyTabs();
      }} />;
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-sidebar px-4 py-8">
      {session === "loading" && <p role="status" className="text-sm text-muted-foreground">Opening TodoWow…</p>}
      {session === "error" && (
        <EmptyState variant="sync-error" title="Could not open TodoWow"
          description="Reconnect to check your account. Your local changes are still on this device."
          actionLabel="Try again" isRetry onAction={() => { setSession("loading"); setAttempt(value => value + 1); }} />
      )}
      {session === "signed-out" && (
        <SignInForm key={invite} acceptingInvite={!!invite} onSignIn={async (email, password) => {
          await authenticate(invite ? "accept-invite" : "sign-in", { email, password, invite });
          if (invite) {
            history.replaceState(null, "", location.pathname);
            setInvite("");
          }
          notifyTabs();
          setSession("loading");
          setAttempt(value => value + 1);
        }} />
      )}
    </main>
  );
}
