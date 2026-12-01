import type { ParamValues } from "@/params";

/**
 * CapCut-style color filters and basic adjustments (brightness, contrast,
 * saturation) for video, image and sticker clips.
 *
 * Applied on the CPU side with Canvas 2D `filter` before the frame is uploaded
 * to the GPU compositor, so it needs no new WASM shaders. Works wherever
 * `CanvasRenderingContext2D.filter` is supported (Chrome, Edge, Firefox and
 * the Android WebView); elsewhere clips simply render unfiltered.
 */

export const COLOR_FILTER_IDS = [
	"none",
	"vivid",
	"pop",
	"warm",
	"cool",
	"vintage",
	"soft",
	"drama",
	"bw",
	"noir",
	"sepia",
] as const;

export type ColorFilterId = (typeof COLOR_FILTER_IDS)[number];

export const COLOR_FILTER_LABELS: Record<ColorFilterId, string> = {
	none: "Original",
	vivid: "Vívido",
	pop: "Pop",
	warm: "Quente",
	cool: "Frio",
	vintage: "Vintage",
	soft: "Suave",
	drama: "Drama",
	bw: "P&B",
	noir: "Noir",
	sepia: "Sépia",
};

const COLOR_FILTER_CSS: Record<ColorFilterId, string> = {
	none: "",
	vivid: "saturate(1.45) contrast(1.08)",
	pop: "saturate(1.7) contrast(1.15) brightness(1.04)",
	warm: "sepia(0.25) saturate(1.25) hue-rotate(-8deg) brightness(1.03)",
	cool: "saturate(1.05) hue-rotate(12deg) brightness(1.02) contrast(1.03)",
	vintage: "sepia(0.45) contrast(0.9) brightness(1.06) saturate(0.8)",
	soft: "contrast(0.85) brightness(1.08) saturate(0.85)",
	drama: "contrast(1.35) saturate(0.85) brightness(0.92)",
	bw: "grayscale(1) contrast(1.1)",
	noir: "grayscale(1) contrast(1.5) brightness(0.9)",
	sepia: "sepia(0.85)",
};

export const COLOR_PARAM_KEYS = {
	filter: "color.filter",
	intensity: "color.intensity",
	brightness: "color.brightness",
	contrast: "color.contrast",
	saturation: "color.saturation",
} as const;

export type ColorAdjustmentKey = "brightness" | "contrast" | "saturation";

export const COLOR_ADJUSTMENTS: {
	key: ColorAdjustmentKey;
	label: string;
}[] = [
	{ key: "brightness", label: "Brilho" },
	{ key: "contrast", label: "Contraste" },
	{ key: "saturation", label: "Saturação" },
];

export interface ColorGrade {
	filter: ColorFilterId;
	/** 0..100 */
	intensity: number;
	/** -100..100 each, 0 = unchanged */
	brightness: number;
	contrast: number;
	saturation: number;
}

export const NEUTRAL_COLOR_GRADE: ColorGrade = {
	filter: "none",
	intensity: 100,
	brightness: 0,
	contrast: 0,
	saturation: 0,
};

function isColorFilterId(value: unknown): value is ColorFilterId {
	return (
		typeof value === "string" &&
		(COLOR_FILTER_IDS as readonly string[]).includes(value)
	);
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

/** Always returns a full grade (neutral values when unset), for UI. */
export function readColorGradeForEditing({
	params,
}: {
	params: ParamValues;
}): ColorGrade {
	const filter = params[COLOR_PARAM_KEYS.filter];
	return {
		filter: isColorFilterId(filter) ? filter : "none",
		intensity: readNumber({
			params,
			key: COLOR_PARAM_KEYS.intensity,
			fallback: 100,
			min: 0,
			max: 100,
		}),
		brightness: readNumber({
			params,
			key: COLOR_PARAM_KEYS.brightness,
			fallback: 0,
			min: -100,
			max: 100,
		}),
		contrast: readNumber({
			params,
			key: COLOR_PARAM_KEYS.contrast,
			fallback: 0,
			min: -100,
			max: 100,
		}),
		saturation: readNumber({
			params,
			key: COLOR_PARAM_KEYS.saturation,
			fallback: 0,
			min: -100,
			max: 100,
		}),
	};
}

/** `null` when the clip has no visible color change, so rendering can skip it. */
export function readColorGrade({
	params,
}: {
	params: ParamValues;
}): ColorGrade | null {
	const grade = readColorGradeForEditing({ params });
	const hasFilter = grade.filter !== "none" && grade.intensity > 0;
	const hasAdjustments =
		grade.brightness !== 0 || grade.contrast !== 0 || grade.saturation !== 0;
	return hasFilter || hasAdjustments ? grade : null;
}

export function buildAdjustmentCss({ grade }: { grade: ColorGrade }): string {
	const parts: string[] = [];
	if (grade.brightness !== 0) {
		parts.push(`brightness(${1 + grade.brightness / 200})`);
	}
	if (grade.contrast !== 0) {
		parts.push(`contrast(${1 + grade.contrast / 100})`);
	}
	if (grade.saturation !== 0) {
		parts.push(`saturate(${1 + grade.saturation / 100})`);
	}
	return parts.join(" ");
}

/** CSS `filter` value for a preset, used for the preview tiles in the UI. */
export function getColorFilterCss({ filter }: { filter: ColorFilterId }): string {
	return COLOR_FILTER_CSS[filter] || "none";
}

let filterSupport: boolean | null = null;

function supportsCanvasFilter(): boolean {
	if (filterSupport !== null) return filterSupport;
	try {
		const ctx =
			typeof OffscreenCanvas !== "undefined"
				? new OffscreenCanvas(1, 1).getContext("2d")
				: null;
		filterSupport = !!ctx && typeof ctx.filter === "string";
	} catch {
		filterSupport = false;
	}
	return filterSupport;
}

interface GradeState {
	canvases: [OffscreenCanvas | null, OffscreenCanvas | null];
	index: 0 | 1;
	lastKey: string | null;
	current: OffscreenCanvas | null;
}

const gradeStates = new WeakMap<object, GradeState>();
const sourceIds = new WeakMap<object, number>();
let nextSourceId = 1;

function getSourceId(source: CanvasImageSource): number {
	const key = source as unknown as object;
	let id = sourceIds.get(key);
	if (id === undefined) {
		id = nextSourceId++;
		sourceIds.set(key, id);
	}
	return id;
}

function ensureCanvas({
	canvas,
	width,
	height,
}: {
	canvas: OffscreenCanvas | null;
	width: number;
	height: number;
}): OffscreenCanvas {
	if (!canvas) return new OffscreenCanvas(width, height);
	if (canvas.width !== width) canvas.width = width;
	if (canvas.height !== height) canvas.height = height;
	return canvas;
}

/**
 * Returns `source` with the grade applied.
 *
 * The compositor re-uploads a texture only when the source *object* changes,
 * so results alternate between two canvases per `owner` and are reused while
 * nothing changed (`frameKey`, source, size and grade all identical).
 */
export function applyColorGrade({
	owner,
	source,
	width,
	height,
	frameKey,
	grade,
}: {
	owner: object;
	source: CanvasImageSource;
	width: number;
	height: number;
	frameKey: string | number;
	grade: ColorGrade | null | undefined;
}): CanvasImageSource {
	if (!grade || width <= 0 || height <= 0 || !supportsCanvasFilter()) {
		return source;
	}

	const key = `${frameKey}|${getSourceId(source)}|${width}x${height}|${grade.filter}|${grade.intensity}|${grade.brightness}|${grade.contrast}|${grade.saturation}`;
	let state = gradeStates.get(owner);
	if (!state) {
		state = { canvases: [null, null], index: 0, lastKey: null, current: null };
		gradeStates.set(owner, state);
	}
	if (state.lastKey === key && state.current) {
		return state.current;
	}

	const nextIndex: 0 | 1 = state.index === 0 ? 1 : 0;
	const canvas = ensureCanvas({
		canvas: state.canvases[nextIndex],
		width,
		height,
	});
	state.canvases[nextIndex] = canvas;

	const ctx = canvas.getContext("2d");
	if (!ctx) return source;

	const adjustments = buildAdjustmentCss({ grade });
	const preset = COLOR_FILTER_CSS[grade.filter];

	ctx.clearRect(0, 0, width, height);
	ctx.globalAlpha = 1;
	ctx.filter = adjustments || "none";
	ctx.drawImage(source, 0, 0, width, height);

	if (preset && grade.intensity > 0) {
		// Blend the preset over the adjusted image to honour its intensity.
		ctx.globalAlpha = grade.intensity / 100;
		ctx.filter = `${adjustments} ${preset}`.trim();
		ctx.drawImage(source, 0, 0, width, height);
	}

	ctx.filter = "none";
	ctx.globalAlpha = 1;

	state.index = nextIndex;
	state.current = canvas;
	state.lastKey = key;
	return canvas;
}
