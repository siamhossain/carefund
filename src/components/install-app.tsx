"use client";

import { Download, Share, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";

type InstallPrompt = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const DISMISSED = "carefund-install-dismissed";

/**
 * "Install CareFund" card. Android/Chrome: shown only when the browser says the app can be
 * installed, and the button opens the install dialog. iPhone Safari: shows how to add it by hand.
 * Hidden once installed, when opened from the home-screen icon, or after the donor closes it.
 */
export function InstallApp() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    if (localStorage.getItem(DISMISSED) || matchMedia("(display-mode: standalone)").matches) return;
    const nav = navigator as Navigator & { standalone?: boolean };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads browser-only info after mount
    if (/iphone|ipad|ipod/i.test(nav.userAgent) && !nav.standalone) setIos(true);
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep Chrome's own mini-bar away; we show our card instead
      setPrompt(e as InstallPrompt);
    };
    const onInstalled = () => setPrompt(null);
    addEventListener("beforeinstallprompt", onPrompt);
    addEventListener("appinstalled", onInstalled);
    return () => {
      removeEventListener("beforeinstallprompt", onPrompt);
      removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!prompt && !ios) return null;

  const close = () => {
    localStorage.setItem(DISMISSED, "1");
    setPrompt(null);
    setIos(false);
  };

  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    await prompt.userChoice;
    setPrompt(null); // the browser allows one prompt per event
  };

  return (
    <div className="glass mb-4 flex items-center gap-3 p-4">
      <Image src="/icon-192.png" alt="" width={40} height={40} className="size-10 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">Install CareFund</div>
        <p className="text-xs text-muted-foreground">
          {prompt ? (
            "Open it from your home screen, no need to type the address."
          ) : (
            <>Tap <Share className="inline size-3.5 align-text-bottom" /> Share, then “Add to Home Screen”.</>
          )}
        </p>
      </div>
      {prompt && (
        <Button size="sm" onClick={install}>
          <Download className="size-4" /> Install
        </Button>
      )}
      <button type="button" onClick={close} aria-label="Close" className="rounded-lg p-1 text-muted-foreground hover:bg-ink/5 hover:text-foreground">
        <X className="size-4" />
      </button>
    </div>
  );
}
