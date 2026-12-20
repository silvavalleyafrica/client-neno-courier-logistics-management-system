import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cargo360 | Courier Operations",
  description: "Cargo360 by Silva Valley Technologies — a multi-organization courier operations platform.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/cargo360-icon.svg", type: "image/svg+xml" },
      { url: "/neno-app-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/neno-app-icon-192.png",
  },
  appleWebApp: {
    capable: true,
    title: "Cargo360",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#20211f",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en-KE">
      <body>{children}</body>
    </html>
  );
}
