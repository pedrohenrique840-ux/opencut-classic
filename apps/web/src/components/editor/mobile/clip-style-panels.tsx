"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Slider } from "@/components/ui/slider";
import { useEditor } from "@/editor/use-editor";
import { useElementSelection } from "@/timeline/hooks/element/use-element-selection";
import {
	isVisualElement,
	type TimelineElement,
	type TimelineTrack,
} from "@/timeline";
import type { ParamValues } from "@/params";
import { cn } from "@/utils/ui";
import {
	DEFAULT_ANIMATION_DURATION,
	DEFAULT_TRANSITION_DURATION,
	getNextTouchingElement,
	MAX_MOTION_DURATION,
	MIN_MOTION_DURATION,
	MOTION_CATEGORIES,
	MOTION_PARAM_KEYS,
	MOTION_PRESET_LABELS,
	type ClipMotion,
	computeMotionModifiers,
	DEFAULT_LOOP_SPEED,
	LOOP_PRESET_IDS,
	LOOP_PRESET_LABELS,
	type LoopPresetId,
	MAX_LOOP_SPEED,
	MIN_LOOP_SPEED,
	type MotionPresetId,
	readClipMotion,
	readTransition,
	TRANSITION_IDS,
	TRANSITION_LABELS,
	TRANSITION_PREVIEW_PRESET,
} from "@/motion";
import {
	DEFAULT_EFFECT_INTENSITY,
	EFFECT_CATEGORIES,
	EFFECT_CATEGORY_LABELS,
	EFFECT_PARAM_KEYS,
	EFFECTS,
	type EffectCategory,
	processSourceFrame,
	readClipEffect,
} from "@/frame-fx";
import {
	COLOR_ADJUSTMENTS,
	COLOR_FILTER_IDS,
	COLOR_FILTER_LABELS,
	COLOR_PARAM_KEYS,
	type ColorAdjustmentKey,
	type ColorFilterId,
	getColorFilterCss,
	readColorGradeForEditing,
} from "@/color-grade";

/* -------------------------------------------------------------------------- */
/*                                   Helpers                                  */
/* -------------------------------------------------------------------------- */

type SelectedClip = { element: TimelineElement; track: TimelineTrack };

/** The single selected clip, or null when nothing / several are selected. */
export function useSelectedClip(): SelectedClip | null {
	const editor = useEditor();
	const { selectedElements } = useElementSelection();
	// Re-render when the clip's params change.
	useEditor((e) => e.scenes.getActiveSceneOrNull());
	useEditor((e) => e.timeline.getPreviewTracks());

	if (selectedElements.length !== 1) return null;
	const [match] = editor.timeline.getElementsWithTracks({
		elements: selectedElements,
	});
	return match ?? null;
}

export function supportsMotion(element: TimelineElement): boolean {
	return isVisualElement(element);
}

export function supportsColorGrade(element: TimelineElement): boolean {
	return (
		element.type === "video" ||
		element.type === "image" ||
		element.type === "sticker"
	);
}

function useParamWriter({ clip }: { clip: SelectedClip }) {
	const editor = useEditor();
	const { element, track } = clip;

	const buildParams = (patch: ParamValues): ParamValues => ({
		...element.params,
		...patch,
	});

	return {
		/** Live update while dragging, not yet in undo history. */
		preview: (patch: ParamValues) => {
			editor.timeline.previewElements({
				updates: [
					{
						trackId: track.id,
						elementId: element.id,
						updates: { params: buildParams(patch) },
					},
				],
			});
		},
		/** Finish a drag: one undo step for the whole gesture. */
		commitPreview: (patch: ParamValues) => {
			editor.timeline.previewElements({
				updates: [
					{
						trackId: track.id,
						elementId: element.id,
						updates: { params: buildParams(patch) },
					},
				],
			});
			editor.timeline.commitPreview();
		},
		/** Immediate change with its own undo step. */
		commit: (patch: ParamValues) => {
			editor.timeline.updateElements({
				updates: [
					{
						trackId: track.id,
						elementId: element.id,
						patch: { params: buildParams(patch) },
					},
				],
			});
		},
	};
}

function Segmented<T extends string>({
	value,
	options,
	onChange,
}: {
	value: T;
	options: { value: T; label: string }[];
	onChange: (value: T) => void;
}) {
	return (
		<div className="bg-accent mx-4 grid auto-cols-fr grid-flow-col rounded-lg p-1">
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					onClick={() => onChange(option.value)}
					className={cn(
						"h-9 rounded-md text-sm font-medium transition-colors",
						value === option.value
							? "bg-background text-foreground shadow-sm"
							: "text-muted-foreground",
					)}
				>
					{option.label}
				</button>
			))}
		</div>
	);
}

function TileGrid({ children }: { children: ReactNode }) {
	return (
		<div className="grid grid-cols-4 gap-x-3 gap-y-4 px-4 pt-1 sm:grid-cols-6">
			{children}
		</div>
	);
}

function Tile({
	label,
	isActive,
	onClick,
	children,
}: {
	label: string;
	isActive: boolean;
	onClick: () => void;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			className="flex min-w-0 flex-col items-center gap-1.5 text-[0.72rem]"
		>
			<div
				className={cn(
					"relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl bg-neutral-800 transition-shadow",
					isActive
						? "ring-2 ring-white ring-offset-2 ring-offset-background"
						: "ring-0",
				)}
			>
				{children}
			</div>
			<span
				className={cn(
					"w-full truncate text-center leading-tight",
					isActive ? "text-foreground font-medium" : "text-muted-foreground",
				)}
			>
				{label}
			</span>
		</button>
	);
}

/** CapCut-style underlined tabs (Entrada / Saída / Combinação). */
function UnderlineTabs<T extends string>({
	value,
	options,
	onChange,
}: {
	value: T;
	options: { value: T; label: string }[];
	onChange: (value: T) => void;
}) {
	return (
		<div className="flex shrink-0 items-end gap-6 border-b px-4">
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					onClick={() => onChange(option.value)}
					className={cn(
						"relative pb-2.5 text-base transition-colors",
						value === option.value
							? "text-foreground font-semibold"
							: "text-muted-foreground",
					)}
				>
					{option.label}
					{value === option.value && (
						<span className="bg-primary absolute inset-x-1/4 bottom-0 h-[3px] rounded-full" />
					)}
				</button>
			))}
		</div>
	);
}

/** CapCut-style category row: plain words, the active one bold and white. */
function CategoryRow<T extends string>({
	value,
	options,
	onChange,
}: {
	value: T;
	options: { value: T; label: string }[];
	onChange: (value: T) => void;
}) {
	return (
		<div className="scrollbar-hidden flex shrink-0 gap-5 overflow-x-auto px-4">
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					onClick={() => onChange(option.value)}
					className={cn(
						"shrink-0 py-1 text-[0.95rem] whitespace-nowrap transition-colors",
						value === option.value
							? "text-foreground font-semibold"
							: "text-muted-foreground",
					)}
				>
					{option.label}
				</button>
			))}
		</div>
	);
}

function LabeledSlider({
	label,
	value,
	min,
	max,
	step,
	format,
	onChange,
	onCommit,
}: {
	label: string;
	value: number;
	min: number;
	max: number;
	step: number;
	format: (value: number) => string;
	onChange: (value: number) => void;
	onCommit: (value: number) => void;
}) {
	return (
		<div className="flex flex-col gap-1 px-4">
			<div className="flex items-center justify-between text-sm">
				<span>{label}</span>
				<span className="text-muted-foreground font-mono tabular-nums">
					{format(value)}
				</span>
			</div>
			<Slider
				value={[value]}
				min={min}
				max={max}
				step={step}
				onValueChange={([next]) => {
					if (next !== undefined) onChange(next);
				}}
				onValueCommit={([next]) => {
					if (next !== undefined) onCommit(next);
				}}
			/>
		</div>
	);
}

/** Local slider state that follows the stored value when not dragging. */
function useDraftNumber(stored: number) {
	const [draft, setDraft] = useState(stored);
	useEffect(() => setDraft(stored), [stored]);
	return [draft, setDraft] as const;
}

function EmptyState({ children }: { children: ReactNode }) {
	return (
		<div className="text-muted-foreground flex h-full items-center justify-center px-8 text-center text-sm">
			{children}
		</div>
	);
}

function formatSeconds(value: number): string {
	return `${value.toFixed(1)}s`;
}

/* -------------------------------------------------------------------------- */
/*                              Motion previews                               */
/* -------------------------------------------------------------------------- */

/**
 * One requestAnimationFrame loop drives every preview tile, writing styles
 * straight to the DOM so dozens of tiles don't re-render React each frame.
 */
type PreviewTick = (seconds: number) => void;
const previewTicks = new Set<PreviewTick>();
let previewFrame: number | null = null;

function runPreviewLoop() {
	const seconds = performance.now() / 1000;
	for (const tick of previewTicks) tick(seconds);
	previewFrame = previewTicks.size > 0 ? requestAnimationFrame(runPreviewLoop) : null;
}

function usePreviewTick(tick: PreviewTick | null) {
	const tickRef = useRef(tick);
	tickRef.current = tick;
	const enabled = tick !== null;
	useEffect(() => {
		if (!enabled) return;
		const wrapped: PreviewTick = (seconds) => tickRef.current?.(seconds);
		previewTicks.add(wrapped);
		if (previewFrame === null) previewFrame = requestAnimationFrame(runPreviewLoop);
		return () => {
			previewTicks.delete(wrapped);
		};
	}, [enabled]);
}

const PREVIEW_SIZE = 64;
const PREVIEW_CYCLE = 2;
const PREVIEW_PHASE = 0.8;

let samplePhotoUrl: string | null = null;

/** The sample photo shown in tiles, rendered once from the effect thumb scene. */
function getSamplePhotoUrl(): string | null {
	if (samplePhotoUrl) return samplePhotoUrl;
	if (typeof document === "undefined") return null;
	const source = getThumbSource();
	if (!source) return null;
	const canvas = document.createElement("canvas");
	canvas.width = source.width;
	canvas.height = source.height;
	canvas.getContext("2d")?.drawImage(source, 0, 0);
	samplePhotoUrl = canvas.toDataURL("image/jpeg", 0.85);
	return samplePhotoUrl;
}

function maskStyle(
	mask: { shape: string; visible: number } | null,
): Partial<CSSStyleDeclaration> {
	if (!mask) return { clipPath: "", maskImage: "", webkitMaskImage: "" };
	const v = Math.max(0, Math.min(1, mask.visible));
	const hidden = (1 - v) * 100;
	const r = v * 100;
	const clip: Record<string, string> = {
		"wipe-right": `inset(0 ${hidden}% 0 0)`,
		"wipe-left": `inset(0 0 0 ${hidden}%)`,
		"wipe-down": `inset(0 0 ${hidden}% 0)`,
		"wipe-up": `inset(${hidden}% 0 0 0)`,
		iris: `circle(${v * 71}% at 50% 50%)`,
		diamond: `polygon(50% ${50 - r}%, ${50 + r}% 50%, 50% ${50 + r}%, ${50 - r}% 50%)`,
		open: `inset(0 ${hidden / 2}% 0 ${hidden / 2}%)`,
	};
	if (mask.shape === "blinds") {
		const band = 12.5 * v;
		const gradient = `repeating-linear-gradient(to bottom, #000 0, #000 ${band}%, transparent ${band}%, transparent 12.5%)`;
		return { clipPath: "", maskImage: gradient, webkitMaskImage: gradient };
	}
	return { clipPath: clip[mask.shape] ?? "", maskImage: "", webkitMaskImage: "" };
}

/**
 * Tile preview: a photo moved by the real motion math (the same function the
 * renderer uses), like CapCut's animation thumbnails. Only the selected tile
 * plays, so a long grid stays smooth.
 */
function MotionPreview({
	motion,
	isOut,
	animate = true,
}: {
	motion: ClipMotion | null;
	isOut?: boolean;
	animate?: boolean;
}) {
	const imageRef = useRef<HTMLImageElement>(null);
	const photo = getSamplePhotoUrl();

	usePreviewTick(
		motion && animate
			? (seconds) => {
					const image = imageRef.current;
					if (!image) return;
					const isLoop = !!motion.loop;
					const t = isLoop ? seconds : seconds % PREVIEW_CYCLE;
					// Out-animations play at the end of a short fake clip.
					const clipSeconds = isOut
						? t + (2 * PREVIEW_PHASE - PREVIEW_CYCLE)
						: t;
					const m = computeMotionModifiers({
						motion,
						clipSeconds: isLoop ? t : Math.max(0, clipSeconds),
						durationSeconds: isLoop ? 1000 : 2 * PREVIEW_PHASE,
						canvasWidth: PREVIEW_SIZE,
						canvasHeight: PREVIEW_SIZE,
					});
					const hiddenAfterOut = isOut && clipSeconds > 2 * PREVIEW_PHASE;
					image.style.opacity = hiddenAfterOut ? "0" : String(m.opacity);
					image.style.transform = `translate(${m.offsetX}px, ${m.offsetY}px) rotate(${m.rotate}deg) scale(${m.scale * m.stretchX}, ${m.scale * m.stretchY})`;
					image.style.filter = `blur(${(m.blur + m.pixelate) * 3}px) brightness(${1 + m.flash * 2.5})${m.glitch > 0.05 ? " hue-rotate(90deg) saturate(3)" : ""}`;
					Object.assign(image.style, maskStyle(m.mask));
				}
			: null,
	);

	// Reset to the still photo when the tile stops playing.
	useEffect(() => {
		const image = imageRef.current;
		if (animate || !image) return;
		image.style.opacity = "1";
		image.style.transform = "";
		image.style.filter = "";
		Object.assign(image.style, maskStyle(null));
	}, [animate]);

	if (!motion) {
		return <span className="text-muted-foreground text-2xl">⊘</span>;
	}
	if (!photo) return null;
	return (
		// eslint-disable-next-line @next/next/no-img-element -- generated data URL
		<img
			ref={imageRef}
			src={photo}
			alt=""
			draggable={false}
			className="size-full object-cover"
		/>
	);
}

function phaseMotion({
	preset,
	isOut,
}: {
	preset: MotionPresetId;
	isOut: boolean;
}): ClipMotion | null {
	if (preset === "none") return null;
	const phase = { type: preset, duration: PREVIEW_PHASE };
	return isOut ? { out: phase } : { in: phase };
}

/* -------------------------------------------------------------------------- */
/*                               Animation panel                              */
/* -------------------------------------------------------------------------- */

type AnimationPhase = "in" | "out" | "loop";
type MotionCategoryId = (typeof MOTION_CATEGORIES)[number]["id"];

export function AnimationPanel() {
	const clip = useSelectedClip();
	const [phase, setPhase] = useState<AnimationPhase>("in");
	const [category, setCategory] = useState<MotionCategoryId>("trending");

	if (!clip || !supportsMotion(clip.element)) {
		return <EmptyState>Selecione um clipe, texto ou sticker.</EmptyState>;
	}

	return (
		<div className="flex h-full flex-col gap-3">
			<UnderlineTabs
				value={phase}
				onChange={setPhase}
				options={[
					{ value: "in", label: "Entrada" },
					{ value: "out", label: "Saída" },
					{ value: "loop", label: "Combinação" },
				]}
			/>
			{phase === "loop" ? (
				<LoopAnimationContent key={clip.element.id} clip={clip} />
			) : (
				<PhaseAnimationContent
					key={`${clip.element.id}-${phase}`}
					clip={clip}
					phase={phase}
					category={category}
					onCategoryChange={setCategory}
				/>
			)}
		</div>
	);
}

function PhaseAnimationContent({
	clip,
	phase,
	category,
	onCategoryChange,
}: {
	clip: SelectedClip;
	phase: "in" | "out";
	category: MotionCategoryId;
	onCategoryChange: (category: MotionCategoryId) => void;
}) {
	const writer = useParamWriter({ clip });
	const motion = readClipMotion({ params: clip.element.params });
	const current = motion[phase];
	const typeKey =
		phase === "in" ? MOTION_PARAM_KEYS.inType : MOTION_PARAM_KEYS.outType;
	const durationKey =
		phase === "in"
			? MOTION_PARAM_KEYS.inDuration
			: MOTION_PARAM_KEYS.outDuration;
	const [duration, setDuration] = useDraftNumber(
		current?.duration ?? DEFAULT_ANIMATION_DURATION,
	);
	const presets: readonly MotionPresetId[] =
		MOTION_CATEGORIES.find((entry) => entry.id === category)?.presets ?? [];
	const isOut = phase === "out";

	return (
		<>
			<CategoryRow
				value={category}
				onChange={onCategoryChange}
				options={MOTION_CATEGORIES.map((entry) => ({
					value: entry.id,
					label: entry.label,
				}))}
			/>

			<div className="min-h-0 flex-1 overflow-y-auto pt-1 pb-3">
				<TileGrid>
					<Tile
						label="Nenhum"
						isActive={!current}
						onClick={() => writer.commit({ [typeKey]: "none" })}
					>
						<MotionPreview motion={null} />
					</Tile>
					{presets.map((preset) => (
						<Tile
							key={preset}
							label={MOTION_PRESET_LABELS[preset]}
							isActive={current?.type === preset}
							onClick={() =>
								writer.commit({
									[typeKey]: preset,
									[durationKey]: duration,
								})
							}
						>
							<MotionPreview
								motion={phaseMotion({ preset, isOut })}
								isOut={isOut}
								animate={current?.type === preset}
							/>
						</Tile>
					))}
				</TileGrid>
			</div>

			{current && (
				<div className="shrink-0 border-t pt-3 pb-3">
					<LabeledSlider
						label="Duração"
						value={duration}
						min={MIN_MOTION_DURATION}
						max={MAX_MOTION_DURATION}
						step={0.1}
						format={formatSeconds}
						onChange={(value) => {
							setDuration(value);
							writer.preview({ [durationKey]: value });
						}}
						onCommit={(value) =>
							writer.commitPreview({ [durationKey]: value })
						}
					/>
				</div>
			)}
		</>
	);
}

function LoopAnimationContent({ clip }: { clip: SelectedClip }) {
	const writer = useParamWriter({ clip });
	const loop = readClipMotion({ params: clip.element.params }).loop;
	const [speed, setSpeed] = useDraftNumber(loop?.speed ?? DEFAULT_LOOP_SPEED);

	return (
		<>
			<p className="text-muted-foreground shrink-0 px-4 text-xs">
				Fica repetindo durante o clipe inteiro.
			</p>
			<div className="min-h-0 flex-1 overflow-y-auto pt-1 pb-3">
				<TileGrid>
					{LOOP_PRESET_IDS.map((preset: LoopPresetId) => (
						<Tile
							key={preset}
							label={preset === "none" ? "Nenhum" : LOOP_PRESET_LABELS[preset]}
							isActive={(loop?.type ?? "none") === preset}
							onClick={() =>
								writer.commit({
									[MOTION_PARAM_KEYS.loopType]: preset,
									[MOTION_PARAM_KEYS.loopSpeed]: speed,
								})
							}
						>
							<MotionPreview
								motion={
									preset === "none"
										? null
										: { loop: { type: preset, speed: 1 } }
								}
								animate={loop?.type === preset}
							/>
						</Tile>
					))}
				</TileGrid>
			</div>

			{loop && (
				<div className="shrink-0 border-t pt-3 pb-3">
					<LabeledSlider
						label="Velocidade"
						value={speed}
						min={MIN_LOOP_SPEED}
						max={MAX_LOOP_SPEED}
						step={0.05}
						format={(value) => `${value.toFixed(2)}x`}
						onChange={(value) => {
							setSpeed(value);
							writer.preview({ [MOTION_PARAM_KEYS.loopSpeed]: value });
						}}
						onCommit={(value) =>
							writer.commitPreview({ [MOTION_PARAM_KEYS.loopSpeed]: value })
						}
					/>
				</div>
			)}
		</>
	);
}

/* -------------------------------------------------------------------------- */
/*                              Transition panel                              */
/* -------------------------------------------------------------------------- */

export function TransitionPanel() {
	const clip = useSelectedClip();

	if (!clip || !supportsMotion(clip.element)) {
		return <EmptyState>Selecione um clipe na timeline.</EmptyState>;
	}

	const next = getNextTouchingElement({
		elements: clip.track.elements,
		element: clip.element,
	});
	if (!next) {
		return (
			<EmptyState>
				A transição fica entre este clipe e o próximo. Coloque outro clipe
				logo depois deste, sem espaço vazio, na mesma faixa.
			</EmptyState>
		);
	}

	return <TransitionPanelContent key={clip.element.id} clip={clip} />;
}

function TransitionPanelContent({ clip }: { clip: SelectedClip }) {
	const editor = useEditor();
	const writer = useParamWriter({ clip });
	const transition = readTransition({ params: clip.element.params });
	const [duration, setDuration] = useDraftNumber(
		transition?.duration ?? DEFAULT_TRANSITION_DURATION,
	);

	const applyToAll = () => {
		const type = transition?.type ?? "none";
		const updates = clip.track.elements
			.filter(
				(element) =>
					getNextTouchingElement({ elements: clip.track.elements, element }) !==
					null,
			)
			.map((element) => ({
				trackId: clip.track.id,
				elementId: element.id,
				patch: {
					params: {
						...element.params,
						[MOTION_PARAM_KEYS.transitionType]: type,
						[MOTION_PARAM_KEYS.transitionDuration]: duration,
					},
				},
			}));
		editor.timeline.updateElements({ updates });
		toast.success(`Aplicado em ${updates.length} cortes`, { duration: 1500 });
	};

	return (
		<div className="flex h-full flex-col gap-4 overflow-y-auto pb-4">
			<p className="text-muted-foreground px-4 text-xs">
				Entre este clipe e o próximo.
			</p>

			<TileGrid>
				{TRANSITION_IDS.map((id) => (
					<Tile
						key={id}
						label={TRANSITION_LABELS[id]}
						isActive={(transition?.type ?? "none") === id}
						onClick={() =>
							writer.commit({
								[MOTION_PARAM_KEYS.transitionType]: id,
								[MOTION_PARAM_KEYS.transitionDuration]: duration,
							})
						}
					>
						<MotionPreview
							motion={phaseMotion({
								preset: TRANSITION_PREVIEW_PRESET[id],
								isOut: false,
							})}
							animate={(transition?.type ?? "none") === id}
						/>
					</Tile>
				))}
			</TileGrid>

			{transition && (
				<>
					<LabeledSlider
						label="Duração"
						value={duration}
						min={0.2}
						max={MAX_MOTION_DURATION}
						step={0.1}
						format={formatSeconds}
						onChange={(value) => {
							setDuration(value);
							writer.preview({
								[MOTION_PARAM_KEYS.transitionDuration]: value,
							});
						}}
						onCommit={(value) =>
							writer.commitPreview({
								[MOTION_PARAM_KEYS.transitionDuration]: value,
							})
						}
					/>
					<button
						type="button"
						onClick={applyToAll}
						className="bg-accent mx-4 h-11 rounded-lg text-sm font-medium active:opacity-70"
					>
						Aplicar em todos os cortes
					</button>
				</>
			)}
		</div>
	);
}

/* -------------------------------------------------------------------------- */
/*                                Filter panel                                */
/* -------------------------------------------------------------------------- */

const FILTER_SWATCH =
	"linear-gradient(135deg, #f4a261 0%, #e76f51 30%, #2a9d8f 65%, #264653 100%)";

type FilterTab = "filters" | "adjust";

export function FilterPanel() {
	const clip = useSelectedClip();
	const [tab, setTab] = useState<FilterTab>("filters");

	if (!clip || !supportsColorGrade(clip.element)) {
		return <EmptyState>Filtros funcionam em vídeos, imagens e stickers.</EmptyState>;
	}

	return (
		<FilterPanelContent
			key={clip.element.id}
			clip={clip}
			tab={tab}
			onTabChange={setTab}
		/>
	);
}

function FilterPanelContent({
	clip,
	tab,
	onTabChange,
}: {
	clip: SelectedClip;
	tab: FilterTab;
	onTabChange: (tab: FilterTab) => void;
}) {
	const writer = useParamWriter({ clip });
	const grade = readColorGradeForEditing({ params: clip.element.params });
	const [intensity, setIntensity] = useDraftNumber(grade.intensity);

	return (
		<div className="flex h-full flex-col gap-4 overflow-y-auto pb-4">
			<Segmented
				value={tab}
				onChange={onTabChange}
				options={[
					{ value: "filters", label: "Filtros" },
					{ value: "adjust", label: "Ajustes" },
				]}
			/>

			{tab === "filters" ? (
				<>
					<TileGrid>
						{COLOR_FILTER_IDS.map((filter: ColorFilterId) => (
							<Tile
								key={filter}
								label={COLOR_FILTER_LABELS[filter]}
								isActive={grade.filter === filter}
								onClick={() =>
									writer.commit({ [COLOR_PARAM_KEYS.filter]: filter })
								}
							>
								<div
									className="size-full"
									style={{
										background: FILTER_SWATCH,
										filter: getColorFilterCss({ filter }),
									}}
								/>
							</Tile>
						))}
					</TileGrid>

					{grade.filter !== "none" && (
						<LabeledSlider
							label="Intensidade"
							value={intensity}
							min={0}
							max={100}
							step={1}
							format={(value) => `${Math.round(value)}`}
							onChange={(value) => {
								setIntensity(value);
								writer.preview({ [COLOR_PARAM_KEYS.intensity]: value });
							}}
							onCommit={(value) =>
								writer.commitPreview({ [COLOR_PARAM_KEYS.intensity]: value })
							}
						/>
					)}
				</>
			) : (
				<AdjustmentSliders
					writer={writer}
					values={{
						brightness: grade.brightness,
						contrast: grade.contrast,
						saturation: grade.saturation,
					}}
				/>
			)}
		</div>
	);
}

function AdjustmentSliders({
	writer,
	values,
}: {
	writer: ReturnType<typeof useParamWriter>;
	values: Record<ColorAdjustmentKey, number>;
}) {
	const isChanged = Object.values(values).some((value) => value !== 0);

	return (
		<div className="flex flex-col gap-5">
			{COLOR_ADJUSTMENTS.map(({ key, label }) => (
				<AdjustmentSlider
					key={key}
					label={label}
					paramKey={COLOR_PARAM_KEYS[key]}
					stored={values[key]}
					writer={writer}
				/>
			))}
			{isChanged && (
				<button
					type="button"
					onClick={() =>
						writer.commit({
							[COLOR_PARAM_KEYS.brightness]: 0,
							[COLOR_PARAM_KEYS.contrast]: 0,
							[COLOR_PARAM_KEYS.saturation]: 0,
						})
					}
					className="bg-accent mx-4 h-11 rounded-lg text-sm font-medium active:opacity-70"
				>
					Redefinir ajustes
				</button>
			)}
		</div>
	);
}

function AdjustmentSlider({
	label,
	paramKey,
	stored,
	writer,
}: {
	label: string;
	paramKey: string;
	stored: number;
	writer: ReturnType<typeof useParamWriter>;
}) {
	const [value, setValue] = useDraftNumber(stored);
	return (
		<LabeledSlider
			label={label}
			value={value}
			min={-100}
			max={100}
			step={1}
			format={(next) => (next > 0 ? `+${Math.round(next)}` : `${Math.round(next)}`)}
			onChange={(next) => {
				setValue(next);
				writer.preview({ [paramKey]: next });
			}}
			onCommit={(next) => writer.commitPreview({ [paramKey]: next })}
		/>
	);
}

/* -------------------------------------------------------------------------- */
/*                                Effects panel                               */
/* -------------------------------------------------------------------------- */

const THUMB_SOURCE_SIZE = 144;
let thumbSource: OffscreenCanvas | null = null;

/** A tiny landscape scene so every effect has something to show. */
function getThumbSource(): OffscreenCanvas | null {
	if (thumbSource) return thumbSource;
	if (typeof OffscreenCanvas === "undefined") return null;
	const size = THUMB_SOURCE_SIZE;
	const canvas = new OffscreenCanvas(size, size);
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;
	const sky = ctx.createLinearGradient(0, 0, 0, size);
	sky.addColorStop(0, "#4cc9f0");
	sky.addColorStop(0.6, "#f8a5c2");
	sky.addColorStop(1, "#f6bd60");
	ctx.fillStyle = sky;
	ctx.fillRect(0, 0, size, size);
	ctx.fillStyle = "#ffd166";
	ctx.beginPath();
	ctx.arc(size * 0.68, size * 0.42, size * 0.14, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = "#2a9d8f";
	ctx.beginPath();
	ctx.moveTo(0, size * 0.78);
	ctx.lineTo(size * 0.35, size * 0.5);
	ctx.lineTo(size * 0.7, size * 0.8);
	ctx.lineTo(size, size * 0.62);
	ctx.lineTo(size, size);
	ctx.lineTo(0, size);
	ctx.fill();
	ctx.fillStyle = "#264653";
	ctx.fillRect(0, size * 0.88, size, size * 0.12);
	thumbSource = canvas;
	return canvas;
}

function EffectThumb({
	effectId,
	animate,
}: {
	effectId: string | null;
	animate: boolean;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const ownerRef = useRef({});

	const paint = (seconds: number) => {
		const canvas = canvasRef.current;
		const source = getThumbSource();
		const ctx = canvas?.getContext("2d");
		if (!canvas || !source || !ctx) return;
		const frame = processSourceFrame({
			owner: ownerRef.current,
			source,
			width: THUMB_SOURCE_SIZE,
			height: THUMB_SOURCE_SIZE,
			frameKey: "thumb",
			style: {
				effect: effectId
					? { id: effectId, intensity: DEFAULT_EFFECT_INTENSITY + 10 }
					: null,
				clipSeconds: seconds,
			},
		});
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
	};

	// Paint a still frame once per effect; animation runs through the ticker.
	// eslint-disable-next-line react-hooks/exhaustive-deps
	useEffect(() => paint(0.6), [effectId]);
	usePreviewTick(animate ? paint : null);

	return (
		<canvas
			ref={canvasRef}
			width={THUMB_SOURCE_SIZE}
			height={THUMB_SOURCE_SIZE}
			className="size-full"
		/>
	);
}

type EffectTab = EffectCategory | "all";

export function EffectsPanel() {
	const clip = useSelectedClip();
	const [tab, setTab] = useState<EffectTab>("all");

	if (!clip || !supportsColorGrade(clip.element)) {
		return (
			<EmptyState>Efeitos funcionam em vídeos, imagens e stickers.</EmptyState>
		);
	}

	return (
		<EffectsPanelContent
			key={clip.element.id}
			clip={clip}
			tab={tab}
			onTabChange={setTab}
		/>
	);
}

function EffectsPanelContent({
	clip,
	tab,
	onTabChange,
}: {
	clip: SelectedClip;
	tab: EffectTab;
	onTabChange: (tab: EffectTab) => void;
}) {
	const writer = useParamWriter({ clip });
	const current = readClipEffect({ params: clip.element.params });
	const [intensity, setIntensity] = useDraftNumber(
		current?.intensity ?? DEFAULT_EFFECT_INTENSITY,
	);
	const visible =
		tab === "all" ? EFFECTS : EFFECTS.filter((effect) => effect.category === tab);
	const tabs: { value: EffectTab; label: string }[] = [
		{ value: "all", label: "Todos" },
		...EFFECT_CATEGORIES.map((category) => ({
			value: category,
			label: EFFECT_CATEGORY_LABELS[category],
		})),
	];

	return (
		<div className="flex h-full flex-col gap-3 pb-4">
			<div className="scrollbar-hidden flex shrink-0 gap-1 overflow-x-auto px-4">
				{tabs.map((option) => (
					<button
						key={option.value}
						type="button"
						onClick={() => onTabChange(option.value)}
						className={cn(
							"h-9 shrink-0 rounded-full px-3.5 text-sm transition-colors",
							tab === option.value
								? "bg-foreground text-background font-medium"
								: "bg-accent text-foreground",
						)}
					>
						{option.label}
					</button>
				))}
			</div>

			{current && (
				<LabeledSlider
					label="Intensidade"
					value={intensity}
					min={0}
					max={100}
					step={1}
					format={(value) => `${Math.round(value)}`}
					onChange={(value) => {
						setIntensity(value);
						writer.preview({ [EFFECT_PARAM_KEYS.intensity]: value });
					}}
					onCommit={(value) =>
						writer.commitPreview({ [EFFECT_PARAM_KEYS.intensity]: value })
					}
				/>
			)}

			<div className="min-h-0 flex-1 overflow-y-auto pt-1">
				<TileGrid>
					<Tile
						label="Nenhum"
						isActive={!current}
						onClick={() => writer.commit({ [EFFECT_PARAM_KEYS.type]: "none" })}
					>
						<span className="text-muted-foreground text-xl">⊘</span>
					</Tile>
					{visible.map((effect) => (
						<Tile
							key={effect.id}
							label={effect.label}
							isActive={current?.id === effect.id}
							onClick={() =>
								writer.commit({
									[EFFECT_PARAM_KEYS.type]: effect.id,
									[EFFECT_PARAM_KEYS.intensity]: intensity,
								})
							}
						>
							<EffectThumb
								effectId={effect.id}
								animate={current?.id === effect.id && effect.animated}
							/>
						</Tile>
					))}
				</TileGrid>
			</div>
		</div>
	);
}
