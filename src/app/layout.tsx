import type { Metadata, Viewport } from "next";
import { Hind_Siliguri, Plus_Jakarta_Sans, Sora } from "next/font/google";

import "./globals.css";

// Body text, headings/numbers, and a Bangla fallback so Bengali names render well.
const body = Plus_Jakarta_Sans({ variable: "--font-sans", subsets: ["latin"] });
const display = Sora({ variable: "--font-display", subsets: ["latin"] });
// Only Bengali characters use this font, so don't make every page download it up front.
const bangla = Hind_Siliguri({ variable: "--font-bangla", subsets: ["bengali"], weight: ["400", "500", "600"], preload: false });

export const metadata: Metadata = {
  title: "CareFund",
  description: "Private medical-donation tracker",
  appleWebApp: { capable: true, title: "CareFund", statusBarStyle: "default" },
};

// Colours the phone's status bar to match the light / dark theme.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F4F8F8" },
    { media: "(prefers-color-scheme: dark)", color: "#0F1720" },
  ],
};

// Runs before first paint: apply the saved theme, else follow the device setting. Keep in sync with ThemeToggle.
const themeScript = `try{var t=localStorage.getItem("carefund-theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${body.variable} ${display.variable} ${bangla.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-full flex-col [font-family:var(--font-sans),var(--font-bangla),system-ui,sans-serif]">
        {children}
      </body>
    </html>
  );
}
