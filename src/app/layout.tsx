import type { Metadata } from "next";
import { Hind_Siliguri, Plus_Jakarta_Sans, Sora } from "next/font/google";

import "./globals.css";

// Body text, headings/numbers, and a Bangla fallback so Bengali names render well.
const body = Plus_Jakarta_Sans({ variable: "--font-sans", subsets: ["latin"] });
const display = Sora({ variable: "--font-display", subsets: ["latin"] });
const bangla = Hind_Siliguri({ variable: "--font-bangla", subsets: ["bengali"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: "CareFund",
  description: "Private medical-donation tracker",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`dark ${body.variable} ${display.variable} ${bangla.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col [font-family:var(--font-sans),var(--font-bangla),system-ui,sans-serif]">
        {children}
      </body>
    </html>
  );
}
