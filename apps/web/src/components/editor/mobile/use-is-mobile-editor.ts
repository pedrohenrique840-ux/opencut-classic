"use client";

import { useEffect, useState } from "react";

/** Below this width the editor switches to the phone layout. */
const MOBILE_EDITOR_QUERY = "(max-width: 1023px)";

/**
 * `null` until mounted, so the server render and the first client render
 * agree and the timeline is never mounted twice (desktop → mobile).
 */
export function useIsMobileEditor(): boolean | null {
	const [isMobile, setIsMobile] = useState<boolean | null>(null);

	useEffect(() => {
		const mql = window.matchMedia(MOBILE_EDITOR_QUERY);
		const update = () => setIsMobile(mql.matches);
		update();
		mql.addEventListener("change", update);
		return () => mql.removeEventListener("change", update);
	}, []);

	return isMobile;
}
