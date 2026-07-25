import type { Metadata } from "next";
import { Montserrat } from "next/font/google";
import "./globals.css";

const montserrat = Montserrat({
	subsets: ["latin"],
	weight: ["400", "500", "600", "700"],
	display: "swap",
	variable: "--font-montserrat",
});

export const metadata: Metadata = {
	title: "Ripple - Simulasi Efek Berantai",
	description:
		"Setiap tindakan menciptakan konsekuensi tak terlihat. Lihat dampaknya.",
};

export default function RootLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<html lang="id" className={montserrat.variable}>
			<body className="font-montserrat antialiased bg-[#e9e8e2]">{children}</body>
		</html>
	);
}
