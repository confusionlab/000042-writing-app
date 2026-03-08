import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, Newsreader } from "next/font/google";

import { RootProviders } from "@/components/providers/root-providers";
import { getAppServiceStatus } from "@/lib/service-status";

import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-serif",
  weight: ["400", "500", "600", "700"],
});

const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  variable: "--font-ui",
  weight: ["400", "500", "600"],
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  description: "Structured writing app for sections, points, beats, and embedded editorial AI workflows.",
  metadataBase: new URL("http://localhost:3000"),
  title: "Writing App",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const serviceStatus = getAppServiceStatus();

  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${newsreader.variable} ${plexSans.variable} ${plexMono.variable} min-h-screen bg-paper font-ui text-ink antialiased`}
      >
        <RootProviders clerkEnabled={serviceStatus.clerk}>{children}</RootProviders>
      </body>
    </html>
  );
}
