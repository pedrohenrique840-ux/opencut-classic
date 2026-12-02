import type { ParamValues } from "@/params";
import type { TimelineElement } from "@/timeline";

/**
 * Clip motion: CapCut-style in/out animations, looping ("combination")
 * animations and transitions.
 *
 * Everything is stored in the element's free-form `params` bag, so no schema
 * or storage migration is needed. A transition lives on the clip *before* the
 * cut and is expanded at render time into the out-animation of that clip plus
 * the in-animation of the clip right after it on the same track.
 */

/* -------------------------------------------------------------------------- */
/*                                  Presets                                   */
/* -------------------------------------------------------------------------- */

export const MOTION_PRESET_IDS = [
	"none",
	"fade",
	"zoom-in",
	"zoom-out",
	"slide-left",
	"slide-right",
	"slide-up",
	"slide-down",
	"rise",
	"drop",
	"pop",
	"bounce",
	"elastic",
	"spin",
	"whirl",
	"swing",
	"flip-h",
	"flip-v",
	"squeeze",
	"tv",
	"shake",
	"blur",
	"zoom-blur",
	"glitch",
	"flash",
	"pixelate",
	"glow",
	"dream",
	"wipe-left",
	"wipe-right",
	"wipe-up",
	"wipe-down",
	"iris",
	"diamond",
	"blinds",
	"open",
	"cube-left",
	"cube-right",
	"roll",
	"jelly",
	"shake-v",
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
	rise: "Elevar",
	drop: "Cair",
	pop: "Pop",
	bounce: "Quicar",
	elastic: "Elástico",
	spin: "Girar",
	whirl: "Redemoinho",
	swing: "Balançar",
	"flip-h": "Virar",
	"flip-v": "Virar ↕",
	squeeze: "Espremer",
	tv: "TV",
	shake: "Tremer",
	blur: "Desfocar",
	"zoom-blur": "Zoom borrado",
	glitch: "Falha",
	flash: "Flash",
	pixelate: "Pixelado",
	glow: "Brilho",
	dream: "Sonho",
	"wipe-left": "Cortina ←",
	"wipe-right": "Cortina →",
	"wipe-up": "Cortina ↑",
	"wipe-down": "Cortina ↓",
	iris: "Círculo",
	diamond: "Losango",
	blinds: "Persianas",
	open: "Abrir",
	"cube-left": "Cubo ←",
	"cube-right": "Cubo →",
	roll: "Rolar",
	jelly: "Gelatina",
	"shake-v": "Tremor ↕",
};

/** CapCut-style categories for the animation picker. */
export const MOTION_CATEGORIES = [
	{
		id: "trending",
		label: "Em alta",
		presets: [
			"fade",
			"zoom-in",
			"pop",
			"whirl",
			"glitch",
			"iris",
			"bounce",
			"flash",
			"cube-left",
			"tv",
			"zoom-blur",
			"wipe-right",
		],
	},
	{
		id: "basic",
		label: "Básico",
		presets: [
			"fade",
			"zoom-in",
			"zoom-out",
			"slide-left",
			"slide-right",
			"slide-up",
			"slide-down",
			"rise",
			"drop",
			"spin",
			"blur",
			"zoom-blur",
		],
	},
	{
		id: "light",
		label: "Luz",
		presets: ["flash", "glow", "dream", "tv"],
	},
	{
		id: "glitch",
		label: "Falha",
		presets: ["glitch", "pixelate", "shake"],
	},
	{
		id: "mask",
		label: "Máscara",
		presets: [
			"wipe-left",
			"wipe-right",
			"wipe-up",
			"wipe-down",
			"iris",
			"diamond",
			"blinds",
			"open",
		],
	},
	{
		id: "3d",
		label: "3D",
		presets: ["cube-left", "cube-right", "flip-h", "flip-v", "roll", "whirl", "squeeze"],
	},
	{
		id: "vibrate",
		label: "Vibração",
		presets: ["shake", "shake-v", "jelly", "swing", "elastic", "pop", "bounce"],
	},
] as const satisfies readonly {
	id: string;
	label: string;
	presets: readonly MotionPresetId[];
}[];

export const LOOP_PRESET_IDS = [
	"none",
	"pulse",
	"breathe",
	"heartbeat",
	"float",
	"bounce",
	"sway",
	"wiggle",
	"jello",
	"shake",
	"spin",
	"blink",
	"glitch",
] as const;

export type LoopPresetId = (typeof LOOP_PRESET_IDS)[number];

export const LOOP_PRESET_LABELS: Record<LoopPresetId, string> = {
	none: "Nenhuma",
	pulse: "Pulsar",
	breathe: "Respirar",
	heartbeat: "Coração",
	float: "Flutuar",
	bounce: "Pular",
	sway: "Balançar",
	wiggle: "Sacudir",
	jello: "Gelatina",
	shake: "Tremer",
	spin: "Girar",
	blink: "Piscar",
	glitch: "Falha",
};

export const TRANSITION_IDS = [
	"none",
	"fade",
	"flash",
	"zoom",
	"zoom-blur",
	"slide-left",
	"slide-right",
	"slide-up",
	"slide-down",
	"rise",
	"drop",
	"pop",
	"spin",
	"whirl",
	"flip",
	"squeeze",
	"tv",
	"shake",
	"blur",
	"glitch",
	"pixelate",
	"wipe-left",
	"wipe-right",
	"iris",
	"blinds",
	"cube",
] as const;

export type TransitionId = (typeof TRANSITION_IDS)[number];

export const TRANSITION_LABELS: Record<TransitionId, string> = {
	none: "Nenhuma",
	fade: "Escurecer",
	flash: "Clarão",
	zoom: "Zoom",
	"zoom-blur": "Zoom borrado",
	"slide-left": "Empurrar ←",
	"slide-right": "Empurrar →",
	"slide-up": "Empurrar ↑",
	"slide-down": "Empurrar ↓",
	rise: "Subir",
	drop: "Descer",
	pop: "Pop",
	spin: "Girar",
	whirl: "Redemoinho",
	flip: "Virar",
	squeeze: "Espremer",
	tv: "TV",
	shake: "Tremer",
	blur: "Desfocar",
	glitch: "Falha",
	pixelate: "Pixelado",
	"wipe-left": "Cortina ←",
	"wipe-right": "Cortina →",
	iris: "Círculo",
	blinds: "Persianas",
	cube: "Cubo",
};

/** How each transition is played: out-animation of A, in-animation of B. */
const TRANSITION_PHASES: Record<
	Exclude<TransitionId, "none">,
	{ out: MotionPresetId; in: MotionPresetId }
> = {
	fade: { out: "fade", in: "fade" },
	flash: { out: "flash", in: "flash" },
	zoom: { out: "zoom-in", in: "zoom-out" },
	"zoom-blur": { out: "zoom-blur", in: "zoom-blur" },
	"slide-left": { out: "slide-left", in: "slide-left" },
	"slide-right": { out: "slide-right", in: "slide-right" },
	"slide-up": { out: "slide-up", in: "slide-up" },
	"slide-down": { out: "slide-down", in: "slide-down" },
	rise: { out: "rise", in: "rise" },
	drop: { out: "drop", in: "drop" },
	pop: { out: "zoom-out", in: "pop" },
	spin: { out: "spin", in: "spin" },
	whirl: { out: "whirl", in: "whirl" },
	flip: { out: "flip-h", in: "flip-h" },
	squeeze: { out: "squeeze", in: "squeeze" },
	tv: { out: "tv", in: "tv" },
	shake: { out: "shake", in: "shake" },
	blur: { out: "blur", in: "blur" },
	glitch: { out: "glitch", in: "glitch" },
	pixelate: { out: "pixelate", in: "pixelate" },
	"wipe-left": { out: "wipe-left", in: "wipe-left" },
	"wipe-right": { out: "wipe-right", in: "wipe-right" },
	iris: { out: "iris", in: "iris" },
	blinds: { out: "blinds", in: "blinds" },
	cube: { out: "cube-left", in: "cube-left" },
};

/** The motion a transition tile should preview. */
export const TRANSITION_PREVIEW_PRESET: Record<TransitionId, MotionPresetId> = {
	none: "none",
	...Object.fromEntries(
		Object.entries(TRANSITION_PHASES).map(([id, phases]) => [id, phases.in]),
	),
} as Record<TransitionId, MotionPresetId>;

export const MOTION_PARAM_KEYS = {
	inType: "motion.in.type",
	inDuration: "motion.in.duration",
	outType: "motion.out.type",
	outDuration: "motion.out.duration",
	loopType: "motion.loop.type",
	loopSpeed: "motion.loop.speed",
	transitionType: "motion.transition.type",
	transitionDuration: "motion.transition.duration",
} as const;

export const DEFAULT_ANIMATION_DURATION = 0.5;
export const DEFAULT_TRANSITION_DURATION = 0.6;
export const MIN_MOTION_DURATION = 0.1;
export const MAX_MOTION_DURATION = 3;
export const DEFAULT_LOOP_SPEED = 1;
export const MIN_LOOP_SPEED = 0.25;
export const MAX_LOOP_SPEED = 3;

/* -------------------------------------------------------------------------- */
/*                                   Types                                    */
/* -------------------------------------------------------------------------- */

export interface MotionPhase {
	type: MotionPresetId;
	/** Seconds */
	duration: number;
}

export interface LoopMotion {
	type: LoopPresetId;
	/** Multiplier, 1 = normal */
	speed: number;
}

export interface ClipMotion {
	in?: MotionPhase;
	out?: MotionPhase;
	loop?: LoopMotion;
}

export interface TransitionConfig {
	type: TransitionId;
	/** Seconds, total (split evenly across the cut) */
	duration: number;
}

export const MASK_SHAPES = [
	"wipe-left",
	"wipe-right",
	"wipe-up",
	"wipe-down",
	"iris",
	"diamond",
	"blinds",
	"open",
] as const;

export type MaskShape = (typeof MASK_SHAPES)[number];

export interface MotionMask {
	shape: MaskShape;
	/** 0 = fully hidden, 1 = fully revealed */
	visible: number;
}

export interface MotionModifiers {
	opacity: number;
	/** Uniform scale */
	scale: number;
	/** Extra per-axis scale (flips, squash & stretch) */
	stretchX: number;
	stretchY: number;
	offsetX: number;
	offsetY: number;
	rotate: number;
	/** 0..1 each. blur runs on the GPU; the rest in the frame-fx stage. */
	blur: number;
	flash: number;
	glitch: number;
	pixelate: number;
	/** Shape reveal (frame-fx stage); null when not masking */
	mask: MotionMask | null;
}

export const IDENTITY_MOTION: MotionModifiers = {
	opacity: 1,
	scale: 1,
	stretchX: 1,
	stretchY: 1,
	offsetX: 0,
	offsetY: 0,
	rotate: 0,
	blur: 0,
	flash: 0,
	glitch: 0,
	pixelate: 0,
	mask: null,
};

/* -------------------------------------------------------------------------- */
/*                                  Reading                                   */
/* -------------------------------------------------------------------------- */

function isOneOf<T extends string>(
	list: readonly T[],
	value: unknown,
): value is T {
	return typeof value === "string" && (list as readonly string[]).includes(value);
}

function readNumber({
	params,
	key,
	fallback,
	min,
	max,
}: {
	params: ParamValues;
	key: string;
	fallback: number;
	min: number;
	max: number;
}): number {
	const raw = params[key];
	const value = typeof raw === "number" ? raw : Number(raw);
	if (!Number.isFinite(value)) return fallback;
	return Math.min(max, Math.max(min, value));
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
	if (!isOneOf(MOTION_PRESET_IDS, type) || type === "none") return undefined;
	return {
		type,
		duration: readNumber({
			params,
			key: durationKey,
			fallback: DEFAULT_ANIMATION_DURATION,
			min: MIN_MOTION_DURATION,
			max: MAX_MOTION_DURATION,
		}),
	};
}

/** The clip's own animations (transitions not included). */
export function readClipMotion({ params }: { params: ParamValues }): ClipMotion {
	const loopType = params[MOTION_PARAM_KEYS.loopType];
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
		loop:
			isOneOf(LOOP_PRESET_IDS, loopType) && loopType !== "none"
				? {
						type: loopType,
						speed: readNumber({
							params,
							key: MOTION_PARAM_KEYS.loopSpeed,
							fallback: DEFAULT_LOOP_SPEED,
							min: MIN_LOOP_SPEED,
							max: MAX_LOOP_SPEED,
						}),
					}
				: undefined,
	};
}

export function readTransition({
	params,
}: {
	params: ParamValues;
}): TransitionConfig | null {
	const type = params[MOTION_PARAM_KEYS.transitionType];
	if (!isOneOf(TRANSITION_IDS, type) || type === "none") return null;
	return {
		type,
		duration: readNumber({
			params,
			key: MOTION_PARAM_KEYS.transitionDuration,
			fallback: DEFAULT_TRANSITION_DURATION,
			min: MIN_MOTION_DURATION,
			max: MAX_MOTION_DURATION,
		}),
	};
}

/* -------------------------------------------------------------------------- */
/*                                 Neighbours                                 */
/* -------------------------------------------------------------------------- */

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
 * Effective motion for every element on a track: own animations, with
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

/* -------------------------------------------------------------------------- */
/*                                   Math                                     */
/* -------------------------------------------------------------------------- */

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

function easeOutBack(t: number): number {
	const c1 = 1.70158;
	const c3 = c1 + 1;
	return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
}

function easeOutElastic(t: number): number {
	if (t <= 0) return 0;
	if (t >= 1) return 1;
	return 2 ** (-10 * t) * Math.sin(((t * 10 - 0.75) * 2 * Math.PI) / 3) + 1;
}

function easeOutBounce(t: number): number {
	const n1 = 7.5625;
	const d1 = 2.75;
	if (t < 1 / d1) return n1 * t * t;
	if (t < 2 / d1) {
		const u = t - 1.5 / d1;
		return n1 * u * u + 0.75;
	}
	if (t < 2.5 / d1) {
		const u = t - 2.25 / d1;
		return n1 * u * u + 0.9375;
	}
	const u = t - 2.625 / d1;
	return n1 * u * u + 0.984375;
}

/** Cheap deterministic noise in [-1, 1] for jitter effects. */
function jitter(seed: number): number {
	const x = Math.sin(seed * 12.9898) * 43758.5453;
	return (x - Math.floor(x)) * 2 - 1;
}

type Env = { width: number; height: number };

/**
 * Modifiers for one phase.
 * `progress` goes 0 → 1 while entering and 1 → 0 while leaving; every preset
 * is the identity at progress 1.
 */
function phaseModifiers({
	type,
	progress,
	isEntering,
	env,
}: {
	type: MotionPresetId;
	progress: number;
	isEntering: boolean;
	env: Env;
}): Partial<MotionModifiers> {
	const p = clamp01(progress);
	const eased = easeOutCubic(p);
	const hidden = 1 - eased;
	// Entering comes from the opposite side of the motion, leaving goes along it.
	const along = isEntering ? -1 : 1;
	const { width: w, height: h } = env;

	switch (type) {
		case "fade":
			return { opacity: eased };
		case "zoom-in":
			return {
				opacity: eased,
				scale: isEntering ? 1 - 0.5 * hidden : 1 + 0.5 * hidden,
			};
		case "zoom-out":
			return {
				opacity: eased,
				scale: isEntering ? 1 + 0.5 * hidden : 1 - 0.5 * hidden,
			};
		case "slide-left":
			return { offsetX: -along * hidden * w };
		case "slide-right":
			return { offsetX: along * hidden * w };
		case "slide-up":
			return { offsetY: -along * hidden * h };
		case "slide-down":
			return { offsetY: along * hidden * h };
		case "rise":
			return { opacity: eased, offsetY: -along * hidden * h * 0.25 };
		case "drop":
			return { opacity: eased, offsetY: along * hidden * h * 0.25 };
		case "pop":
			return { opacity: clamp01(p * 3), scale: Math.max(0, easeOutBack(p)) };
		case "bounce":
			return isEntering
				? { offsetY: -(1 - easeOutBounce(p)) * h * 0.7 }
				: { offsetY: hidden * h, opacity: eased };
		case "elastic":
			return { opacity: clamp01(p * 4), scale: Math.max(0, easeOutElastic(p)) };
		case "spin":
			return {
				opacity: eased,
				scale: 1 - 0.5 * hidden,
				rotate: along * -180 * hidden,
			};
		case "whirl":
			return {
				opacity: eased,
				scale: Math.max(0, 1 - hidden),
				rotate: along * -360 * hidden,
			};
		case "swing":
			return {
				opacity: clamp01(p * 4),
				rotate: 35 * (1 - easeOutElastic(p)),
			};
		case "flip-h":
			return { stretchX: Math.max(0.001, eased) };
		case "flip-v":
			return { stretchY: Math.max(0.001, eased) };
		case "squeeze":
			return {
				opacity: eased,
				stretchX: 1 + 0.7 * hidden,
				stretchY: Math.max(0.001, 1 - 0.7 * hidden),
			};
		case "tv": {
			// Like an old CRT turning on/off: a bright line that opens up.
			const open = clamp01(p * 1.6);
			return {
				stretchY: Math.max(0.01, easeOutCubic(open)),
				stretchX: 1 + 0.25 * (1 - open),
				flash: 1 - open,
				opacity: clamp01(p * 6),
			};
		}
		case "shake":
			return {
				offsetX: Math.sin(p * Math.PI * 14) * w * 0.06 * hidden,
				opacity: clamp01(p * 3),
			};
		case "blur":
			return { opacity: 1 - 0.3 * hidden, blur: hidden };
		case "zoom-blur":
			return {
				opacity: eased,
				scale: 1 + 0.6 * hidden,
				blur: hidden,
			};
		case "glitch":
			return {
				glitch: hidden,
				offsetX: jitter(Math.floor(p * 24)) * w * 0.05 * hidden,
				opacity: hidden > 0.7 && jitter(Math.floor(p * 31)) > 0.3 ? 0 : 1,
			};
		case "flash":
			return { flash: hidden };
		case "pixelate":
			return { pixelate: hidden, opacity: clamp01(0.4 + eased) };
		case "glow":
			return { flash: hidden * 0.9, blur: hidden * 0.6, scale: 1 + 0.15 * hidden };
		case "dream":
			return { opacity: eased, blur: hidden, flash: hidden * 0.5 };
		case "wipe-left":
		case "wipe-right":
		case "wipe-up":
		case "wipe-down":
		case "iris":
		case "diamond":
		case "blinds":
		case "open":
			return { mask: { shape: type, visible: eased } };
		case "cube-left":
		case "cube-right": {
			// A face of a turning cube: squashed on one axis while sliding in.
			const dir = type === "cube-left" ? -1 : 1;
			return {
				stretchX: Math.max(0.001, eased),
				offsetX: -along * dir * hidden * w * 0.5,
				opacity: clamp01(0.3 + eased),
			};
		}
		case "roll":
			return {
				rotate: along * 90 * hidden,
				offsetX: -along * hidden * w * 0.6,
				opacity: eased,
			};
		case "jelly": {
			const wobble = Math.sin(p * Math.PI * 5) * (1 - p);
			return {
				stretchX: 1 + 0.35 * wobble,
				stretchY: 1 - 0.35 * wobble,
				opacity: clamp01(p * 4),
			};
		}
		case "shake-v":
			return {
				offsetY: Math.sin(p * Math.PI * 14) * h * 0.06 * hidden,
				opacity: clamp01(p * 3),
			};
		default:
			return {};
	}
}

function loopModifiers({
	loop,
	seconds,
	env,
}: {
	loop: LoopMotion;
	seconds: number;
	env: Env;
}): Partial<MotionModifiers> {
	const t = seconds * loop.speed;
	const tau = Math.PI * 2;
	const { width: w, height: h } = env;

	switch (loop.type) {
		case "pulse":
			return { scale: 1 + 0.07 * Math.sin(t * tau) };
		case "breathe":
			return { scale: 1 + 0.05 * Math.sin(t * tau * 0.35) };
		case "heartbeat": {
			const phase = t % 1;
			const beat =
				Math.max(0, Math.sin((phase / 0.18) * Math.PI)) * (phase < 0.18 ? 1 : 0) +
				Math.max(0, Math.sin(((phase - 0.24) / 0.18) * Math.PI)) *
					(phase >= 0.24 && phase < 0.42 ? 0.7 : 0);
			return { scale: 1 + 0.1 * beat };
		}
		case "float":
			return { offsetY: Math.sin(t * tau * 0.5) * h * 0.025 };
		case "bounce":
			return { offsetY: -Math.abs(Math.sin(t * Math.PI * 1.5)) * h * 0.05 };
		case "sway":
			return { rotate: 5 * Math.sin(t * tau * 0.6) };
		case "wiggle":
			return { rotate: 7 * Math.sin(t * tau * 2.5) };
		case "jello": {
			const wobble = Math.sin(t * tau * 1.5);
			return { stretchX: 1 + 0.08 * wobble, stretchY: 1 - 0.08 * wobble };
		}
		case "shake":
			return {
				offsetX: jitter(Math.floor(t * 30)) * w * 0.012,
				offsetY: jitter(Math.floor(t * 30) + 97) * h * 0.012,
			};
		case "spin":
			return { rotate: (t * 120) % 360 };
		case "blink":
			return { opacity: 0.35 + 0.65 * (0.5 + 0.5 * Math.cos(t * tau)) };
		case "glitch": {
			// Short bursts every ~1.2s.
			const inBurst = t % 1.2 < 0.18;
			return inBurst
				? {
						glitch: 0.8,
						offsetX: jitter(Math.floor(t * 40)) * w * 0.02,
					}
				: {};
		}
		default:
			return {};
	}
}

function combine({
	a,
	b,
}: {
	a: MotionModifiers;
	b: Partial<MotionModifiers>;
}): MotionModifiers {
	return {
		opacity: a.opacity * (b.opacity ?? 1),
		scale: a.scale * (b.scale ?? 1),
		stretchX: a.stretchX * (b.stretchX ?? 1),
		stretchY: a.stretchY * (b.stretchY ?? 1),
		offsetX: a.offsetX + (b.offsetX ?? 0),
		offsetY: a.offsetY + (b.offsetY ?? 0),
		rotate: a.rotate + (b.rotate ?? 0),
		blur: Math.max(a.blur, b.blur ?? 0),
		flash: Math.max(a.flash, b.flash ?? 0),
		glitch: Math.max(a.glitch, b.glitch ?? 0),
		pixelate: Math.max(a.pixelate, b.pixelate ?? 0),
		mask: b.mask ?? a.mask,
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
	if (!motion || (!motion.in && !motion.out && !motion.loop)) {
		return IDENTITY_MOTION;
	}

	const env: Env = { width: canvasWidth, height: canvasHeight };
	// Never let in + out overlap past the clip's own length.
	const maxEach = durationSeconds / 2;
	let result = IDENTITY_MOTION;

	if (motion.loop) {
		result = combine({
			a: result,
			b: loopModifiers({ loop: motion.loop, seconds: clipSeconds, env }),
		});
	}

	if (motion.in) {
		const duration = Math.min(motion.in.duration, maxEach);
		if (duration > 0 && clipSeconds < duration) {
			result = combine({
				a: result,
				b: phaseModifiers({
					type: motion.in.type,
					progress: Math.max(0, clipSeconds / duration),
					isEntering: true,
					env,
				}),
			});
		}
	}

	if (motion.out) {
		const duration = Math.min(motion.out.duration, maxEach);
		const remaining = durationSeconds - clipSeconds;
		if (duration > 0 && remaining < duration) {
			result = combine({
				a: result,
				b: phaseModifiers({
					type: motion.out.type,
					progress: Math.max(0, remaining / duration),
					isEntering: false,
					env,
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
