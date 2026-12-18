import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Neno Courier | Operations",
  description: "Neno Courier logistics and delivery operations platform.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/neno-app-icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/neno-app-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/neno-app-icon-192.png",
  },
  appleWebApp: {
    capable: true,
    title: "Neno Courier",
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
