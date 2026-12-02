import type { ParamValues } from "@/params";
import {
	type ColorGrade,
	drawGradedFrame,
	supportsCanvasFilter,
} from "@/color-grade";
import type { MotionMask, MotionModifiers } from "@/motion";
import {
	drawPixelated,
	drawRgbSplit,
	drawSliceShift,
	EFFECTS_BY_ID,
	type EffectDefinition,
	type Scratch,
	seededRandom,
} from "./effects";

export {
	EFFECTS,
	EFFECTS_BY_ID,
	EFFECT_CATEGORIES,
	EFFECT_CATEGORY_LABELS,
	type EffectCategory,
	type EffectDefinition,
} from "./effects";

/**
 * Per-frame processing of video, image and sticker sources on the CPU side:
 * color grade → clip effect → transition fx (flash, glitch, pixelate).
 *
 * Runs before the frame is uploaded to the GPU compositor, so it needs no
 * new WASM shaders and preview and export look the same.
 */

export const EFFECT_PARAM_KEYS = {
	type: "fx.type",
	intensity: "fx.intensity",
} as const;

export const DEFAULT_EFFECT_INTENSITY = 70;

export interface ClipEffect {
	id: string;
	/** 0..100 */
	intensity: number;
}

export function readClipEffect({
	params,
}: {
	params: ParamValues;
}): ClipEffect | null {
	const id = params[EFFECT_PARAM_KEYS.type];
	if (typeof id !== "string" || !EFFECTS_BY_ID.has(id)) return null;
	const raw = params[EFFECT_PARAM_KEYS.intensity];
	const value = typeof raw === "number" ? raw : Number(raw);
	return {
		id,
		intensity: Number.isFinite(value)
			? Math.min(100, Math.max(0, value))
			: DEFAULT_EFFECT_INTENSITY,
	};
}

export type MotionFx = Pick<
	MotionModifiers,
	"flash" | "glitch" | "pixelate" | "mask"
>;

export interface FrameStyle {
	grade?: ColorGrade | null;
	effect?: ClipEffect | null;
	motionFx?: MotionFx | null;
	/** Seconds since the clip started */
	clipSeconds: number;
}

function hasMotionFx(fx: MotionFx | null | undefined): fx is MotionFx {
	return (
		!!fx &&
		(fx.flash > 0.001 ||
			fx.glitch > 0.001 ||
			fx.pixelate > 0.001 ||
			(!!fx.mask && fx.mask.visible < 0.999))
	);
}

/* -------------------------------------------------------------------------- */
/*                               Canvas state                                 */
/* -------------------------------------------------------------------------- */

interface FrameState {
	outputs: [OffscreenCanvas | null, OffscreenCanvas | null];
	index: 0 | 1;
	lastKey: string | null;
	current: OffscreenCanvas | null;
	scratch: Map<string, OffscreenCanvas>;
}

const frameStates = new WeakMap<object, FrameState>();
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

function sized({
	canvas,
	width,
	height,
}: {
	canvas: OffscreenCanvas | null | undefined;
	width: number;
	height: number;
}): OffscreenCanvas {
	if (!canvas) return new OffscreenCanvas(width, height);
	if (canvas.width !== width) canvas.width = width;
	if (canvas.height !== height) canvas.height = height;
	return canvas;
}

function context2d(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("2D canvas unavailable");
	return ctx;
}

function makeScratch(state: FrameState): Scratch {
	return (name, width, height) => {
		const canvas = sized({ canvas: state.scratch.get(name), width, height });
		state.scratch.set(name, canvas);
		const ctx = context2d(canvas);
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalAlpha = 1;
		ctx.globalCompositeOperation = "source-over";
		ctx.filter = "none";
		return { canvas, ctx };
	};
}

/* -------------------------------------------------------------------------- */
/*                                 Pipeline                                   */
/* -------------------------------------------------------------------------- */

const FX_FPS = 30;

/** Keeps only the revealed part of the frame. */
function applyMask({
	ctx,
	width: w,
	height: h,
	mask,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	width: number;
	height: number;
	mask: MotionMask;
}) {
	const v = Math.min(1, Math.max(0, mask.visible));
	ctx.save();
	ctx.globalCompositeOperation = "destination-in";
	ctx.fillStyle = "#000";
	ctx.beginPath();
	switch (mask.shape) {
		case "wipe-right":
			ctx.rect(0, 0, w * v, h);
			break;
		case "wipe-left":
			ctx.rect(w * (1 - v), 0, w * v, h);
			break;
		case "wipe-down":
			ctx.rect(0, 0, w, h * v);
			break;
		case "wipe-up":
			ctx.rect(0, h * (1 - v), w, h * v);
			break;
		case "iris":
			ctx.arc(w / 2, h / 2, (Math.hypot(w, h) / 2) * v, 0, Math.PI * 2);
			break;
		case "diamond": {
			const r = (w / 2 + h / 2) * v;
			ctx.moveTo(w / 2, h / 2 - r);
			ctx.lineTo(w / 2 + r, h / 2);
			ctx.lineTo(w / 2, h / 2 + r);
			ctx.lineTo(w / 2 - r, h / 2);
			ctx.closePath();
			break;
		}
		case "blinds": {
			const strips = 8;
			const strip = h / strips;
			for (let i = 0; i < strips; i++) ctx.rect(0, i * strip, w, strip * v);
			break;
		}
		case "open":
			ctx.rect((w * (1 - v)) / 2, 0, w * v, h);
			break;
	}
	ctx.fill();
	ctx.restore();
}

function applyMotionFx({
	ctx,
	frame,
	width,
	height,
	fx,
	clipSeconds,
	scratch,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	frame: OffscreenCanvas;
	width: number;
	height: number;
	fx: MotionFx;
	clipSeconds: number;
	scratch: Scratch;
}) {
	const rand = seededRandom(Math.floor(clipSeconds * FX_FPS) * 2654435761);

	if (fx.pixelate > 0.001 || fx.glitch > 0.001) {
		// Work from a copy of the frame, since we redraw into the same canvas.
		const { canvas: copy, ctx: copyCtx } = scratch("motion-copy", width, height);
		copyCtx.drawImage(frame, 0, 0);
		ctx.clearRect(0, 0, width, height);

		if (fx.pixelate > 0.001) {
			drawPixelated({
				ctx,
				src: copy,
				w: width,
				h: height,
				block: 2 + (width / 1080) * 70 * fx.pixelate,
				scratch,
			});
		} else {
			drawRgbSplit({
				ctx,
				src: copy,
				w: width,
				h: height,
				dx: width * 0.02 * fx.glitch,
				scratch,
			});
			drawSliceShift({
				ctx,
				src: copy,
				w: width,
				h: height,
				amount: width * 0.12 * fx.glitch,
				slices: 7,
				rand,
			});
		}
	}

	if (fx.flash > 0.001) {
		ctx.save();
		ctx.globalCompositeOperation = "source-atop";
		ctx.globalAlpha = Math.min(1, fx.flash);
		ctx.fillStyle = "#fff";
		ctx.fillRect(0, 0, width, height);
		ctx.restore();
	}

	if (fx.mask && fx.mask.visible < 0.999) {
		applyMask({ ctx, width, height, mask: fx.mask });
	}
}

function buildKey({
	frameKey,
	source,
	width,
	height,
	style,
	effect,
}: {
	frameKey: string | number;
	source: CanvasImageSource;
	width: number;
	height: number;
	style: FrameStyle;
	effect: EffectDefinition | undefined;
}): string {
	const grade = style.grade;
	const fx = style.motionFx;
	const animatedFrame =
		effect?.animated || hasMotionFx(fx)
			? Math.floor(style.clipSeconds * FX_FPS)
			: "";
	return [
		frameKey,
		getSourceId(source),
		width,
		height,
		grade
			? `${grade.filter}:${grade.intensity}:${grade.brightness}:${grade.contrast}:${grade.saturation}`
			: "",
		style.effect ? `${style.effect.id}:${style.effect.intensity}` : "",
		hasMotionFx(fx)
			? `${fx.flash.toFixed(3)}:${fx.glitch.toFixed(3)}:${fx.pixelate.toFixed(3)}:${fx.mask ? `${fx.mask.shape}${fx.mask.visible.toFixed(3)}` : ""}`
			: "",
		animatedFrame,
	].join("|");
}

/**
 * Returns `source` with grade, effect and transition fx applied, or `source`
 * itself when there is nothing to do.
 *
 * The compositor re-uploads a texture only when the source *object* changes,
 * so results alternate between two canvases per `owner` and are reused while
 * nothing changed.
 */
export function processSourceFrame({
	owner,
	source,
	width,
	height,
	frameKey,
	style,
}: {
	owner: object;
	source: CanvasImageSource;
	width: number;
	height: number;
	frameKey: string | number;
	style: FrameStyle;
}): CanvasImageSource {
	const effect = style.effect ? EFFECTS_BY_ID.get(style.effect.id) : undefined;
	const hasWork =
		!!style.grade ||
		(!!effect && (style.effect?.intensity ?? 0) > 0) ||
		hasMotionFx(style.motionFx);
	if (!hasWork || width <= 0 || height <= 0 || !supportsCanvasFilter()) {
		return source;
	}

	let state = frameStates.get(owner);
	if (!state) {
		state = {
			outputs: [null, null],
			index: 0,
			lastKey: null,
			current: null,
			scratch: new Map(),
		};
		frameStates.set(owner, state);
	}

	const key = buildKey({ frameKey, source, width, height, style, effect });
	if (state.lastKey === key && state.current) return state.current;

	const w = Math.round(width);
	const h = Math.round(height);
	const scratch = makeScratch(state);
	const nextIndex: 0 | 1 = state.index === 0 ? 1 : 0;
	const output = sized({ canvas: state.outputs[nextIndex], width: w, height: h });
	state.outputs[nextIndex] = output;
	const ctx = context2d(output);
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.globalAlpha = 1;
	ctx.globalCompositeOperation = "source-over";
	ctx.filter = "none";

	try {
		if (effect && style.effect && style.effect.intensity > 0) {
			const { canvas: graded, ctx: gradedCtx } = scratch("graded", w, h);
			drawGradedFrame({ ctx: gradedCtx, source, width: w, height: h, grade: style.grade });
			ctx.clearRect(0, 0, w, h);
			ctx.save();
			effect.draw({
				ctx,
				src: graded,
				w,
				h,
				t: style.clipSeconds,
				k: style.effect.intensity / 100,
				rand: seededRandom(
					Math.floor(style.clipSeconds * FX_FPS) * 2246822519 + 7,
				),
				scratch,
			});
			ctx.restore();
		} else {
			drawGradedFrame({ ctx, source, width: w, height: h, grade: style.grade });
		}

		if (hasMotionFx(style.motionFx)) {
			applyMotionFx({
				ctx,
				frame: output,
				width: w,
				height: h,
				fx: style.motionFx,
				clipSeconds: style.clipSeconds,
				scratch,
			});
		}
	} catch (error) {
		console.warn("[frame-fx] falling back to the unprocessed frame", error);
		return source;
	}

	state.index = nextIndex;
	state.current = output;
	state.lastKey = key;
	return output;
}
