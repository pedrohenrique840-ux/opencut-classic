import type { ParamValues } from "@/params";
import type { TimelineElement } from "@/timeline";

/**
 * Clip motion: CapCut-style in/out animations and transitions.
 *
 * Everything is stored in the element's free-form `params` bag, so no schema
 * or storage migration is needed. A transition lives on the clip *before* the
 * cut and is expanded at render time into the out-animation of that clip plus
 * the in-animation of the clip right after it on the same track.
 */

export const MOTION_PRESET_IDS = [
	"none",
	"fade",
	"zoom-in",
	"zoom-out",
	"slide-left",
	"slide-right",
	"slide-up",
	"slide-down",
	"spin",
	"blur",
] as const;

export type MotionPresetId = (typeof MOTION_PRESET_IDS)[number];

export const MOTION_PRESET_LABELS: Record<MotionPresetId, string> = {
	none: "Nenhuma",
	fade: "Esmaecer",
	"zoom-in": "Zoom +",
	"zoom-out": "Zoom −",
	"slide-left": "Deslizar ←",
	"slide-right": "Deslizar →",
	"slide-up": "Deslizar ↑",
	"slide-down": "Deslizar ↓",
	spin: "Girar",
	blur: "Desfocar",
};

export const TRANSITION_IDS = [
	"none",
	"fade",
	"zoom",
	"slide-left",
	"slide-right",
	"slide-up",
	"slide-down",
	"spin",
	"blur",
] as const;

export type TransitionId = (typeof TRANSITION_IDS)[number];

export const TRANSITION_LABELS: Record<TransitionId, string> = {
	none: "Nenhuma",
	fade: "Escurecer",
	zoom: "Zoom",
	"slide-left": "Empurrar ←",
	"slide-right": "Empurrar →",
	"slide-up": "Empurrar ↑",
	"slide-down": "Empurrar ↓",
	spin: "Girar",
	blur: "Desfocar",
};

/** How each transition is played: out-animation of A, in-animation of B. */
const TRANSITION_PHASES: Record<
	Exclude<TransitionId, "none">,
	{ out: MotionPresetId; in: MotionPresetId }
> = {
	fade: { out: "fade", in: "fade" },
	zoom: { out: "zoom-in", in: "zoom-out" },
	"slide-left": { out: "slide-left", in: "slide-left" },
	"slide-right": { out: "slide-right", in: "slide-right" },
	"slide-up": { out: "slide-up", in: "slide-up" },
	"slide-down": { out: "slide-down", in: "slide-down" },
	spin: { out: "spin", in: "spin" },
	blur: { out: "blur", in: "blur" },
};

export const MOTION_PARAM_KEYS = {
	inType: "motion.in.type",
	inDuration: "motion.in.duration",
	outType: "motion.out.type",
	outDuration: "motion.out.duration",
	transitionType: "motion.transition.type",
	transitionDuration: "motion.transition.duration",
} as const;

export const DEFAULT_ANIMATION_DURATION = 0.5;
export const DEFAULT_TRANSITION_DURATION = 0.6;
export const MIN_MOTION_DURATION = 0.1;
export const MAX_MOTION_DURATION = 3;

export interface MotionPhase {
	type: MotionPresetId;
	/** Seconds */
	duration: number;
}

export interface ClipMotion {
	in?: MotionPhase;
	out?: MotionPhase;
}

export interface TransitionConfig {
	type: TransitionId;
	/** Seconds, total (split evenly across the cut) */
	duration: number;
}

function isMotionPresetId(value: unknown): value is MotionPresetId {
	return (
		typeof value === "string" &&
		(MOTION_PRESET_IDS as readonly string[]).includes(value)
	);
}

function isTransitionId(value: unknown): value is TransitionId {
	return (
		typeof value === "string" &&
		(TRANSITION_IDS as readonly string[]).includes(value)
	);
}

function readDuration({
	params,
	key,
	fallback,
}: {
	params: ParamValues;
	key: string;
	fallback: number;
}): number {
	const raw = params[key];
	const value = typeof raw === "number" ? raw : Number(raw);
	if (!Number.isFinite(value)) return fallback;
	return Math.min(MAX_MOTION_DURATION, Math.max(MIN_MOTION_DURATION, value));
}

function readPhase({
	params,
	typeKey,
	durationKey,
}: {
	params: ParamValues;
	typeKey: string;
	durationKey: string;
}): MotionPhase | undefined {
	const type = params[typeKey];
	if (!isMotionPresetId(type) || type === "none") return undefined;
	return {
		type,
		duration: readDuration({
			params,
			key: durationKey,
			fallback: DEFAULT_ANIMATION_DURATION,
		}),
	};
}

/** The clip's own in/out animations (transitions not included). */
export function readClipMotion({ params }: { params: ParamValues }): ClipMotion {
	return {
		in: readPhase({
			params,
			typeKey: MOTION_PARAM_KEYS.inType,
			durationKey: MOTION_PARAM_KEYS.inDuration,
		}),
		out: readPhase({
			params,
			typeKey: MOTION_PARAM_KEYS.outType,
			durationKey: MOTION_PARAM_KEYS.outDuration,
		}),
	};
}

export function readTransition({
	params,
}: {
	params: ParamValues;
}): TransitionConfig | null {
	const type = params[MOTION_PARAM_KEYS.transitionType];
	if (!isTransitionId(type) || type === "none") return null;
	return {
		type,
		duration: readDuration({
			params,
			key: MOTION_PARAM_KEYS.transitionDuration,
			fallback: DEFAULT_TRANSITION_DURATION,
		}),
	};
}

/** Clips closer than this (in MediaTime ticks, relative) count as touching. */
function areTouching({
	previous,
	next,
}: {
	previous: TimelineElement;
	next: TimelineElement;
}): boolean {
	const previousEnd = previous.startTime + previous.duration;
	const tolerance = Math.max(1, previous.duration * 0.001);
	return Math.abs(next.startTime - previousEnd) <= tolerance;
}

/**
 * The element that directly follows `element` on its track, if the two touch
 * (no gap). Transitions are only possible between touching clips.
 */
export function getNextTouchingElement({
	elements,
	element,
}: {
	elements: readonly TimelineElement[];
	element: TimelineElement;
}): TimelineElement | null {
	const sorted = [...elements].sort((a, b) => a.startTime - b.startTime);
	const index = sorted.findIndex((candidate) => candidate.id === element.id);
	const next = index >= 0 ? sorted[index + 1] : undefined;
	if (!next) return null;
	return areTouching({ previous: element, next }) ? next : null;
}

/**
 * Effective motion for every element on a track: own in/out animations, with
 * transitions overriding the out of the clip before a cut and the in of the
 * clip after it. `elements` must be sorted by start time.
 */
export function resolveTrackMotions({
	elements,
}: {
	elements: readonly TimelineElement[];
}): Map<string, ClipMotion> {
	const motions = new Map<string, ClipMotion>();
	for (const element of elements) {
		motions.set(element.id, readClipMotion({ params: element.params }));
	}

	for (let i = 0; i < elements.length - 1; i++) {
		const previous = elements[i];
		const next = elements[i + 1];
		if (!previous || !next) continue;
		const transition = readTransition({ params: previous.params });
		if (!transition || transition.type === "none") continue;
		if (!areTouching({ previous, next })) continue;

		const phases = TRANSITION_PHASES[transition.type];
		const half = transition.duration / 2;
		motions.set(previous.id, {
			...motions.get(previous.id),
			out: { type: phases.out, duration: half },
		});
		motions.set(next.id, {
			...motions.get(next.id),
			in: { type: phases.in, duration: half },
		});
	}

	return motions;
}

export interface MotionModifiers {
	opacity: number;
	scale: number;
	offsetX: number;
	offsetY: number;
	rotate: number;
	/** 0..1, how blurred the clip should be */
	blur: number;
}

export const IDENTITY_MOTION: MotionModifiers = {
	opacity: 1,
	scale: 1,
	offsetX: 0,
	offsetY: 0,
	rotate: 0,
	blur: 0,
};

function easeOutCubic(t: number): number {
	return 1 - (1 - t) ** 3;
}

const SLIDE_DIRECTIONS: Partial<Record<MotionPresetId, { x: number; y: number }>> =
	{
		"slide-left": { x: -1, y: 0 },
		"slide-right": { x: 1, y: 0 },
		"slide-up": { x: 0, y: -1 },
		"slide-down": { x: 0, y: 1 },
	};

/**
 * Modifiers for one phase.
 * `hidden` goes 1 → 0 while entering and 0 → 1 while leaving.
 */
function phaseModifiers({
	type,
	hidden,
	isEntering,
	canvasWidth,
	canvasHeight,
}: {
	type: MotionPresetId;
	hidden: number;
	isEntering: boolean;
	canvasWidth: number;
	canvasHeight: number;
}): MotionModifiers {
	const visible = 1 - hidden;
	const slide = SLIDE_DIRECTIONS[type];
	if (slide) {
		// Entering comes from the opposite side of the motion, leaving goes along it.
		const sign = isEntering ? -1 : 1;
		return {
			...IDENTITY_MOTION,
			offsetX: slide.x * sign * hidden * canvasWidth,
			offsetY: slide.y * sign * hidden * canvasHeight,
		};
	}

	switch (type) {
		case "fade":
			return { ...IDENTITY_MOTION, opacity: visible };
		case "zoom-in":
			// Grows: small → normal when entering, normal → big when leaving.
			return {
				...IDENTITY_MOTION,
				opacity: visible,
				scale: isEntering ? 1 - 0.4 * hidden : 1 + 0.4 * hidden,
			};
		case "zoom-out":
			// Shrinks: big → normal when entering, normal → small when leaving.
			return {
				...IDENTITY_MOTION,
				opacity: visible,
				scale: isEntering ? 1 + 0.4 * hidden : 1 - 0.4 * hidden,
			};
		case "spin":
			return {
				...IDENTITY_MOTION,
				opacity: visible,
				scale: 1 - 0.5 * hidden,
				rotate: (isEntering ? -180 : 180) * hidden,
			};
		case "blur":
			return { ...IDENTITY_MOTION, opacity: 1 - 0.3 * hidden, blur: hidden };
		default:
			return IDENTITY_MOTION;
	}
}

function combine({
	a,
	b,
}: {
	a: MotionModifiers;
	b: MotionModifiers;
}): MotionModifiers {
	return {
		opacity: a.opacity * b.opacity,
		scale: a.scale * b.scale,
		offsetX: a.offsetX + b.offsetX,
		offsetY: a.offsetY + b.offsetY,
		rotate: a.rotate + b.rotate,
		blur: Math.max(a.blur, b.blur),
	};
}

export function computeMotionModifiers({
	motion,
	clipSeconds,
	durationSeconds,
	canvasWidth,
	canvasHeight,
}: {
	motion: ClipMotion | undefined;
	clipSeconds: number;
	durationSeconds: number;
	canvasWidth: number;
	canvasHeight: number;
}): MotionModifiers {
	if (!motion || (!motion.in && !motion.out)) return IDENTITY_MOTION;

	// Never let in + out overlap past the clip's own length.
	const maxEach = durationSeconds / 2;
	let result = IDENTITY_MOTION;

	if (motion.in) {
		const duration = Math.min(motion.in.duration, maxEach);
		if (duration > 0 && clipSeconds < duration) {
			const progress = easeOutCubic(Math.max(0, clipSeconds / duration));
			result = combine({
				a: result,
				b: phaseModifiers({
					type: motion.in.type,
					hidden: 1 - progress,
					isEntering: true,
					canvasWidth,
					canvasHeight,
				}),
			});
		}
	}

	if (motion.out) {
		const duration = Math.min(motion.out.duration, maxEach);
		const remaining = durationSeconds - clipSeconds;
		if (duration > 0 && remaining < duration) {
			const progress = easeOutCubic(Math.max(0, remaining / duration));
			result = combine({
				a: result,
				b: phaseModifiers({
					type: motion.out.type,
					hidden: 1 - progress,
					isEntering: false,
					canvasWidth,
					canvasHeight,
				}),
			});
		}
	}

	return result;
}

/**
 * Params for the halves of a split clip: the left half keeps the entrance,
 * the right half keeps the exit and the transition into the next clip, so a
 * split never creates an animation in the middle of the footage.
 */
export function splitMotionParams({
	params,
	side,
}: {
	params: ParamValues;
	side: "left" | "right";
}): ParamValues {
	const removed: readonly string[] =
		side === "left"
			? [
					MOTION_PARAM_KEYS.outType,
					MOTION_PARAM_KEYS.outDuration,
					MOTION_PARAM_KEYS.transitionType,
					MOTION_PARAM_KEYS.transitionDuration,
				]
			: [MOTION_PARAM_KEYS.inType, MOTION_PARAM_KEYS.inDuration];
	if (!removed.some((key) => key in params)) return params;
	return Object.fromEntries(
		Object.entries(params).filter(([key]) => !removed.includes(key)),
	);
}
