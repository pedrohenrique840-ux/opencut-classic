import { BaseNode } from "./base-node";
import type { Effect, EffectPass } from "@/effects/types";
import type { Mask } from "@/masks/types";
import type { BlendMode, Transform } from "@/rendering";
import type { RetimeConfig, VisualElement } from "@/timeline";
import type { ClipMotion } from "@/motion";
import type { ColorGrade } from "@/color-grade";
import type { ClipEffect, MotionFx } from "@/frame-fx";

export interface VisualNodeParams {
	duration: number;
	timeOffset: number;
	trimStart: number;
	trimEnd: number;
	retime?: RetimeConfig;
	transform: Transform;
	animations?: VisualElement["animations"];
	opacity: number;
	blendMode?: BlendMode;
	effects?: Effect[];
	masks?: Mask[];
	/** In/out animations, transitions already merged in. */
	motion?: ClipMotion;
	/** Color filter + adjustments (video, image and sticker only). */
	colorGrade?: ColorGrade | null;
	/** Canvas video effect (video, image and sticker only). */
	clipEffect?: ClipEffect | null;
}

export interface ResolvedVisualNodeState {
	localTime: number;
	transform: Transform;
	opacity: number;
	effectPasses: EffectPass[][];
	/** Transition fx for the frame-fx stage (flash, glitch, pixelate). */
	motionFx?: MotionFx | null;
	/** Seconds since the clip started. */
	clipSeconds?: number;
}

export interface ResolvedVisualSourceNodeState extends ResolvedVisualNodeState {
	source: CanvasImageSource;
	sourceWidth: number;
	sourceHeight: number;
}

export abstract class VisualNode<
	Params extends VisualNodeParams = VisualNodeParams,
	Resolved extends ResolvedVisualNodeState = ResolvedVisualNodeState,
> extends BaseNode<Params, Resolved> {}
