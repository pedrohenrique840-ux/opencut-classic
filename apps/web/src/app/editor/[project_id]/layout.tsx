import type { Viewport } from "next";

/**
 * The editor handles pinch itself (timeline zoom), so the page must not zoom.
 * `viewport-fit=cover` lets the layout use the full screen under notches;
 * the editor pads itself with the safe-area insets.
 */
export const viewport: Viewport = {
	width: "device-width",
	initialScale: 1,
	maximumScale: 1,
	userScalable: false,
	viewportFit: "cover",
	interactiveWidget: "resizes-content",
};

export default function EditorRouteLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return children;
}
