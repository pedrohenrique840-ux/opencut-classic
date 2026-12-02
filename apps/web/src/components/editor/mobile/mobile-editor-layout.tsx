"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
	ArrowLeft01Icon,
	ArrowTurnBackwardIcon,
	Cancel01Icon,
	ClosedCaptionIcon,
	ColorsIcon,
	Copy01Icon,
	Delete02Icon,
	Folder03Icon,
	Happy01Icon,
	HeadphonesIcon,
	MagicWand05Icon,
	PauseIcon,
	PlayIcon,
	ScissorIcon,
	Settings01Icon,
	SlidersHorizontalIcon,
	StarsIcon,
	TextIcon,
	TransitionTopIcon,
	ViewOffSlashIcon,
	VolumeOffIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { invokeAction } from "@/actions";
import type { EditorCore } from "@/core";
import { useEditor } from "@/editor/use-editor";
import { Timeline } from "@/timeline/components";
import { type MediaTime, mediaTimeToSeconds } from "@/wasm";
import { cn } from "@/utils/ui";
import {
	type Tab,
	useAssetsPanelStore,
} from "@/components/editor/panels/assets/assets-panel-store";
import { AssetsPanelView } from "@/components/editor/panels/assets";
import { PropertiesPanel } from "@/components/editor/panels/properties";
import {
	AnimationPanel,
	EffectsPanel,
	FilterPanel,
	supportsColorGrade,
	supportsMotion,
	TransitionPanel,
	useSelectedClip,
} from "./clip-style-panels";

type ClipSheetKind =
	| "properties"
	| "animation"
	| "transition"
	| "effects"
	| "filters";

type OpenSheet = { kind: "assets"; tab: Tab } | { kind: ClipSheetKind } | null;

const CLIP_SHEET_TITLES: Record<ClipSheetKind, string> = {
	properties: "Editar",
	animation: "Animação",
	transition: "Transição",
	effects: "Efeitos",
	filters: "Filtros",
};

const ASSET_TOOLS: { tab: Tab; label: string; icon: IconSvgElement }[] = [
	{ tab: "media", label: "Mídia", icon: Folder03Icon },
	{ tab: "sounds", label: "Áudio", icon: HeadphonesIcon },
	{ tab: "text", label: "Texto", icon: TextIcon },
	{ tab: "stickers", label: "Stickers", icon: Happy01Icon },
	{ tab: "effects", label: "Efeitos", icon: MagicWand05Icon },
	{ tab: "captions", label: "Legendas", icon: ClosedCaptionIcon },
	{ tab: "settings", label: "Projeto", icon: Settings01Icon },
];

/**
 * Phone layout, modelled after mobile editors like CapCut:
 *
 *   ┌───────────────┐
 *   │    preview    │
 *   ├───────────────┤
 *   │ time ▶ ↶ ↷    │  playback bar
 *   ├───────────────┤
 *   │   timeline    │  pan / pinch / long-press to move
 *   ├───────────────┤
 *   │ bottom tools  │  asset tools, or clip actions when something is selected
 *   └───────────────┘
 *
 * Asset libraries and clip properties open as a bottom sheet that leaves the
 * preview visible, so changes can be seen while they are made.
 */
/**
 * The clip a tool should act on when nothing is selected: the topmost video,
 * image or sticker under the playhead, else the first one in the project.
 */
function findClipForEffects(
	editor: EditorCore,
): { trackId: string; elementId: string } | null {
	const tracks = editor.scenes.getActiveSceneOrNull()?.tracks;
	if (!tracks) return null;
	const time = editor.playback.getCurrentTime();
	const ordered = [...tracks.overlay, tracks.main];
	let fallback: { trackId: string; elementId: string } | null = null;
	for (const track of ordered) {
		for (const element of track.elements) {
			if (!supportsColorGrade(element)) continue;
			const ref = { trackId: track.id, elementId: element.id };
			fallback ??= ref;
			const end = element.startTime + element.duration;
			if (element.startTime <= time && time < end) return ref;
		}
	}
	return fallback;
}

export function MobileEditorLayout({ preview }: { preview: ReactNode }) {
	const editor = useEditor();
	const [sheet, setSheet] = useState<OpenSheet>(null);
	const setActiveTab = useAssetsPanelStore((s) => s.setActiveTab);
	const selectedCount = useEditor(
		(e) => e.selection.getSelectedElements().length,
	);
	const hasSelection = selectedCount > 0;

	// Clip panels only make sense while something is selected.
	useEffect(() => {
		if (!hasSelection && sheet && sheet.kind !== "assets") setSheet(null);
	}, [hasSelection, sheet]);

	const openAssets = (tab: Tab) => {
		// Like CapCut: "Efeitos" applies video effects to the clip at the playhead.
		if (tab === "effects") {
			const clip = findClipForEffects(editor);
			if (!clip) {
				toast("Adicione um vídeo ou imagem primeiro", { duration: 2000 });
				return;
			}
			editor.selection.setSelectedElements({ elements: [clip] });
			setSheet({ kind: "effects" });
			return;
		}
		setActiveTab(tab);
		setSheet({ kind: "assets", tab });
	};

	const sheetTitle =
		sheet?.kind === "assets"
			? (ASSET_TOOLS.find((tool) => tool.tab === sheet.tab)?.label ?? "")
			: sheet
				? CLIP_SHEET_TITLES[sheet.kind]
				: "";

	return (
		<div className="flex size-full min-h-0 flex-col">
			<div className="relative min-h-0 shrink-0 basis-[40%] px-2">
				{preview}
			</div>

			<MobilePlaybackBar />

			<div className="relative min-h-0 flex-1 px-2">
				<Timeline />
			</div>

			{hasSelection ? (
				<SelectionToolbar
					openSheet={sheet?.kind === "assets" ? null : (sheet?.kind ?? null)}
					onOpen={(kind) => setSheet({ kind })}
				/>
			) : (
				<AssetToolbar
					activeTab={sheet?.kind === "assets" ? sheet.tab : null}
					onSelect={openAssets}
				/>
			)}

			{sheet && (
				<BottomSheet title={sheetTitle} onClose={() => setSheet(null)}>
					<SheetContent kind={sheet.kind} />
				</BottomSheet>
			)}
		</div>
	);
}

function formatClock(time: MediaTime): string {
	const totalSeconds = Math.max(0, mediaTimeToSeconds({ time }));
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = Math.floor(totalSeconds % 60);
	return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function MobilePlaybackBar() {
	const editor = useEditor();
	const isPlaying = useEditor((e) => e.playback.getIsPlaying());
	const totalDuration = useEditor((e) => e.timeline.getTotalDuration());
	const canUndo = useEditor((e) => e.command.canUndo());
	const canRedo = useEditor((e) => e.command.canRedo());
	const [currentTime, setCurrentTime] = useState<MediaTime>(() =>
		editor.playback.getCurrentTime(),
	);

	useEffect(() => {
		const unsubscribeUpdate = editor.playback.onUpdate(setCurrentTime);
		const unsubscribeSeek = editor.playback.onSeek(setCurrentTime);
		return () => {
			unsubscribeUpdate();
			unsubscribeSeek();
		};
	}, [editor.playback]);

	return (
		<div className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center px-4">
			<div className="font-mono text-xs tabular-nums">
				<span className="text-foreground">{formatClock(currentTime)}</span>
				<span className="text-muted-foreground">
					{" / "}
					{formatClock(totalDuration)}
				</span>
			</div>

			<button
				type="button"
				aria-label={isPlaying ? "Pausar" : "Reproduzir"}
				onClick={() => invokeAction("toggle-play")}
				className="bg-foreground text-background flex size-11 items-center justify-center rounded-full shadow-sm transition-transform active:scale-90"
			>
				<HugeiconsIcon
					icon={isPlaying ? PauseIcon : PlayIcon}
					className="size-5"
				/>
			</button>

			<div className="flex items-center justify-end gap-1">
				<IconButton
					label="Desfazer"
					icon={ArrowTurnBackwardIcon}
					disabled={!canUndo}
					onClick={() => invokeAction("undo")}
				/>
				<IconButton
					label="Refazer"
					icon={ArrowTurnBackwardIcon}
					iconClassName="-scale-x-100"
					disabled={!canRedo}
					onClick={() => invokeAction("redo")}
				/>
			</div>
		</div>
	);
}

function IconButton({
	label,
	icon,
	iconClassName,
	disabled,
	onClick,
}: {
	label: string;
	icon: IconSvgElement;
	iconClassName?: string;
	disabled?: boolean;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			aria-label={label}
			disabled={disabled}
			onClick={onClick}
			className="text-foreground flex size-11 items-center justify-center rounded-full transition-colors active:bg-accent disabled:opacity-30"
		>
			<HugeiconsIcon icon={icon} className={cn("size-5", iconClassName)} />
		</button>
	);
}

function ToolbarShell({ children }: { children: ReactNode }) {
	return (
		<nav className="bg-background shrink-0 border-t pb-[env(safe-area-inset-bottom)]">
			<div className="scrollbar-hidden flex h-[4.25rem] items-stretch gap-1 overflow-x-auto px-2">
				{children}
			</div>
		</nav>
	);
}

function ToolButton({
	label,
	icon,
	isActive,
	isDestructive,
	onClick,
}: {
	label: string;
	icon: IconSvgElement;
	isActive?: boolean;
	isDestructive?: boolean;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			className={cn(
				"flex min-w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-2 text-[0.7rem] transition-colors active:bg-accent",
				isActive ? "text-primary" : "text-foreground",
				isDestructive && "text-destructive",
			)}
		>
			<HugeiconsIcon icon={icon} className="size-6" />
			<span className="leading-none">{label}</span>
		</button>
	);
}

function AssetToolbar({
	activeTab,
	onSelect,
}: {
	activeTab: Tab | null;
	onSelect: (tab: Tab) => void;
}) {
	return (
		<ToolbarShell>
			{ASSET_TOOLS.map((tool) => (
				<ToolButton
					key={tool.tab}
					label={tool.label}
					icon={tool.icon}
					isActive={activeTab === tool.tab}
					onClick={() => onSelect(tool.tab)}
				/>
			))}
		</ToolbarShell>
	);
}

function SheetContent({ kind }: { kind: "assets" | ClipSheetKind }) {
	switch (kind) {
		case "assets":
			return <AssetsPanelView />;
		case "animation":
			return <AnimationPanel />;
		case "transition":
			return <TransitionPanel />;
		case "effects":
			return <EffectsPanel />;
		case "filters":
			return <FilterPanel />;
		default:
			return <PropertiesPanel />;
	}
}

function SelectionToolbar({
	openSheet,
	onOpen,
}: {
	openSheet: ClipSheetKind | null;
	onOpen: (kind: ClipSheetKind) => void;
}) {
	const clip = useSelectedClip();
	const canAnimate = clip ? supportsMotion(clip.element) : false;
	const canFilter = clip ? supportsColorGrade(clip.element) : false;

	return (
		<ToolbarShell>
			<ToolButton
				label="Voltar"
				icon={ArrowLeft01Icon}
				onClick={() => invokeAction("deselect-all")}
			/>
			<div className="bg-border my-3 w-px shrink-0" />
			<ToolButton
				label="Editar"
				icon={SlidersHorizontalIcon}
				isActive={openSheet === "properties"}
				onClick={() => onOpen("properties")}
			/>
			{canAnimate && (
				<ToolButton
					label="Animação"
					icon={StarsIcon}
					isActive={openSheet === "animation"}
					onClick={() => onOpen("animation")}
				/>
			)}
			{canAnimate && (
				<ToolButton
					label="Transição"
					icon={TransitionTopIcon}
					isActive={openSheet === "transition"}
					onClick={() => onOpen("transition")}
				/>
			)}
			{canFilter && (
				<ToolButton
					label="Efeitos"
					icon={MagicWand05Icon}
					isActive={openSheet === "effects"}
					onClick={() => onOpen("effects")}
				/>
			)}
			{canFilter && (
				<ToolButton
					label="Filtros"
					icon={ColorsIcon}
					isActive={openSheet === "filters"}
					onClick={() => onOpen("filters")}
				/>
			)}
			<ToolButton
				label="Dividir"
				icon={ScissorIcon}
				onClick={() => invokeAction("split")}
			/>
			<ToolButton
				label="Duplicar"
				icon={Copy01Icon}
				onClick={() => invokeAction("duplicate-selected")}
			/>
			<ToolButton
				label="Mudo"
				icon={VolumeOffIcon}
				onClick={() => invokeAction("toggle-elements-muted-selected")}
			/>
			<ToolButton
				label="Ocultar"
				icon={ViewOffSlashIcon}
				onClick={() => invokeAction("toggle-elements-visibility-selected")}
			/>
			<ToolButton
				label="Excluir"
				icon={Delete02Icon}
				isDestructive
				onClick={() => invokeAction("delete-selected")}
			/>
		</ToolbarShell>
	);
}

const SWIPE_CLOSE_PX = 80;

/**
 * Non-modal bottom sheet: covers the timeline and toolbar but leaves the
 * preview visible. Close with the X, or swipe the handle down.
 */
function BottomSheet({
	title,
	onClose,
	children,
}: {
	title: string;
	onClose: () => void;
	children: ReactNode;
}) {
	const [dragOffset, setDragOffset] = useState(0);
	const startYRef = useRef<number | null>(null);

	const onHandleTouchStart = (event: React.TouchEvent) => {
		startYRef.current = event.touches[0]?.clientY ?? null;
	};
	const onHandleTouchMove = (event: React.TouchEvent) => {
		const startY = startYRef.current;
		const y = event.touches[0]?.clientY;
		if (startY === null || y === undefined) return;
		setDragOffset(Math.max(0, y - startY));
	};
	const onHandleTouchEnd = () => {
		if (dragOffset > SWIPE_CLOSE_PX) onClose();
		setDragOffset(0);
		startYRef.current = null;
	};

	return (
		<section
			aria-label={title}
			className="bg-background animate-in slide-in-from-bottom fixed inset-x-0 bottom-0 z-50 flex h-[58dvh] flex-col rounded-t-2xl border-t shadow-[0_-8px_30px_rgba(0,0,0,0.25)] duration-200"
			style={{
				transform: dragOffset ? `translateY(${dragOffset}px)` : undefined,
				transition: dragOffset ? "none" : undefined,
			}}
		>
			<div
				className="touch-none shrink-0 select-none"
				onTouchStart={onHandleTouchStart}
				onTouchMove={onHandleTouchMove}
				onTouchEnd={onHandleTouchEnd}
			>
				<div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-muted-foreground/40" />
				<div className="flex h-12 items-center justify-between pl-4 pr-1">
					<h2 className="text-base font-semibold">{title}</h2>
					<button
						type="button"
						aria-label="Fechar"
						onClick={onClose}
						className="flex size-11 items-center justify-center rounded-full active:bg-accent"
					>
						<HugeiconsIcon icon={Cancel01Icon} className="size-5" />
					</button>
				</div>
			</div>
			<div className="mobile-sheet-content min-h-0 flex-1 overflow-hidden pb-[env(safe-area-inset-bottom)] [&_.panel]:rounded-none [&_.panel]:border-0">
				{children}
			</div>
		</section>
	);
}
