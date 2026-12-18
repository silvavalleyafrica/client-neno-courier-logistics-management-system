import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Neno Courier Operations",
    short_name: "Neno Courier",
    description: "Manage shipments, pickup stations, dispatch and courier operations.",
    start_url: "/command-centre",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f5f5f2",
    theme_color: "#20211f",
    categories: ["business", "productivity"],
    icons: [
      {
        src: "/neno-app-icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/neno-app-icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
