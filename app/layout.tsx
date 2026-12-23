import type { Metadata, Viewport } from "next";
import { Work_Sans } from "next/font/google";
import "./globals.css";
import 'leaflet/dist/leaflet.css';
import MainLayout from "@/components/MainLayout";
import AuthProvider from "@/components/AuthProvider";
import PwaRegistration from "@/components/PwaRegistration";

const workSans = Work_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-work-sans",
});

export const metadata: Metadata = {
  title: "Panchayat Road and Building Division, Bhavnagar",
  description: "Tender Management System for Panchayat Road and Building Division, Bhavnagar",
  applicationName: "Panchayat R&B",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Panchayat R&B",
    statusBarStyle: "default",
  },
  icons: {
    icon: { url: "/icons/favicon-32.png", type: "image/png", sizes: "32x32" },
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#059669",
  width: "device-width",
  initialScale: 1,
};

// NOTE: intentionally NOT async and does NOT call auth() here. Fetching the
// session in the root layout forces every page dynamic and serializes the
// whole tree behind one DB round-trip. SessionProvider hydrates client-side
// via MainLayout's useSession() instead, so static shells can prerender.
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={workSans.variable}>
      <body className="font-sans bg-slate-50 min-h-screen antialiased">
        <PwaRegistration />
        <AuthProvider>
          <MainLayout>
            {children}
          </MainLayout>
        </AuthProvider>
      </body>
    </html>
  );
}
