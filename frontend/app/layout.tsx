import type { Metadata } from "next";
import { DM_Sans, Instrument_Serif } from "next/font/google";
import { Dashboard, SignIn } from "../components/dashboard";
import { session } from "../lib/server";
import "./globals.css";
import "./orbit-animation.css";

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["300", "400", "500", "700"],
  variable: "--font-sans",
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: ["400"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

export const metadata: Metadata = {
  title: "flowgrid | AgentGuard Runtime Governance",
  description: "Editorial 3D liquid-glass command center for local-first AI agent governance.",
};

export default async function Layout({ children }: { children: React.ReactNode }) {
  const auth = await session();
  return (
    <html lang="en" className={`${dmSans.variable} ${instrumentSerif.variable}`}>
      <body>
        {auth ? <Dashboard key={auth.workspace} workspace={auth.workspace} admin={auth.admin} /> : <SignIn />}
        {children}
      </body>
    </html>
  );
}
