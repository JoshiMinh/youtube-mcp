import type { Metadata, Viewport } from "next";
import { Roboto, Roboto_Mono } from "next/font/google";
import "./globals.css";

// YouTube's interface typeface. next/font serves it from this origin.
const roboto = Roboto({ subsets: ["latin"], variable: "--font-roboto" });
const mono = Roboto_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: {
    default: "YouTube MCP — Your YouTube, connected.",
    template: "%s · YouTube MCP",
  },
  description:
    "Connect your AI assistant to YouTube. Search, organize playlists, and manage your account with secure, user-controlled MCP tools.",
};
export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0f0f0f",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${roboto.variable} ${mono.variable}`}>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
