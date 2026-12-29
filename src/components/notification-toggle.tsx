"use client";

import { Bell, BellOff, BellRing } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { disablePushAction, enablePushAction } from "@/server/actions/push";

type State = "loading" | "hidden" | "off" | "on" | "blocked" | "working";

function keyBytes(base64url: string) {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

async function registration() {
  return navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

const TEXT = {
  donor: { title: "Get reminders on this phone", body: "We'll tell you when a donation is due and when your payment is received." },
  admin: { title: "Get notifications on this phone", body: "We'll tell you when a new donor is ready to approve and when a donor confirms a payment." },
};

/**
 * "Turn on notifications" card on the donor home and the admin dashboard. Registers the service worker, asks for
 * permission only when the user taps Turn on, and saves the device on the server.
 * `preview` (an admin viewing as a donor) shows the card without touching the admin's own device.
 * Hidden where push can't work (old browsers; iPhone Safari before "Add to Home Screen").
 */
export function NotificationToggle({ publicKey, audience = "donor", preview = false }: {
  publicKey: string; audience?: keyof typeof TEXT; preview?: boolean;
}) {
  const [state, setState] = useState<State>("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (!supported) return setState("hidden");
      if (preview) return setState("off");
      try {
        const reg = await registration();
        const sub = await reg.pushManager.getSubscription();
        if (cancelled) return;
        if (Notification.permission === "denied") return setState("blocked");
        if (sub && Notification.permission === "granted") {
          setState("on");
          // Keep the server in sync (e.g. after the database was reset or the key rotated).
          void enablePushAction(sub.toJSON()).catch(() => {});
          return;
        }
        setState("off");
      } catch {
        if (!cancelled) setState("hidden");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [preview]);

  const turnOn = async () => {
    setError(null);
    setState("working");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setState(permission === "denied" ? "blocked" : "off");
      const reg = await registration();
      const sub = (await reg.pushManager.getSubscription())
        ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
      const res = await enablePushAction(sub.toJSON());
      if (!res?.ok) throw new Error(res?.message);
      setState("on");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Couldn't turn on notifications. Please try again.");
      setState("off");
    }
  };

  const turnOff = async () => {
    setState("working");
    try {
      const sub = await (await registration()).pushManager.getSubscription();
      if (sub) {
        await disablePushAction(sub.endpoint);
        await sub.unsubscribe();
      }
    } finally {
      setState("off");
    }
  };

  if (state === "loading" || state === "hidden") return null;

  if (state === "on") {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <BellRing className="size-4 text-teal-300" />
        <span>Notifications are on for this phone.</span>
        <button type="button" onClick={turnOff} className="ml-auto text-xs font-medium underline-offset-4 hover:text-foreground hover:underline">
          Turn off
        </button>
      </div>
    );
  }

  if (state === "blocked") {
    return (
      <div className="glass flex items-start gap-3 p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-ink/5 text-muted-foreground ring-1 ring-ink/10">
          <BellOff className="size-5" />
        </span>
        <div className="min-w-0 text-sm">
          <div className="font-semibold">Notifications are blocked</div>
          <p className="text-xs text-muted-foreground">
            To get them, allow notifications for CareFund in your browser or phone settings, then reload this page.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="glass grid gap-2 p-4">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-400/12 text-teal-300 ring-1 ring-teal-300/30">
          <Bell className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">{TEXT[audience].title}</div>
          <p className="text-xs text-muted-foreground">{TEXT[audience].body}</p>
        </div>
        <Button size="sm" onClick={turnOn} disabled={state === "working"}>
          {state === "working" ? "Turning on…" : "Turn on"}
        </Button>
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
