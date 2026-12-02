/**
 * CapCut-style video effects drawn with Canvas 2D.
 *
 * Each effect redraws one frame: it receives the (already color-graded) frame
 * in `src` and paints the result into `ctx`, which starts cleared. Effects
 * marked `animated` change over time and are re-rendered every frame.
 */

export type EffectCategory =
	| "basic"
	| "retro"
	| "light"
	| "glitch"
	| "motion"
	| "split"
	| "frame"
	| "particles";

export const EFFECT_CATEGORY_LABELS: Record<EffectCategory, string> = {
	basic: "Básico",
	retro: "Retrô",
	light: "Luz",
	glitch: "Falha",
	motion: "Movimento",
	split: "Divisão",
	frame: "Moldura",
	particles: "Partículas",
};

export type Scratch = (name: string, width: number, height: number) => {
	canvas: OffscreenCanvas;
	ctx: OffscreenCanvasRenderingContext2D;
};

export interface EffectEnv {
	ctx: OffscreenCanvasRenderingContext2D;
	src: OffscreenCanvas;
	w: number;
	h: number;
	/** Seconds since the start of the clip */
	t: number;
	/** Intensity 0..1 */
	k: number;
	/** Per-frame seeded random in [0, 1) */
	rand: () => number;
	scratch: Scratch;
}

export interface EffectDefinition {
	id: string;
	label: string;
	category: EffectCategory;
	animated: boolean;
	draw: (env: EffectEnv) => void;
}

/* -------------------------------------------------------------------------- */
/*                                  Helpers                                   */
/* -------------------------------------------------------------------------- */

export function seededRandom(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

let noiseTile: OffscreenCanvas | null = null;

function getNoiseTile(): OffscreenCanvas {
	if (noiseTile) return noiseTile;
	const size = 256;
	const canvas = new OffscreenCanvas(size, size);
	const ctx = canvas.getContext("2d");
	if (ctx) {
		const image = ctx.createImageData(size, size);
		const random = seededRandom(1337);
		for (let i = 0; i < image.data.length; i += 4) {
			const value = Math.floor(random() * 255);
			image.data[i] = value;
			image.data[i + 1] = value;
			image.data[i + 2] = value;
			image.data[i + 3] = 255;
		}
		ctx.putImageData(image, 0, 0);
	}
	noiseTile = canvas;
	return canvas;
}

function drawNoise({
	ctx,
	w,
	h,
	alpha,
	rand,
	mode = "overlay",
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	w: number;
	h: number;
	alpha: number;
	rand: () => number;
	mode?: GlobalCompositeOperation;
}) {
	const tile = getNoiseTile();
	const scale = Math.max(1, Math.round(Math.min(w, h) / 540));
	const size = tile.width * scale;
	const offsetX = -Math.floor(rand() * size);
	const offsetY = -Math.floor(rand() * size);
	ctx.save();
	ctx.globalAlpha = alpha;
	ctx.globalCompositeOperation = mode;
	ctx.imageSmoothingEnabled = false;
	for (let y = offsetY; y < h; y += size) {
		for (let x = offsetX; x < w; x += size) {
			ctx.drawImage(tile, x, y, size, size);
		}
	}
	ctx.restore();
}

function drawScanlines({
	ctx,
	w,
	h,
	alpha,
	offset = 0,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	w: number;
	h: number;
	alpha: number;
	offset?: number;
}) {
	const gap = Math.max(3, Math.round(h / 270));
	ctx.save();
	ctx.fillStyle = `rgba(0,0,0,${alpha})`;
	for (let y = offset % gap; y < h; y += gap) {
		ctx.fillRect(0, y, w, Math.max(1, gap / 2));
	}
	ctx.restore();
}

function drawVignette({
	ctx,
	w,
	h,
	strength,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	w: number;
	h: number;
	strength: number;
}) {
	const gradient = ctx.createRadialGradient(
		w / 2,
		h / 2,
		Math.min(w, h) * 0.3,
		w / 2,
		h / 2,
		Math.hypot(w, h) / 2,
	);
	gradient.addColorStop(0, "rgba(0,0,0,0)");
	gradient.addColorStop(1, `rgba(0,0,0,${Math.min(1, strength)})`);
	ctx.save();
	ctx.globalCompositeOperation = "source-atop";
	ctx.fillStyle = gradient;
	ctx.fillRect(0, 0, w, h);
	ctx.restore();
}

/** Draws `src` with its red, green and blue channels shifted apart. */
export function drawRgbSplit({
	ctx,
	src,
	w,
	h,
	dx,
	dy = 0,
	scratch,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	src: CanvasImageSource;
	w: number;
	h: number;
	dx: number;
	dy?: number;
	scratch: Scratch;
}) {
	const channels: [string, number, number][] = [
		["#ff0000", -dx, -dy],
		["#00ff00", 0, 0],
		["#0000ff", dx, dy],
	];
	const { canvas: tmp, ctx: tmpCtx } = scratch("rgb", w, h);
	ctx.save();
	ctx.globalCompositeOperation = "lighter";
	for (const [color, ox, oy] of channels) {
		tmpCtx.globalCompositeOperation = "source-over";
		tmpCtx.clearRect(0, 0, w, h);
		tmpCtx.drawImage(src, 0, 0, w, h);
		tmpCtx.globalCompositeOperation = "multiply";
		tmpCtx.fillStyle = color;
		tmpCtx.fillRect(0, 0, w, h);
		// Multiply makes transparent areas opaque; restore the original alpha.
		tmpCtx.globalCompositeOperation = "destination-in";
		tmpCtx.drawImage(src, 0, 0, w, h);
		ctx.drawImage(tmp, ox, oy);
	}
	ctx.restore();
}

/** Shifts random horizontal bands of `src` sideways (classic digital glitch). */
export function drawSliceShift({
	ctx,
	src,
	w,
	h,
	amount,
	slices,
	rand,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	src: CanvasImageSource;
	w: number;
	h: number;
	amount: number;
	slices: number;
	rand: () => number;
}) {
	for (let i = 0; i < slices; i++) {
		const y = Math.floor(rand() * h);
		const sliceHeight = Math.max(2, Math.floor(rand() * h * 0.12));
		const dx = (rand() * 2 - 1) * amount;
		ctx.drawImage(src, 0, y, w, sliceHeight, dx, y, w, sliceHeight);
	}
}

export function drawPixelated({
	ctx,
	src,
	w,
	h,
	block,
	scratch,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	src: CanvasImageSource;
	w: number;
	h: number;
	block: number;
	scratch: Scratch;
}) {
	const size = Math.max(1, Math.round(block));
	const smallW = Math.max(1, Math.ceil(w / size));
	const smallH = Math.max(1, Math.ceil(h / size));
	const { canvas: small, ctx: smallCtx } = scratch("pixel", smallW, smallH);
	smallCtx.clearRect(0, 0, smallW, smallH);
	smallCtx.imageSmoothingEnabled = true;
	smallCtx.drawImage(src, 0, 0, smallW, smallH);
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.drawImage(small, 0, 0, smallW, smallH, 0, 0, w, h);
	ctx.restore();
}

function drawWithFilter({
	ctx,
	src,
	filter,
	alpha = 1,
	mode = "source-over",
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	src: CanvasImageSource;
	filter: string;
	alpha?: number;
	mode?: GlobalCompositeOperation;
}) {
	ctx.save();
	ctx.filter = filter;
	ctx.globalAlpha = alpha;
	ctx.globalCompositeOperation = mode;
	ctx.drawImage(src, 0, 0);
	ctx.restore();
}

function drawScaled({
	ctx,
	src,
	w,
	h,
	scale,
	dx = 0,
	dy = 0,
	alpha = 1,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	src: CanvasImageSource;
	w: number;
	h: number;
	scale: number;
	dx?: number;
	dy?: number;
	alpha?: number;
}) {
	const sw = w * scale;
	const sh = h * scale;
	ctx.save();
	ctx.globalAlpha = alpha;
	ctx.drawImage(src, (w - sw) / 2 + dx, (h - sh) / 2 + dy, sw, sh);
	ctx.restore();
}

function drawGrid({
	ctx,
	src,
	w,
	h,
	cols,
	rows,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	src: CanvasImageSource;
	w: number;
	h: number;
	cols: number;
	rows: number;
}) {
	const cellW = w / cols;
	const cellH = h / rows;
	for (let row = 0; row < rows; row++) {
		for (let col = 0; col < cols; col++) {
			ctx.drawImage(src, col * cellW, row * cellH, cellW, cellH);
		}
	}
}

/** Particle positions are pure functions of time, so export matches preview. */
function forEachParticle({
	count,
	seed,
	t,
	speed,
	callback,
}: {
	count: number;
	seed: number;
	t: number;
	speed: number;
	callback: (particle: {
		x: number;
		y: number;
		size: number;
		phase: number;
		index: number;
	}) => void;
}) {
	for (let i = 0; i < count; i++) {
		const random = seededRandom(seed + i * 7919);
		const baseX = random();
		const baseY = random();
		const velocity = 0.5 + random();
		const size = random();
		const phase = random();
		const y = (((baseY + t * speed * velocity) % 1) + 1) % 1;
		const x = (baseX + Math.sin((t + phase * 10) * 1.3) * 0.02 + 1) % 1;
		callback({ x, y, size, phase, index: i });
	}
}

function heartPath({
	ctx,
	x,
	y,
	size,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	x: number;
	y: number;
	size: number;
}) {
	const s = size / 2;
	ctx.beginPath();
	ctx.moveTo(x, y + s * 0.6);
	ctx.bezierCurveTo(x - s * 1.4, y - s * 0.4, x - s * 0.6, y - s * 1.3, x, y - s * 0.5);
	ctx.bezierCurveTo(x + s * 0.6, y - s * 1.3, x + s * 1.4, y - s * 0.4, x, y + s * 0.6);
	ctx.closePath();
}

/* -------------------------------------------------------------------------- */
/*                                  Effects                                   */
/* -------------------------------------------------------------------------- */

const base = (env: EffectEnv) => env.ctx.drawImage(env.src, 0, 0);

export const EFFECTS: EffectDefinition[] = [
	/* ------------------------------- Básico -------------------------------- */
	{
		id: "negative",
		label: "Negativo",
		category: "basic",
		animated: false,
		draw: ({ ctx, src, k }) =>
			drawWithFilter({ ctx, src, filter: `invert(${k})` }),
	},
	{
		id: "vignette",
		label: "Vinheta",
		category: "basic",
		animated: false,
		draw: (env) => {
			base(env);
			drawVignette({ ctx: env.ctx, w: env.w, h: env.h, strength: 0.9 * env.k });
		},
	},
	{
		id: "thermal",
		label: "Térmica",
		category: "basic",
		animated: false,
		draw: (env) => {
			base(env);
			drawWithFilter({
				ctx: env.ctx,
				src: env.src,
				filter: "invert(1) hue-rotate(180deg) saturate(4) contrast(1.3)",
				alpha: env.k,
			});
		},
	},
	{
		id: "sharp-contrast",
		label: "Alto contraste",
		category: "basic",
		animated: false,
		draw: ({ ctx, src, k }) =>
			drawWithFilter({
				ctx,
				src,
				filter: `contrast(${1 + k}) saturate(${1 + k * 0.5})`,
			}),
	},
	{
		id: "rainbow",
		label: "Arco-íris",
		category: "basic",
		animated: true,
		draw: (env) => {
			base(env);
			drawWithFilter({
				ctx: env.ctx,
				src: env.src,
				filter: `hue-rotate(${(env.t * 180) % 360}deg) saturate(1.6)`,
				alpha: env.k,
			});
		},
	},
	/* -------------------------------- Retrô -------------------------------- */
	{
		id: "grain",
		label: "Granulado",
		category: "retro",
		animated: true,
		draw: (env) => {
			base(env);
			drawNoise({ ...env, alpha: 0.55 * env.k, mode: "overlay" });
		},
	},
	{
		id: "vhs",
		label: "VHS",
		category: "retro",
		animated: true,
		draw: (env) => {
			const { ctx, src, w, h, k, rand, t } = env;
			ctx.save();
			ctx.filter = `blur(${Math.max(0.5, w / 1200)}px) saturate(1.3) contrast(1.05)`;
			drawRgbSplit({ ctx, src, w, h, dx: w * 0.006 * k, scratch: env.scratch });
			ctx.restore();
			if (rand() < 0.35 * k) {
				drawSliceShift({ ctx, src, w, h, amount: w * 0.02 * k, slices: 2, rand });
			}
			drawScanlines({ ctx, w, h, alpha: 0.25 * k, offset: Math.floor(t * 40) });
			drawNoise({ ctx, w, h, alpha: 0.25 * k, rand, mode: "overlay" });
			// Tracking band rolling down the screen.
			const bandY = ((t * 0.25) % 1) * h;
			ctx.save();
			ctx.globalAlpha = 0.12 * k;
			ctx.fillStyle = "#fff";
			ctx.fillRect(0, bandY, w, h * 0.04);
			ctx.restore();
		},
	},
	{
		id: "old-film",
		label: "Filme antigo",
		category: "retro",
		animated: true,
		draw: (env) => {
			const { ctx, src, w, h, k, rand } = env;
			const flicker = 1 + (rand() - 0.5) * 0.12 * k;
			drawWithFilter({
				ctx,
				src,
				filter: `sepia(${0.8 * k}) contrast(${1 + 0.15 * k}) brightness(${flicker})`,
			});
			drawNoise({ ctx, w, h, alpha: 0.35 * k, rand, mode: "overlay" });
			ctx.save();
			ctx.strokeStyle = `rgba(255,255,255,${0.35 * k})`;
			ctx.lineWidth = Math.max(1, w / 900);
			const scratches = Math.floor(rand() * 3);
			for (let i = 0; i < scratches; i++) {
				const x = rand() * w;
				ctx.beginPath();
				ctx.moveTo(x, 0);
				ctx.lineTo(x + (rand() - 0.5) * w * 0.02, h);
				ctx.stroke();
			}
			ctx.restore();
			drawVignette({ ctx, w, h, strength: 0.7 * k });
		},
	},
	{
		id: "old-tv",
		label: "TV antiga",
		category: "retro",
		animated: true,
		draw: (env) => {
			const { ctx, src, w, h, k, t, rand } = env;
			drawWithFilter({
				ctx,
				src,
				filter: `saturate(${1 - 0.4 * k}) contrast(${1 + 0.2 * k})`,
			});
			drawScanlines({ ctx, w, h, alpha: 0.45 * k });
			const bandY = ((t * 0.4) % 1) * h * 1.2 - h * 0.1;
			const gradient = ctx.createLinearGradient(0, bandY, 0, bandY + h * 0.1);
			gradient.addColorStop(0, "rgba(255,255,255,0)");
			gradient.addColorStop(0.5, `rgba(255,255,255,${0.15 * k})`);
			gradient.addColorStop(1, "rgba(255,255,255,0)");
			ctx.fillStyle = gradient;
			ctx.fillRect(0, bandY, w, h * 0.1);
			drawNoise({ ctx, w, h, alpha: 0.15 * k, rand, mode: "screen" });
			drawVignette({ ctx, w, h, strength: 0.85 * k });
		},
	},
	{
		id: "polaroid",
		label: "Polaroide",
		category: "retro",
		animated: false,
		draw: ({ ctx, src, k }) =>
			drawWithFilter({
				ctx,
				src,
				filter: `sepia(${0.25 * k}) saturate(${1 - 0.2 * k}) contrast(${1 - 0.1 * k}) brightness(${1 + 0.08 * k})`,
			}),
	},
	/* ------------------------------- Falha --------------------------------- */
	{
		id: "glitch",
		label: "Falha",
		category: "glitch",
		animated: true,
		draw: (env) => {
			const { ctx, src, w, h, k, rand } = env;
			const burst = rand() < 0.45;
			if (burst) {
				drawRgbSplit({ ctx, src, w, h, dx: w * 0.012 * k, scratch: env.scratch });
				drawSliceShift({ ctx, src, w, h, amount: w * 0.08 * k, slices: 6, rand });
			} else {
				base(env);
			}
		},
	},
	{
		id: "rgb-split",
		label: "RGB",
		category: "glitch",
		animated: false,
		draw: ({ ctx, src, w, h, k, scratch }) =>
			drawRgbSplit({ ctx, src, w, h, dx: w * 0.015 * k, scratch }),
	},
	{
		id: "rgb-shake",
		label: "Tremor RGB",
		category: "glitch",
		animated: true,
		draw: ({ ctx, src, w, h, k, t, scratch }) =>
			drawRgbSplit({
				ctx,
				src,
				w,
				h,
				dx: Math.sin(t * 22) * w * 0.015 * k,
				dy: Math.cos(t * 17) * h * 0.008 * k,
				scratch,
			}),
	},
	{
		id: "pixelate",
		label: "Pixelado",
		category: "glitch",
		animated: false,
		draw: ({ ctx, src, w, h, k, scratch }) =>
			drawPixelated({ ctx, src, w, h, block: 2 + (w / 1080) * 40 * k, scratch }),
	},
	{
		id: "static",
		label: "Chuvisco",
		category: "glitch",
		animated: true,
		draw: (env) => {
			base(env);
			drawNoise({ ...env, alpha: 0.7 * env.k, mode: "source-atop" });
		},
	},
	{
		id: "datamosh",
		label: "Distorção",
		category: "glitch",
		animated: true,
		draw: (env) => {
			const { ctx, src, w, h, k, t } = env;
			const bands = 24;
			const bandHeight = h / bands;
			for (let i = 0; i < bands; i++) {
				const dx = Math.sin(t * 6 + i * 0.7) * w * 0.03 * k;
				ctx.drawImage(src, 0, i * bandHeight, w, bandHeight, dx, i * bandHeight, w, bandHeight);
			}
		},
	},
	/* --------------------------------- Luz --------------------------------- */
	{
		id: "glow",
		label: "Brilho neon",
		category: "light",
		animated: false,
		draw: (env) => {
			base(env);
			drawWithFilter({
				ctx: env.ctx,
				src: env.src,
				filter: `blur(${env.w * 0.012}px) brightness(1.3) saturate(1.5)`,
				alpha: 0.75 * env.k,
				mode: "lighter",
			});
		},
	},
	{
		id: "dream",
		label: "Sonho",
		category: "light",
		animated: false,
		draw: (env) => {
			drawWithFilter({
				ctx: env.ctx,
				src: env.src,
				filter: `brightness(${1 + 0.06 * env.k})`,
			});
			drawWithFilter({
				ctx: env.ctx,
				src: env.src,
				filter: `blur(${env.w * 0.02}px) brightness(1.1)`,
				alpha: 0.7 * env.k,
				mode: "screen",
			});
		},
	},
	{
		id: "light-leak",
		label: "Luz vazando",
		category: "light",
		animated: true,
		draw: (env) => {
			const { ctx, w, h, k, t } = env;
			base(env);
			const spots: [string, number][] = [
				["255,140,40", 0],
				["255,60,120", 2.1],
				["255,220,120", 4.2],
			];
			ctx.save();
			ctx.globalCompositeOperation = "screen";
			for (const [color, offset] of spots) {
				const x = w * (0.5 + 0.5 * Math.sin(t * 0.6 + offset));
				const y = h * (0.5 + 0.4 * Math.cos(t * 0.45 + offset));
				const radius = Math.max(w, h) * 0.45;
				const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
				gradient.addColorStop(0, `rgba(${color},${0.55 * k})`);
				gradient.addColorStop(1, `rgba(${color},0)`);
				ctx.fillStyle = gradient;
				ctx.fillRect(0, 0, w, h);
			}
			ctx.restore();
		},
	},
	{
		id: "strobe",
		label: "Flash piscante",
		category: "light",
		animated: true,
		draw: (env) => {
			const { ctx, w, h, k, t } = env;
			base(env);
			const pulse = Math.max(0, Math.sin(t * Math.PI * 2 * 3)) ** 6;
			ctx.save();
			ctx.globalCompositeOperation = "source-atop";
			ctx.globalAlpha = pulse * 0.85 * k;
			ctx.fillStyle = "#fff";
			ctx.fillRect(0, 0, w, h);
			ctx.restore();
		},
	},
	{
		id: "lightning",
		label: "Relâmpago",
		category: "light",
		animated: true,
		draw: (env) => {
			const { ctx, src, k, rand } = env;
			const roll = rand();
			if (roll < 0.06 * k) {
				drawWithFilter({ ctx, src, filter: "invert(1) brightness(1.4)" });
			} else if (roll < 0.16 * k) {
				drawWithFilter({ ctx, src, filter: "brightness(2.2) contrast(1.3)" });
			} else {
				drawWithFilter({ ctx, src, filter: `brightness(${1 - 0.25 * k})` });
			}
		},
	},
	{
		id: "golden-hour",
		label: "Pôr do sol",
		category: "light",
		animated: false,
		draw: (env) => {
			const { ctx, w, h, k } = env;
			base(env);
			const gradient = ctx.createLinearGradient(0, 0, w, h);
			gradient.addColorStop(0, `rgba(255,170,60,${0.45 * k})`);
			gradient.addColorStop(1, `rgba(255,80,120,${0.2 * k})`);
			ctx.save();
			ctx.globalCompositeOperation = "soft-light";
			ctx.fillStyle = gradient;
			ctx.fillRect(0, 0, w, h);
			ctx.restore();
		},
	},
	/* ------------------------------ Movimento ------------------------------ */
	{
		id: "shake",
		label: "Tremer",
		category: "motion",
		animated: true,
		draw: ({ ctx, src, w, h, k, rand }) =>
			drawScaled({
				ctx,
				src,
				w,
				h,
				scale: 1 + 0.06 * k,
				dx: (rand() * 2 - 1) * w * 0.02 * k,
				dy: (rand() * 2 - 1) * h * 0.02 * k,
			}),
	},
	{
		id: "zoom-pulse",
		label: "Pulso de zoom",
		category: "motion",
		animated: true,
		draw: ({ ctx, src, w, h, k, t }) =>
			drawScaled({
				ctx,
				src,
				w,
				h,
				scale: 1 + 0.1 * k * Math.abs(Math.sin(t * Math.PI * 2)),
			}),
	},
	{
		id: "zoom-blur",
		label: "Zoom borrado",
		category: "motion",
		animated: false,
		draw: ({ ctx, src, w, h, k }) => {
			const copies = 8;
			ctx.drawImage(src, 0, 0);
			for (let i = 1; i <= copies; i++) {
				drawScaled({
					ctx,
					src,
					w,
					h,
					scale: 1 + (0.18 * k * i) / copies,
					alpha: 0.35 / i + 0.05,
				});
			}
		},
	},
	{
		id: "motion-blur",
		label: "Desfoque rápido",
		category: "motion",
		animated: false,
		draw: ({ ctx, src, w, h, k }) => {
			const copies = 6;
			ctx.drawImage(src, 0, 0);
			for (let i = 1; i <= copies; i++) {
				const dx = ((i / copies) * 2 - 1) * w * 0.025 * k;
				drawScaled({ ctx, src, w, h, scale: 1, dx, alpha: 0.25 });
			}
		},
	},
	{
		id: "ghost",
		label: "Fantasma",
		category: "motion",
		animated: true,
		draw: ({ ctx, src, w, h, k, t }) => {
			ctx.drawImage(src, 0, 0);
			drawScaled({
				ctx,
				src,
				w,
				h,
				scale: 1.06,
				dx: Math.sin(t * 2) * w * 0.03,
				dy: Math.cos(t * 1.6) * h * 0.02,
				alpha: 0.45 * k,
			});
		},
	},
	/* ------------------------------- Divisão ------------------------------- */
	{
		id: "mirror",
		label: "Espelho",
		category: "split",
		animated: false,
		draw: ({ ctx, src, w, h }) => {
			const half = w / 2;
			ctx.drawImage(src, 0, 0, half, h, 0, 0, half, h);
			ctx.save();
			ctx.translate(w, 0);
			ctx.scale(-1, 1);
			ctx.drawImage(src, 0, 0, half, h, 0, 0, half, h);
			ctx.restore();
		},
	},
	{
		id: "mirror-v",
		label: "Espelho ↕",
		category: "split",
		animated: false,
		draw: ({ ctx, src, w, h }) => {
			const half = h / 2;
			ctx.drawImage(src, 0, 0, w, half, 0, 0, w, half);
			ctx.save();
			ctx.translate(0, h);
			ctx.scale(1, -1);
			ctx.drawImage(src, 0, 0, w, half, 0, 0, w, half);
			ctx.restore();
		},
	},
	{
		id: "kaleidoscope",
		label: "Caleidoscópio",
		category: "split",
		animated: false,
		draw: ({ ctx, src, w, h }) => {
			const hw = w / 2;
			const hh = h / 2;
			const quadrants: [number, number][] = [
				[1, 1],
				[-1, 1],
				[1, -1],
				[-1, -1],
			];
			for (const [sx, sy] of quadrants) {
				ctx.save();
				ctx.translate(sx === 1 ? 0 : w, sy === 1 ? 0 : h);
				ctx.scale(sx, sy);
				ctx.drawImage(src, w * 0.25, h * 0.25, hw, hh, 0, 0, hw, hh);
				ctx.restore();
			}
		},
	},
	{
		id: "split-2",
		label: "Dividir 2",
		category: "split",
		animated: false,
		draw: ({ ctx, src, w, h }) => drawGrid({ ctx, src, w, h, cols: 1, rows: 2 }),
	},
	{
		id: "split-3",
		label: "Dividir 3",
		category: "split",
		animated: false,
		draw: ({ ctx, src, w, h }) => drawGrid({ ctx, src, w, h, cols: 1, rows: 3 }),
	},
	{
		id: "split-4",
		label: "Dividir 4",
		category: "split",
		animated: false,
		draw: ({ ctx, src, w, h }) => drawGrid({ ctx, src, w, h, cols: 2, rows: 2 }),
	},
	{
		id: "split-9",
		label: "Dividir 9",
		category: "split",
		animated: false,
		draw: ({ ctx, src, w, h }) => drawGrid({ ctx, src, w, h, cols: 3, rows: 3 }),
	},
	/* ------------------------------- Moldura ------------------------------- */
	{
		id: "cinema",
		label: "Cinema",
		category: "frame",
		animated: false,
		draw: (env) => {
			const { ctx, w, h, k } = env;
			base(env);
			const bar = h * 0.13 * k;
			ctx.fillStyle = "#000";
			ctx.fillRect(0, 0, w, bar);
			ctx.fillRect(0, h - bar, w, bar);
		},
	},
	{
		id: "white-frame",
		label: "Borda branca",
		category: "frame",
		animated: false,
		draw: ({ ctx, src, w, h, k }) => {
			ctx.fillStyle = "#fff";
			ctx.fillRect(0, 0, w, h);
			drawScaled({ ctx, src, w, h, scale: 1 - 0.1 * k });
		},
	},
	{
		id: "blur-frame",
		label: "Borda borrada",
		category: "frame",
		animated: false,
		draw: ({ ctx, src, w, h, k }) => {
			drawWithFilter({ ctx, src, filter: `blur(${w * 0.03}px) brightness(0.8)` });
			drawScaled({ ctx, src, w, h, scale: 1 - 0.18 * k });
		},
	},
	/* ----------------------------- Partículas ------------------------------ */
	{
		id: "snow",
		label: "Neve",
		category: "particles",
		animated: true,
		draw: (env) => {
			const { ctx, w, h, k, t } = env;
			base(env);
			ctx.save();
			ctx.fillStyle = "rgba(255,255,255,0.9)";
			forEachParticle({
				count: Math.round(40 + 140 * k),
				seed: 11,
				t,
				speed: 0.12,
				callback: ({ x, y, size }) => {
					ctx.beginPath();
					ctx.arc(x * w, y * h, (1 + size * 3) * (w / 1080), 0, Math.PI * 2);
					ctx.fill();
				},
			});
			ctx.restore();
		},
	},
	{
		id: "rain",
		label: "Chuva",
		category: "particles",
		animated: true,
		draw: (env) => {
			const { ctx, src, w, h, k, t } = env;
			drawWithFilter({ ctx, src, filter: `brightness(${1 - 0.2 * k}) saturate(0.85)` });
			ctx.save();
			ctx.strokeStyle = "rgba(200,220,255,0.55)";
			ctx.lineWidth = Math.max(1, w / 900);
			forEachParticle({
				count: Math.round(60 + 160 * k),
				seed: 23,
				t,
				speed: 1.6,
				callback: ({ x, y, size }) => {
					const length = (0.02 + size * 0.04) * h;
					ctx.beginPath();
					ctx.moveTo(x * w, y * h);
					ctx.lineTo(x * w - length * 0.15, y * h + length);
					ctx.stroke();
				},
			});
			ctx.restore();
		},
	},
	{
		id: "confetti",
		label: "Confete",
		category: "particles",
		animated: true,
		draw: (env) => {
			const { ctx, w, h, k, t } = env;
			const colors = ["#ff4d6d", "#ffd166", "#06d6a0", "#118ab2", "#c77dff"];
			base(env);
			forEachParticle({
				count: Math.round(30 + 90 * k),
				seed: 37,
				t,
				speed: 0.25,
				callback: ({ x, y, size, phase, index }) => {
					const s = (6 + size * 10) * (w / 1080);
					ctx.save();
					ctx.translate(x * w, y * h);
					ctx.rotate(t * 4 + phase * 6);
					ctx.fillStyle = colors[index % colors.length] ?? "#fff";
					ctx.fillRect(-s / 2, -s / 4, s, s / 2);
					ctx.restore();
				},
			});
		},
	},
	{
		id: "sparkles",
		label: "Brilhos",
		category: "particles",
		animated: true,
		draw: (env) => {
			const { ctx, w, h, k, t } = env;
			base(env);
			ctx.save();
			ctx.globalCompositeOperation = "lighter";
			ctx.strokeStyle = "rgba(255,255,255,0.95)";
			forEachParticle({
				count: Math.round(15 + 45 * k),
				seed: 53,
				t: 0,
				speed: 0,
				callback: ({ x, y, size, phase }) => {
					const twinkle = Math.max(0, Math.sin(t * 3 + phase * 20));
					if (twinkle < 0.05) return;
					const r = (4 + size * 14) * (w / 1080) * twinkle;
					ctx.lineWidth = Math.max(1, r / 6);
					ctx.beginPath();
					ctx.moveTo(x * w - r, y * h);
					ctx.lineTo(x * w + r, y * h);
					ctx.moveTo(x * w, y * h - r);
					ctx.lineTo(x * w, y * h + r);
					ctx.stroke();
				},
			});
			ctx.restore();
		},
	},
	{
		id: "bubbles",
		label: "Bolhas",
		category: "particles",
		animated: true,
		draw: (env) => {
			const { ctx, w, h, k, t } = env;
			base(env);
			ctx.save();
			ctx.strokeStyle = "rgba(255,255,255,0.7)";
			ctx.fillStyle = "rgba(255,255,255,0.08)";
			ctx.lineWidth = Math.max(1, w / 700);
			forEachParticle({
				count: Math.round(15 + 40 * k),
				seed: 71,
				t,
				speed: -0.12,
				callback: ({ x, y, size }) => {
					const r = (6 + size * 22) * (w / 1080);
					ctx.beginPath();
					ctx.arc(x * w, y * h, r, 0, Math.PI * 2);
					ctx.fill();
					ctx.stroke();
				},
			});
			ctx.restore();
		},
	},
	{
		id: "hearts",
		label: "Corações",
		category: "particles",
		animated: true,
		draw: (env) => {
			const { ctx, w, h, k, t } = env;
			base(env);
			ctx.save();
			forEachParticle({
				count: Math.round(10 + 30 * k),
				seed: 97,
				t,
				speed: -0.15,
				callback: ({ x, y, size, phase }) => {
					const s = (14 + size * 26) * (w / 1080);
					ctx.fillStyle = `rgba(255,${60 + Math.round(phase * 80)},${110 + Math.round(phase * 60)},0.85)`;
					heartPath({ ctx, x: x * w, y: y * h, size: s });
					ctx.fill();
				},
			});
			ctx.restore();
		},
	},
	{
		id: "fireflies",
		label: "Vaga-lumes",
		category: "particles",
		animated: true,
		draw: (env) => {
			const { ctx, w, h, k, t } = env;
			drawWithFilter({ ctx, src: env.src, filter: `brightness(${1 - 0.15 * k})` });
			ctx.save();
			ctx.globalCompositeOperation = "lighter";
			forEachParticle({
				count: Math.round(12 + 30 * k),
				seed: 131,
				t: 0,
				speed: 0,
				callback: ({ x, y, size, phase }) => {
					const px = (x + Math.sin(t * 0.7 + phase * 9) * 0.05) * w;
					const py = (y + Math.cos(t * 0.5 + phase * 7) * 0.05) * h;
					const glow = 0.4 + 0.6 * Math.max(0, Math.sin(t * 2 + phase * 15));
					const r = (6 + size * 12) * (w / 1080);
					const gradient = ctx.createRadialGradient(px, py, 0, px, py, r * 3);
					gradient.addColorStop(0, `rgba(255,240,140,${glow})`);
					gradient.addColorStop(1, "rgba(255,200,60,0)");
					ctx.fillStyle = gradient;
					ctx.fillRect(px - r * 3, py - r * 3, r * 6, r * 6);
				},
			});
			ctx.restore();
		},
	},
];

export const EFFECTS_BY_ID = new Map(EFFECTS.map((effect) => [effect.id, effect]));

export const EFFECT_CATEGORIES = Object.keys(
	EFFECT_CATEGORY_LABELS,
) as EffectCategory[];
