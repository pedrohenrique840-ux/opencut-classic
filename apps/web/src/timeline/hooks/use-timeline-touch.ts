"use client";

import { type RefObject, useEffect } from "react";
import { useCommittedRef } from "@/hooks/use-committed-ref";

/**
 * Touch support for the timeline.
 *
 * The timeline's controllers (element drag, trim, playhead scrub, keyframes)
 * are written against mouse events. Mobile browsers only emit compatibility
 * mouse events for taps, never for drags, so this hook translates touch
 * gestures into the mouse events those controllers already understand:
 *
 * - Tap                      → left untouched, the browser's own tap → click works.
 * - Drag on empty space      → pans the timeline (with inertia).
 * - Drag on ruler / playhead /
 *   trim handles / keyframes → immediate mouse drag (scrub, trim, move keyframe).
 * - Long-press then drag clip → mouse drag on the clip (move it), with haptics.
 * - Two-finger pinch         → timeline zoom.
 *
 * Opt-in markers (set in markup):
 *   data-touch-drag="immediate"   start a mouse drag on touch down
 *   data-touch-drag="long-press"  start a mouse drag after a long press
 *   .touch-none ancestors          ignored (they handle pointer events themselves)
 */

const LONG_PRESS_MS = 260;
const MOVE_SLOP_PX = 8;
const INERTIA_FRICTION = 0.94;
const INERTIA_MIN_VELOCITY = 0.02; // px per ms

type Point = { x: number; y: number };

type GestureState =
	| { kind: "idle" }
	| { kind: "ignored" }
	| { kind: "pending-pan"; start: Point }
	| {
			kind: "pan";
			last: Point;
			lastTime: number;
			velocity: Point;
	  }
	| {
			kind: "pending-long-press";
			start: Point;
			target: Element;
			timer: ReturnType<typeof setTimeout>;
	  }
	| { kind: "armed"; start: Point; target: Element }
	| { kind: "mouse-drag"; last: Point }
	| { kind: "pinch"; startDistance: number; startZoom: number };

interface UseTimelineTouchProps {
	containerRef: RefObject<HTMLElement | null>;
	scrollRef: RefObject<HTMLElement | null>;
	zoomLevel: number;
	setZoomLevel: (zoom: number) => void;
}

function dispatchMouse({
	type,
	target,
	point,
}: {
	type: "mousedown" | "mousemove" | "mouseup";
	target: EventTarget;
	point: Point;
}) {
	target.dispatchEvent(
		new MouseEvent(type, {
			bubbles: true,
			cancelable: true,
			composed: true,
			view: window,
			clientX: point.x,
			clientY: point.y,
			screenX: point.x,
			screenY: point.y,
			button: 0,
			buttons: type === "mouseup" ? 0 : 1,
		}),
	);
}

function getTouchPoint(touch: Touch): Point {
	return { x: touch.clientX, y: touch.clientY };
}

function getDistance({ a, b }: { a: Touch; b: Touch }): number {
	return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

function hasMovedPast({ a, b }: { a: Point; b: Point }): boolean {
	return Math.hypot(a.x - b.x, a.y - b.y) > MOVE_SLOP_PX;
}

function vibrate() {
	try {
		navigator.vibrate?.(12);
	} catch {
		// Not supported in every WebView. Haptics are a nicety, never required.
	}
}

function targetAt(point: Point): EventTarget {
	return document.elementFromPoint(point.x, point.y) ?? document;
}

export function useTimelineTouch({
	containerRef,
	scrollRef,
	zoomLevel,
	setZoomLevel,
}: UseTimelineTouchProps) {
	const zoomLevelRef = useCommittedRef(zoomLevel);
	const setZoomLevelRef = useCommittedRef(setZoomLevel);

	useEffect(() => {
		const container = containerRef.current;
		if (!container) return;

		let state: GestureState = { kind: "idle" };
		let inertiaFrame: number | null = null;

		const stopInertia = () => {
			if (inertiaFrame !== null) cancelAnimationFrame(inertiaFrame);
			inertiaFrame = null;
		};

		const scrollBy = ({ dx, dy }: { dx: number; dy: number }) => {
			const scrollEl = scrollRef.current;
			if (!scrollEl) return;
			scrollEl.scrollLeft = Math.max(0, scrollEl.scrollLeft - dx);
			scrollEl.scrollTop = Math.max(0, scrollEl.scrollTop - dy);
		};

		const startInertia = (velocity: Point) => {
			stopInertia();
			let vx = velocity.x;
			let vy = velocity.y;
			let lastTime = performance.now();

			const step = (now: number) => {
				const elapsed = Math.min(now - lastTime, 32);
				lastTime = now;
				scrollBy({ dx: vx * elapsed, dy: vy * elapsed });
				vx *= INERTIA_FRICTION;
				vy *= INERTIA_FRICTION;
				if (Math.hypot(vx, vy) < INERTIA_MIN_VELOCITY) {
					inertiaFrame = null;
					return;
				}
				inertiaFrame = requestAnimationFrame(step);
			};
			inertiaFrame = requestAnimationFrame(step);
		};

		const endMouseDrag = (point: Point) => {
			dispatchMouse({ type: "mouseup", target: targetAt(point), point });
		};

		const reset = () => {
			if (state.kind === "pending-long-press") clearTimeout(state.timer);
			state = { kind: "idle" };
		};

		const onTouchStart = (event: TouchEvent) => {
			stopInertia();

			if (event.touches.length >= 2) {
				if (state.kind === "mouse-drag") endMouseDrag(state.last);
				reset();
				const [a, b] = [event.touches[0], event.touches[1]];
				if (!a || !b) return;
				event.preventDefault();
				state = {
					kind: "pinch",
					startDistance: Math.max(getDistance({ a, b }), 1),
					startZoom: zoomLevelRef.current,
				};
				return;
			}

			const touch = event.touches[0];
			const target = event.target;
			if (!touch || !(target instanceof Element)) return;
			const point = getTouchPoint(touch);

			if (target.closest(".touch-none, input, textarea, select")) {
				state = { kind: "ignored" };
				return;
			}

			const immediate = target.closest('[data-touch-drag="immediate"]');
			if (immediate) {
				event.preventDefault();
				dispatchMouse({ type: "mousedown", target, point });
				state = { kind: "mouse-drag", last: point };
				return;
			}

			const longPressTarget = target.closest('[data-touch-drag="long-press"]');
			if (longPressTarget) {
				const timer = setTimeout(() => {
					if (state.kind !== "pending-long-press") return;
					vibrate();
					state = { kind: "armed", start: state.start, target: state.target };
				}, LONG_PRESS_MS);
				state = { kind: "pending-long-press", start: point, target, timer };
				return;
			}

			state = { kind: "pending-pan", start: point };
		};

		const onTouchMove = (event: TouchEvent) => {
			if (state.kind === "idle" || state.kind === "ignored") return;

			if (state.kind === "pinch") {
				const [a, b] = [event.touches[0], event.touches[1]];
				event.preventDefault();
				if (!a || !b) return;
				const scale = getDistance({ a, b }) / state.startDistance;
				setZoomLevelRef.current(state.startZoom * scale);
				return;
			}

			const touch = event.touches[0];
			if (!touch) return;
			const point = getTouchPoint(touch);

			switch (state.kind) {
				case "mouse-drag": {
					event.preventDefault();
					state.last = point;
					dispatchMouse({ type: "mousemove", target: targetAt(point), point });
					return;
				}
				case "armed": {
					if (!hasMovedPast({ a: state.start, b: point })) return;
					event.preventDefault();
					dispatchMouse({
						type: "mousedown",
						target: state.target,
						point: state.start,
					});
					dispatchMouse({ type: "mousemove", target: targetAt(point), point });
					state = { kind: "mouse-drag", last: point };
					return;
				}
				case "pending-long-press":
				case "pending-pan": {
					if (!hasMovedPast({ a: state.start, b: point })) return;
					const start = state.start;
					reset();
					event.preventDefault();
					scrollBy({ dx: point.x - start.x, dy: point.y - start.y });
					state = {
						kind: "pan",
						last: point,
						lastTime: performance.now(),
						velocity: { x: 0, y: 0 },
					};
					return;
				}
				case "pan": {
					event.preventDefault();
					const now = performance.now();
					const elapsed = Math.max(now - state.lastTime, 1);
					const dx = point.x - state.last.x;
					const dy = point.y - state.last.y;
					scrollBy({ dx, dy });
					state.velocity = {
						x: state.velocity.x * 0.2 + (dx / elapsed) * 0.8,
						y: state.velocity.y * 0.2 + (dy / elapsed) * 0.8,
					};
					state.last = point;
					state.lastTime = now;
					return;
				}
			}
		};

		const onTouchEnd = (event: TouchEvent) => {
			switch (state.kind) {
				case "pinch": {
					event.preventDefault();
					// Ignore the remaining finger until every finger is lifted.
					if (event.touches.length === 0) reset();
					else state = { kind: "ignored" };
					return;
				}
				case "mouse-drag": {
					event.preventDefault();
					endMouseDrag(state.last);
					reset();
					return;
				}
				case "pan": {
					event.preventDefault();
					const isRecent = performance.now() - state.lastTime < 80;
					if (isRecent) startInertia(state.velocity);
					reset();
					return;
				}
				case "ignored": {
					if (event.touches.length === 0) reset();
					return;
				}
				default: {
					// Taps fall through so the browser emits mousedown/mouseup/click
					// and the timeline handles selection & seeking as on desktop.
					reset();
				}
			}
		};

		const onTouchCancel = () => {
			if (state.kind === "mouse-drag") endMouseDrag(state.last);
			reset();
		};

		const options = { passive: false } as const;
		container.addEventListener("touchstart", onTouchStart, options);
		container.addEventListener("touchmove", onTouchMove, options);
		container.addEventListener("touchend", onTouchEnd, options);
		container.addEventListener("touchcancel", onTouchCancel);

		return () => {
			stopInertia();
			reset();
			container.removeEventListener("touchstart", onTouchStart);
			container.removeEventListener("touchmove", onTouchMove);
			container.removeEventListener("touchend", onTouchEnd);
			container.removeEventListener("touchcancel", onTouchCancel);
		};
	}, [containerRef, scrollRef, zoomLevelRef, setZoomLevelRef]);
}
