"use client";

import { type ReactNode, useEffect, useState } from "react";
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
	MOTION_PARAM_KEYS,
	MOTION_PRESET_IDS,
	MOTION_PRESET_LABELS,
	type MotionPresetId,
	readClipMotion,
	readTransition,
	TRANSITION_IDS,
	TRANSITION_LABELS,
	type TransitionId,
} from "@/motion";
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
		<div className="grid grid-cols-4 gap-2 px-4 sm:grid-cols-6">{children}</div>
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
			className="flex flex-col items-center gap-1.5 text-[0.7rem]"
		>
			<div
				className={cn(
					"bg-accent relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg ring-2 transition-shadow",
					isActive ? "ring-primary" : "ring-transparent",
				)}
			>
				{children}
			</div>
			<span
				className={cn(
					"w-full truncate text-center leading-tight",
					isActive ? "text-primary font-medium" : "text-foreground",
				)}
			>
				{label}
			</span>
		</button>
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

const MOTION_PREVIEW_CSS = `
@keyframes oc-fade { 0%,15% { opacity: 0 } 60%,100% { opacity: 1 } }
@keyframes oc-zoom-in { 0%,15% { transform: scale(.4); opacity: 0 } 60%,100% { transform: scale(1); opacity: 1 } }
@keyframes oc-zoom-out { 0%,15% { transform: scale(1.7); opacity: 0 } 60%,100% { transform: scale(1); opacity: 1 } }
@keyframes oc-slide-left { 0%,15% { transform: translateX(160%) } 60%,100% { transform: none } }
@keyframes oc-slide-right { 0%,15% { transform: translateX(-160%) } 60%,100% { transform: none } }
@keyframes oc-slide-up { 0%,15% { transform: translateY(160%) } 60%,100% { transform: none } }
@keyframes oc-slide-down { 0%,15% { transform: translateY(-160%) } 60%,100% { transform: none } }
@keyframes oc-spin { 0%,15% { transform: rotate(-180deg) scale(.5); opacity: 0 } 60%,100% { transform: none; opacity: 1 } }
@keyframes oc-blur { 0%,15% { filter: blur(6px); opacity: .6 } 60%,100% { filter: none; opacity: 1 } }
`;

function MotionPreview({
	preset,
	reverse,
}: {
	preset: MotionPresetId;
	reverse?: boolean;
}) {
	if (preset === "none") {
		return <span className="text-muted-foreground text-xl">⊘</span>;
	}
	return (
		<div
			className="bg-primary size-1/3 rounded-sm"
			style={{
				animation: `oc-${preset} 1.6s ease-out infinite`,
				animationDirection: reverse ? "reverse" : "normal",
			}}
		/>
	);
}

/* -------------------------------------------------------------------------- */
/*                               Animation panel                              */
/* -------------------------------------------------------------------------- */

type AnimationPhase = "in" | "out";

export function AnimationPanel() {
	const clip = useSelectedClip();
	const [phase, setPhase] = useState<AnimationPhase>("in");

	if (!clip || !supportsMotion(clip.element)) {
		return <EmptyState>Selecione um clipe, texto ou sticker.</EmptyState>;
	}

	return (
		<AnimationPanelContent
			key={clip.element.id}
			clip={clip}
			phase={phase}
			onPhaseChange={setPhase}
		/>
	);
}

function AnimationPanelContent({
	clip,
	phase,
	onPhaseChange,
}: {
	clip: SelectedClip;
	phase: AnimationPhase;
	onPhaseChange: (phase: AnimationPhase) => void;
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

	return (
		<div className="flex h-full flex-col gap-4 overflow-y-auto pb-4">
			<style>{MOTION_PREVIEW_CSS}</style>
			<Segmented
				value={phase}
				onChange={onPhaseChange}
				options={[
					{ value: "in", label: "Entrada" },
					{ value: "out", label: "Saída" },
				]}
			/>

			<TileGrid>
				{MOTION_PRESET_IDS.map((preset) => (
					<Tile
						key={preset}
						label={MOTION_PRESET_LABELS[preset]}
						isActive={(current?.type ?? "none") === preset}
						onClick={() =>
							writer.commit({
								[typeKey]: preset,
								[durationKey]: duration,
							})
						}
					>
						<MotionPreview preset={preset} reverse={phase === "out"} />
					</Tile>
				))}
			</TileGrid>

			{current && (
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
					onCommit={(value) => writer.commitPreview({ [durationKey]: value })}
				/>
			)}
		</div>
	);
}

/* -------------------------------------------------------------------------- */
/*                              Transition panel                              */
/* -------------------------------------------------------------------------- */

const TRANSITION_PREVIEW: Record<TransitionId, MotionPresetId> = {
	none: "none",
	fade: "fade",
	zoom: "zoom-out",
	"slide-left": "slide-left",
	"slide-right": "slide-right",
	"slide-up": "slide-up",
	"slide-down": "slide-down",
	spin: "spin",
	blur: "blur",
};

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
			<style>{MOTION_PREVIEW_CSS}</style>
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
						<MotionPreview preset={TRANSITION_PREVIEW[id]} />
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
