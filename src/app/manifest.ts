import type { MetadataRoute } from "next";

/** Makes CareFund installable as a phone app (Chrome → "Install app"). Icons live in /public. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "CareFund",
    short_name: "CareFund",
    description: "Private medical-donation tracker",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F4F8F8",
    theme_color: "#0F766E",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
