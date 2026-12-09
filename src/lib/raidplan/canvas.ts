// In-place Canvas2D renderer for RaidplanBoard. Draws directly onto a <canvas>
// using shared decoded images and cached Path2D templates, giving native
// right-click Save/Copy image and GPU-composited resizing without thousands of
// live SVG DOM nodes.

import { localPaths, markerAssetPath, waypointAssetPath } from './assets';
import {
  CANVAS_H,
  CANVAS_W,
  WAYPOINT_RGB,
  firstBaseline,
  fitImageRect,
  fontFamily,
  labelLayout,
  lineAdvance,
  parseAbility,
  placement,
  shapeLabel,
  shapeOutline,
  smoothPath,
  spotlightsForStep,
  styledLines,
  textBlockHeight,
  visibleColor,
  withAlpha,
  markerLabel
} from './render';
import type { AbilityPaint, LabelSpec, Placement, StepView, TextRun } from './render';
import type { RaidplanAttr, RaidplanMeta, RaidplanNode } from './types';

const TEXT_SHADOW = 'rgba(0,0,0,0.3)';

const EXTRA_FONT_CSS: Record<string, string> = {
  MONO: 'https://fonts.googleapis.com/css2?family=Roboto+Mono:wght@400;700&display=swap',
  WRITTEN: 'https://fonts.googleapis.com/css2?family=Playpen+Sans:wght@400;700&display=swap'
};
const loadedFontSheetsByDoc = new WeakMap<Document, Set<string>>();

function ensureExtraFont(font?: string, doc?: Document) {
  const key = font === 'COMIC' ? 'WRITTEN' : font;
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : undefined);
  if (!key || !(key in EXTRA_FONT_CSS) || !targetDoc?.head) return;
  let loaded = loadedFontSheetsByDoc.get(targetDoc);
  if (!loaded) {
    loaded = new Set<string>();
    loadedFontSheetsByDoc.set(targetDoc, loaded);
  }
  if (loaded.has(key)) return;
  loaded.add(key);
  const link = targetDoc.createElement('link');
  link.rel = 'stylesheet';
  link.href = EXTRA_FONT_CSS[key];
  targetDoc.head.appendChild(link);
}

// Shared decoded image cache across all boards on the page (null = failed load).
const resolvedImages = new Map<string, HTMLImageElement | null>();
const pendingImages = new Map<string, Promise<HTMLImageElement | null>>();

function loadImage(url: string): Promise<HTMLImageElement | null> {
  if (resolvedImages.has(url)) return Promise.resolve(resolvedImages.get(url) ?? null);
  let pending = pendingImages.get(url);
  if (!pending) {
    pending = new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      const isSvg = /\.svg(?:$|[?#])/i.test(url);
      img.onload = () => {
        const done = () => {
          resolvedImages.set(url, img);
          pendingImages.delete(url);
          resolve(img);
        };
        // Skip img.decode() for SVGs: Firefox can stall or throw on unattached SVG decode().
        if (!isSvg && typeof img.decode === 'function') {
          img.decode().then(done, done);
        } else {
          done();
        }
      };
      img.onerror = () => {
        resolvedImages.set(url, null);
        pendingImages.delete(url);
        resolve(null);
      };
      img.src = url;
    });
    pendingImages.set(url, pending);
  }
  return pending;
}

/** Guard drawImage against broken/0x0 images, which throw NS_ERROR_NOT_AVAILABLE in Firefox. */
function safeDrawImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null | undefined,
  x: number,
  y: number,
  w: number,
  h: number
) {
  if (!img || !img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) return;
  try {
    ctx.drawImage(img, x, y, w, h);
  } catch {
    // Ignore transient/invalid image states so one asset can't abort the rest of the board.
  }
}

// Resolve Path2D from the canvas's own window realm so cross-window canvases
// (e.g. Document PiP overlay in Firefox) never hit WebIDL realm mismatches.
function path2DCtor(ctx: CanvasRenderingContext2D): typeof Path2D {
  const win = ctx.canvas.ownerDocument?.defaultView as (Window & typeof globalThis) | null;
  return win?.Path2D ?? Path2D;
}

// Cached Path2D instances per realm for static ability SVG paths and freehand paths.
const abilityPathCacheByRealm = new WeakMap<typeof Path2D, Map<string, Path2D>>();
const smoothPathCacheByRealm = new WeakMap<
  typeof Path2D,
  WeakMap<RaidplanNode, { d: string; cx: number; cy: number; path: Path2D }>
>();

function getCachedPath2D(ctx: CanvasRenderingContext2D, d: string): Path2D {
  const Ctor = path2DCtor(ctx);
  let cache = abilityPathCacheByRealm.get(Ctor);
  if (!cache) {
    cache = new Map();
    abilityPathCacheByRealm.set(Ctor, cache);
  }
  let p = cache.get(d);
  if (!p) {
    p = new Ctor(d);
    cache.set(d, p);
  }
  return p;
}

function getSmoothPath(ctx: CanvasRenderingContext2D, node: RaidplanNode) {
  const Ctor = path2DCtor(ctx);
  let cache = smoothPathCacheByRealm.get(Ctor);
  if (!cache) {
    cache = new WeakMap();
    smoothPathCacheByRealm.set(Ctor, cache);
  }
  let cached = cache.get(node);
  if (!cached) {
    const sp = smoothPath(node.attr.points ?? []);
    cached = { ...sp, path: new Ctor(sp.d) };
    cache.set(node, cached);
  }
  return cached;
}

/** Collect every external image URL referenced by a step so they can be preloaded in parallel. */
export function collectStepImageUrls(
  view: StepView,
  assetUrl: (rel: string) => string,
  doc?: Document
): string[] {
  const urls = new Set<string>();
  if (view.arena?.attr.localImage) {
    urls.add(assetUrl(view.arena.attr.localImage));
  }
  for (const node of view.nodes) {
    const a = node.attr;
    if (node.type === 'marker' && a.asset) {
      urls.add(assetUrl(localPaths.cdn(markerAssetPath(a.asset))));
    } else if (node.type === 'waypoint') {
      urls.add(assetUrl(localPaths.cdn(waypointAssetPath(a.wayId || '1'))));
    } else if (node.type === 'emoji') {
      urls.add(assetUrl(localPaths.emoji(a.emoji || '🙂')));
    } else if (node.type === 'ability') {
      const parsed = parseAbility(a.abilityId || 'ff-stack');
      if (parsed) {
        for (const cdnPath of parsed.cdnPaths) {
          urls.add(assetUrl(localPaths.cdn(cdnPath)));
        }
      }
    }
    if (a.font) ensureExtraFont(a.font, doc);
  }
  return [...urls];
}

/** Returns true if every image needed by `urls` is already decoded in memory. */
export function areImagesReady(urls: string[]): boolean {
  for (const u of urls) {
    if (!resolvedImages.has(u)) return false;
  }
  return true;
}

/** Ensure every image in `urls` is loaded & decoded. */
export async function preloadImages(urls: string[]): Promise<void> {
  const missing = urls.filter((u) => !resolvedImages.has(u));
  if (!missing.length) return;
  await Promise.all(missing.map(loadImage));
}

/** Check whether a step draws any text (used to decide if font-load redraw is needed). */
export function stepHasText(view: StepView): boolean {
  for (const n of view.nodes) {
    if (n.type === 'itext' || n.type === 'text') return true;
    if (n.attr.text) return true;
  }
  return false;
}

/** Build the local-to-canvas DOMMatrix matching placement() + flip/skew. */
function placementMatrix(meta: RaidplanMeta, p: Placement): DOMMatrix {
  const m = new DOMMatrix();
  m.translateSelf(p.cx, p.cy);
  if (p.angle) m.rotateSelf(p.angle);
  const fx = meta.flip?.x === true || meta.flip?.x === 1 ? -1 : 1;
  const fy = meta.flip?.y === true || meta.flip?.y === 1 ? -1 : 1;
  if (p.sx * fx !== 1 || p.sy * fy !== 1) m.scaleSelf(p.sx * fx, p.sy * fy);
  if (meta.skew?.x) m.skewXSelf(meta.skew.x);
  if (meta.skew?.y) m.skewYSelf(meta.skew.y);
  return m;
}

function applyMatrix(ctx: CanvasRenderingContext2D, m: DOMMatrix) {
  ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
}

function dashPattern(a: RaidplanAttr, sw: number): number[] {
  if (a.strokeStyle === 'dash') return [3 * sw, 2 * sw];
  if (a.strokeStyle === 'dot') return [sw, 1.2 * sw];
  return [];
}

/**
 * Stroke a local-space Path2D in 1200x675 canvas space so line width stays
 * invariant under non-uniform object scaling (matching SVG non-scaling-stroke).
 */
function strokeNonScaling(
  ctx: CanvasRenderingContext2D,
  localPath: Path2D,
  localMatrix: DOMMatrix,
  canvasScale: number,
  color: string,
  sw: number,
  inside: boolean,
  dash: number[]
) {
  const Path2DCtor = path2DCtor(ctx);
  const canvasPath = new Path2DCtor();
  canvasPath.addPath(localPath, {
    a: localMatrix.a,
    b: localMatrix.b,
    c: localMatrix.c,
    d: localMatrix.d,
    e: localMatrix.e,
    f: localMatrix.f
  });
  ctx.save();
  ctx.setTransform(canvasScale, 0, 0, canvasScale, 0, 0);
  if (inside) {
    ctx.clip(canvasPath, 'evenodd');
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = inside ? sw * 2 : sw;
  if (dash.length) ctx.setLineDash(dash);
  ctx.stroke(canvasPath);
  ctx.restore();
}

function traceArenaPath(ctx: CanvasRenderingContext2D, shapeKind: string, w: number, h: number) {
  ctx.beginPath();
  if (shapeKind === 'circle') {
    ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else {
    ctx.rect(-w / 2, -h / 2, w, h);
  }
}

function drawArena(
  ctx: CanvasRenderingContext2D,
  node: RaidplanNode,
  assetUrl: (rel: string) => string
) {
  const a = node.attr;
  const mapMode = !!a.map && a.map !== 'custom';
  const shapeKind = a.shape || 'circle';
  const bg = a.bgColor || '#2b2b2b';
  const gridColor = a.gridColor || '#7b7b7b';
  const sw = Math.min(12, Math.max(1, a.strokeWidth ?? 1));
  const fullCanvas = mapMode || shapeKind === 'image';
  const aw = fullCanvas ? CANVAS_W : Math.min(1200, Math.max(100, a.arenaWidth ?? 600));
  const ah = fullCanvas ? CANVAS_H : Math.min(675, Math.max(100, a.arenaHeight ?? 600));
  const gridX = Math.min(32, Math.max(0, a.gridX ?? 8));
  const gridY = Math.min(32, Math.max(0, a.gridY ?? 8));
  const gridRadial = Math.min(32, Math.max(0, a.gridRadial ?? 0));
  const gridSpoke = Math.min(32, Math.max(0, a.gridSpoke ?? 0));
  const rot = ((a.gridRotation ?? 0) * Math.PI) / 180;
  const img = a.localImage ? resolvedImages.get(assetUrl(a.localImage)) : undefined;
  const [vAlign, hAlign] = (a.imageAlign || 'center-center').split('-');

  ctx.save();
  ctx.translate(CANVAS_W / 2, CANVAS_H / 2);

  if (mapMode) {
    safeDrawImage(ctx, img, -aw / 2, -ah / 2, aw, ah);
    ctx.restore();
    return;
  }

  if (visibleColor(bg) && !fullCanvas) {
    traceArenaPath(ctx, shapeKind, aw, ah);
    ctx.fillStyle = bg;
    ctx.fill();
  }

  ctx.save();
  if (!fullCanvas) {
    traceArenaPath(ctx, shapeKind, aw, ah);
    ctx.clip();
  }

  if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const rect = fitImageRect(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      -aw / 2,
      -ah / 2,
      aw,
      ah,
      fullCanvas ? 'meet' : 'slice',
      hAlign,
      vAlign
    );
    safeDrawImage(ctx, img, rect.x, rect.y, rect.w, rect.h);
  }

  if (gridX > 1 || gridY > 1 || gridSpoke > 0 || gridRadial > 0) {
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = sw;
    if (gridX > 1 || gridY > 1 || gridSpoke > 0) {
      ctx.beginPath();
      for (let i = 0; i < gridX - 1; i++) {
        const x = -aw / 2 + ((i + 1) * aw) / gridX;
        ctx.moveTo(x, -ah / 2);
        ctx.lineTo(x, ah / 2);
      }
      for (let i = 0; i < gridY - 1; i++) {
        const y = -ah / 2 + ((i + 1) * ah) / gridY;
        ctx.moveTo(-aw / 2, y);
        ctx.lineTo(aw / 2, y);
      }
      const spokeLen = Math.max(aw, ah);
      for (let i = 0; i < gridSpoke; i++) {
        const t = rot + (i * 2 * Math.PI) / gridSpoke;
        ctx.moveTo(0, 0);
        ctx.lineTo(spokeLen * Math.sin(t), -spokeLen * Math.cos(t));
      }
      ctx.stroke();
    }
    if (gridRadial > 0) {
      for (let i = 0; i < gridRadial; i++) {
        ctx.beginPath();
        ctx.ellipse(
          0,
          0,
          ((i + 1) * aw) / 2 / gridRadial,
          ((i + 1) * ah) / 2 / gridRadial,
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  if (!fullCanvas) {
    traceArenaPath(ctx, shapeKind, aw - (sw + 1), ah - (sw + 1));
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = sw + 1;
    ctx.stroke();
  }

  ctx.restore();
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  l: LabelSpec,
  p: Placement,
  w: number,
  h: number
) {
  if (!l.text) return;
  ctx.save();
  ctx.font = `${l.fontSize}px ${fontFamily(l.font)}`;
  ctx.textBaseline = 'alphabetic';
  const measuredW = ctx.measureText(l.text).width;
  const lay = labelLayout(l, p, w, h, measuredW);
  ctx.textAlign = lay.anchor === 'middle' ? 'center' : lay.anchor === 'end' ? 'right' : 'left';

  if (visibleColor(l.background)) {
    ctx.fillStyle = l.background;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(lay.box.x, lay.box.y, lay.box.w, lay.box.h, 3);
    } else {
      ctx.rect(lay.box.x, lay.box.y, lay.box.w, lay.box.h);
    }
    ctx.fill();
  }

  const strokeColor = visibleColor(l.stroke) ? l.stroke : undefined;
  if (!strokeColor) {
    ctx.fillStyle = TEXT_SHADOW;
    ctx.fillText(l.text, lay.x + 1, lay.baseline + 1);
  } else {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = l.strokeWidth;
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.strokeText(l.text, lay.x, lay.baseline);
  }
  ctx.fillStyle = l.color;
  ctx.fillText(l.text, lay.x, lay.baseline);
  ctx.restore();
}

function drawShape(ctx: CanvasRenderingContext2D, node: RaidplanNode, canvasScale: number) {
  const a = node.attr;
  const w = node.meta.size?.w ?? (node.type === 'arrow' ? 32 : 64);
  const h = node.meta.size?.h ?? 64;
  const sw = a.strokeWidth || 0;
  const p = placement(node.meta, w, h, 0, a.strokePosition === 'center' ? sw : 0);
  const d = shapeOutline(node, p, w, h);
  if (!d) return;
  const Path2DCtor = path2DCtor(ctx);
  const localPath = new Path2DCtor(d);
  const mat = placementMatrix(node.meta, p);
  const strokeColor = visibleColor(a.stroke) && sw > 0 ? a.stroke : undefined;
  const inside = !!strokeColor && a.strokePosition !== 'center';

  ctx.save();
  if (a.opacity !== undefined) ctx.globalAlpha *= a.opacity;
  applyMatrix(ctx, mat);
  if (visibleColor(a.fill)) {
    ctx.fillStyle = a.fill;
    ctx.fill(localPath, 'evenodd');
  }
  if (strokeColor) {
    const dash = dashPattern(a, inside ? sw * 2 : sw);
    strokeNonScaling(ctx, localPath, mat, canvasScale, strokeColor, sw, inside, dash);
  }
  ctx.restore();

  drawLabel(ctx, shapeLabel(a), p, w, h);
}

function drawMarker(
  ctx: CanvasRenderingContext2D,
  node: RaidplanNode,
  canvasScale: number,
  assetUrl: (rel: string) => string
) {
  const a = node.attr;
  const w = node.meta.size?.w ?? 84;
  const h = node.meta.size?.h ?? 84;
  const p = placement(node.meta, w, h);
  const border = a.styleBorder ?? a.border;
  const mat = placementMatrix(node.meta, p);

  ctx.save();
  applyMatrix(ctx, mat);
  if (visibleColor(a.bgColor)) {
    ctx.fillStyle = a.bgColor;
    ctx.fillRect(-w / 2, -h / 2, w, h);
  }
  if (a.asset) {
    const img = resolvedImages.get(assetUrl(localPaths.cdn(markerAssetPath(a.asset))));
    safeDrawImage(ctx, img, -w / 2, -h / 2, w, h);
  }
  if (visibleColor(border)) {
    const Path2DCtor = path2DCtor(ctx);
    const rectPath = new Path2DCtor();
    rectPath.rect(-w / 2, -h / 2, w, h);
    strokeNonScaling(ctx, rectPath, mat, canvasScale, border, 1.3, false, []);
  }
  ctx.restore();

  drawLabel(ctx, markerLabel(a), p, w, h);
}

function drawWaypoint(
  ctx: CanvasRenderingContext2D,
  node: RaidplanNode,
  assetUrl: (rel: string) => string
) {
  const wayId = node.attr.wayId || '1';
  const rgb = WAYPOINT_RGB[wayId] ?? '221,110,122';
  const p = placement(node.meta, node.meta.size?.w ?? 82, node.meta.size?.h ?? 82);
  const mat = placementMatrix(node.meta, p);

  ctx.save();
  applyMatrix(ctx, mat);
  if (!node.attr.hideBg) {
    ctx.fillStyle = `rgba(${rgb},0.4)`;
    ctx.strokeStyle = `rgba(${rgb},0.8)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (Number.isNaN(Number(wayId))) {
      ctx.arc(0, 0, 40, 0, Math.PI * 2);
    } else {
      ctx.rect(-40, -40, 80, 80);
    }
    ctx.fill();
    ctx.stroke();
  }
  const img = resolvedImages.get(assetUrl(localPaths.cdn(waypointAssetPath(wayId))));
  safeDrawImage(ctx, img, -40, -40, 80, 80);
  ctx.restore();
}

function resolveColorToken(token: string, colorA: string, colorB: string): string {
  return token.replaceAll('%A%', colorA).replaceAll('%B%', colorB);
}

function resolveAbilityPaint(
  ctx: CanvasRenderingContext2D,
  paint: AbilityPaint | undefined,
  colorA: string,
  colorB: string,
  gradients: Map<
    string,
    {
      cx: number;
      cy: number;
      r: number;
      stops: { offset: number; color: string; opacity: number }[];
    }
  >
): string | CanvasGradient | undefined {
  if (!paint) return undefined;
  if (typeof paint === 'string') return resolveColorToken(paint, colorA, colorB);
  const g = gradients.get(paint.gradientId);
  if (!g) return undefined;
  const grad = ctx.createRadialGradient(g.cx, g.cy, 0, g.cx, g.cy, g.r);
  for (const s of g.stops) {
    const baseColor = resolveColorToken(s.color, colorA, colorB);
    const stopColor = s.opacity < 1 ? (withAlpha(baseColor, s.opacity) ?? baseColor) : baseColor;
    grad.addColorStop(s.offset, stopColor);
  }
  return grad;
}

function drawAbility(
  ctx: CanvasRenderingContext2D,
  node: RaidplanNode,
  assetUrl: (rel: string) => string
) {
  const a = node.attr;
  const parsed = parseAbility(a.abilityId || 'ff-stack');
  if (!parsed) return;
  const w = node.meta.size?.w ?? 100;
  const h = node.meta.size?.h ?? 100;
  const p = placement(node.meta, w, h);
  const colorA = a.colorA || '#000000';
  const colorB = a.colorB || '#000000';

  ctx.save();
  ctx.globalAlpha *= Math.min(1, a.opacity ?? 1);
  applyMatrix(ctx, placementMatrix(node.meta, p));
  ctx.translate(-w / 2, -h / 2);
  ctx.scale(w / 100, h / 100);

  for (const op of parsed.ops) {
    if (op.kind === 'image') {
      const img = resolvedImages.get(assetUrl(localPaths.cdn(op.cdnPath)));
      safeDrawImage(ctx, img, op.x, op.y, op.w, op.h);
      continue;
    }
    const fill = resolveAbilityPaint(ctx, op.fill, colorA, colorB, parsed.gradients);
    const stroke = resolveAbilityPaint(ctx, op.stroke, colorA, colorB, parsed.gradients);

    if (op.kind === 'path') {
      const path = getCachedPath2D(ctx, op.d);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill(path);
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = op.strokeWidth ?? 1;
        ctx.stroke(path);
      }
    } else if (op.kind === 'circle') {
      ctx.beginPath();
      ctx.arc(op.cx, op.cy, op.r, 0, Math.PI * 2);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = op.strokeWidth ?? 1;
        ctx.stroke();
      }
    } else if (op.kind === 'rect') {
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fillRect(op.x, op.y, op.w, op.h);
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = op.strokeWidth ?? 1;
        ctx.strokeRect(op.x, op.y, op.w, op.h);
      }
    }
  }
  ctx.restore();
}

function buildFontString(
  fontSize: number,
  family: string,
  weight?: string,
  style?: string
): string {
  const parts: string[] = [];
  if (style && style !== 'normal') parts.push(style);
  if (weight && weight !== 'normal') parts.push(weight);
  parts.push(`${fontSize}px`, family);
  return parts.join(' ');
}

function drawTextLinesPass(
  ctx: CanvasRenderingContext2D,
  lines: TextRun[][],
  x: number,
  top: number,
  fontSize: number,
  family: string,
  baseWeight: string | undefined,
  baseStyle: string | undefined,
  baseFill: string,
  align: CanvasTextAlign,
  shadow: boolean,
  strokeColor: string | undefined,
  strokeWidth: number | undefined,
  underline: boolean,
  linethrough: boolean
) {
  const adv = lineAdvance(fontSize);
  const baseOffset = firstBaseline(fontSize);
  const dx = shadow ? 1 : 0;
  const dy = shadow ? 1 : 0;

  for (let i = 0; i < lines.length; i++) {
    const runs = lines[i];
    if (!runs.length) continue;
    const y = top + i * adv + baseOffset + dy;

    if (runs.length === 1 && !runs[0].style) {
      const text = runs[0].text;
      ctx.font = buildFontString(fontSize, family, baseWeight, baseStyle);
      ctx.textAlign = align;
      if (!shadow && strokeColor && strokeWidth) {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = strokeWidth;
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.strokeText(text, x + dx, y);
      }
      ctx.fillStyle = shadow ? TEXT_SHADOW : baseFill;
      ctx.fillText(text, x + dx, y);

      if (!shadow && (underline || linethrough)) {
        const tw = ctx.measureText(text).width;
        const startX = align === 'center' ? x - tw / 2 : align === 'right' ? x - tw : x;
        drawDecoration(ctx, startX, tw, y, fontSize, baseFill, underline, linethrough);
      }
      continue;
    }

    // Multi-run line: measure each styled run to position horizontally.
    const measured = runs.map((run) => {
      const f = buildFontString(
        fontSize,
        family,
        run.style?.fontWeight ?? baseWeight,
        run.style?.fontStyle ?? baseStyle
      );
      ctx.font = f;
      return { run, font: f, width: ctx.measureText(run.text).width };
    });
    const totalW = measured.reduce((sum, m) => sum + m.width, 0);
    let cursorX = (align === 'center' ? x - totalW / 2 : align === 'right' ? x - totalW : x) + dx;
    ctx.textAlign = 'left';

    for (const m of measured) {
      ctx.font = m.font;
      const fill = shadow ? TEXT_SHADOW : (m.run.style?.fill ?? baseFill);
      if (!shadow && strokeColor && strokeWidth) {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = strokeWidth;
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.strokeText(m.run.text, cursorX, y);
      }
      ctx.fillStyle = fill;
      ctx.fillText(m.run.text, cursorX, y);
      if (!shadow && (underline || linethrough)) {
        drawDecoration(ctx, cursorX, m.width, y, fontSize, fill, underline, linethrough);
      }
      cursorX += m.width;
    }
  }
}

function drawDecoration(
  ctx: CanvasRenderingContext2D,
  x: number,
  w: number,
  baseline: number,
  fontSize: number,
  color: string,
  underline: boolean,
  linethrough: boolean
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, fontSize * 0.06);
  ctx.beginPath();
  if (underline) {
    const uy = baseline + fontSize * 0.12;
    ctx.moveTo(x, uy);
    ctx.lineTo(x + w, uy);
  }
  if (linethrough) {
    const ly = baseline - fontSize * 0.3;
    ctx.moveTo(x, ly);
    ctx.lineTo(x + w, ly);
  }
  ctx.stroke();
  ctx.restore();
}

function drawItext(ctx: CanvasRenderingContext2D, node: RaidplanNode) {
  const a = node.attr;
  const fontSize = Number(a.fontSize) || 40;
  const lines = styledLines(a.text || 'Text', a.styles);
  const pad = visibleColor(a.backgroundColor) ? 2 : 0;
  const textH = textBlockHeight(fontSize, lines.length) + 2 * pad;
  const w = node.meta.size?.w ?? 0;
  const h = a.autoHeight === false ? Math.max(node.meta.size?.h ?? 0, textH) : textH;
  const p = placement(node.meta, w, h);
  const slack = h - textH;
  const top =
    -h / 2 +
    pad +
    (slack > 0 && a.verticalAlign === 'middle'
      ? slack / 2
      : slack > 0 && a.verticalAlign === 'bottom'
        ? slack
        : 0);
  const align: CanvasTextAlign =
    a.textAlign === 'center' ? 'center' : a.textAlign === 'right' ? 'right' : 'left';
  const x = align === 'center' ? 0 : align === 'right' ? w / 2 - pad : -w / 2 + pad;
  const strokeColor = visibleColor(a.stroke) ? a.stroke : undefined;
  const family = fontFamily(a.font);
  const baseFill = a.fill || '#FFFFFF';
  const strokeWidth = strokeColor ? (a.strokeWidth || 1) / Math.abs(p.sx || 1) : undefined;

  ctx.save();
  applyMatrix(ctx, placementMatrix(node.meta, p));
  ctx.textBaseline = 'alphabetic';

  if (pad && a.backgroundColor) {
    ctx.fillStyle = a.backgroundColor;
    ctx.fillRect(-w / 2, -h / 2, w, h);
  }

  if (!strokeColor) {
    drawTextLinesPass(
      ctx,
      lines,
      x,
      top,
      fontSize,
      family,
      a.fontWeight,
      a.fontStyle,
      baseFill,
      align,
      true,
      undefined,
      undefined,
      false,
      false
    );
  }
  drawTextLinesPass(
    ctx,
    lines,
    x,
    top,
    fontSize,
    family,
    a.fontWeight,
    a.fontStyle,
    baseFill,
    align,
    false,
    strokeColor,
    strokeWidth,
    !!a.underline,
    !!a.linethrough
  );
  ctx.restore();
}

function drawEmoji(
  ctx: CanvasRenderingContext2D,
  node: RaidplanNode,
  assetUrl: (rel: string) => string
) {
  const w = node.meta.size?.w ?? 32;
  const h = node.meta.size?.h ?? 32;
  const p = placement(node.meta, w, h);
  const img = resolvedImages.get(assetUrl(localPaths.emoji(node.attr.emoji || '🙂')));
  if (!img) return;
  ctx.save();
  applyMatrix(ctx, placementMatrix(node.meta, p));
  safeDrawImage(ctx, img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

function drawFreehandPath(ctx: CanvasRenderingContext2D, node: RaidplanNode) {
  const a = node.attr;
  const sp = getSmoothPath(ctx, node);
  if (!sp.d) return;
  const sw = a.strokeWidth || 4;
  const p = placement(node.meta, node.meta.size?.w ?? 0, node.meta.size?.h ?? 0, sw);

  ctx.save();
  if (a.opacity !== undefined) ctx.globalAlpha *= a.opacity;
  applyMatrix(ctx, placementMatrix(node.meta, p));
  ctx.translate(-sp.cx, -sp.cy);
  ctx.strokeStyle = a.stroke ?? '#000000';
  ctx.lineWidth = sw;
  ctx.lineCap = a.strokeLineCap ?? 'round';
  ctx.lineJoin = a.strokeLineJoin ?? 'round';
  ctx.miterLimit = a.strokeMiterLimit ?? 10;
  ctx.stroke(sp.path);
  ctx.restore();
}

const maskScratchByDoc = new WeakMap<Document, HTMLCanvasElement>();

function drawSpotlights(
  ctx: CanvasRenderingContext2D,
  view: StepView,
  highlight: string[],
  canvasWidth: number,
  canvasHeight: number
) {
  const spotlights = spotlightsForStep(view, highlight);
  if (!spotlights.length) return;

  ctx.save();
  if (spotlights.length === 1) {
    const s = spotlights[0];
    ctx.beginPath();
    ctx.rect(0, 0, CANVAS_W, CANVAS_H);
    ctx.moveTo(s.x + s.r, s.y);
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fill('evenodd');
  } else {
    // Use a single reusable scratch canvas per document for multi-circle cutouts
    // so overlapping spotlights never double-invert and PiP windows stay same-doc.
    const doc = ctx.canvas.ownerDocument ?? document;
    let maskScratch = maskScratchByDoc.get(doc);
    if (!maskScratch) {
      maskScratch = doc.createElement('canvas');
      maskScratchByDoc.set(doc, maskScratch);
    }
    if (maskScratch.width !== canvasWidth || maskScratch.height !== canvasHeight) {
      maskScratch.width = canvasWidth;
      maskScratch.height = canvasHeight;
    }
    const mctx = maskScratch.getContext('2d')!;
    const scale = canvasWidth / CANVAS_W;
    mctx.setTransform(scale, 0, 0, scale, 0, 0);
    mctx.globalCompositeOperation = 'source-over';
    mctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    mctx.fillStyle = 'rgba(0,0,0,0.55)';
    mctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    mctx.globalCompositeOperation = 'destination-out';
    mctx.fillStyle = '#000';
    for (const s of spotlights) {
      mctx.beginPath();
      mctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      mctx.fill();
    }
    ctx.drawImage(maskScratch, 0, 0, CANVAS_W, CANVAS_H);
  }

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3;
  for (const s of spotlights) {
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Render a single Raidplan step onto `canvas`. */
export function drawBoardToCanvas(
  canvas: HTMLCanvasElement,
  view: StepView,
  highlight: string[],
  assetUrl: (rel: string) => string,
  width: number,
  height: number
) {
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const scale = width / CANVAS_W;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  if (view.arena) {
    drawArena(ctx, view.arena, assetUrl);
  }

  for (const node of view.nodes) {
    switch (node.type) {
      case 'rect':
      case 'circle':
      case 'triangle':
      case 'arrow':
        drawShape(ctx, node, scale);
        break;
      case 'marker':
        drawMarker(ctx, node, scale, assetUrl);
        break;
      case 'waypoint':
        drawWaypoint(ctx, node, assetUrl);
        break;
      case 'ability':
        drawAbility(ctx, node, assetUrl);
        break;
      case 'itext':
      case 'text':
        drawItext(ctx, node);
        break;
      case 'emoji':
        drawEmoji(ctx, node, assetUrl);
        break;
      case 'path':
        drawFreehandPath(ctx, node);
        break;
    }
  }

  if (highlight.length) {
    drawSpotlights(ctx, view, highlight, width, height);
  }
}

// Frame-budgeted paint scheduler keyed per Window: spreads cheatsheet bursts
// across rAF ticks on the host window AND runs on the PiP window's own rAF so
// an overlay never stalls when the main tab is backgrounded behind the game.
const FRAME_BUDGET_MS = 8;
interface WindowPaintQueue {
  queue: Map<HTMLCanvasElement, () => void>;
  rafId: number | undefined;
}
const queuesByWindow = new WeakMap<Window, WindowPaintQueue>();

function getWindowQueue(win: Window): WindowPaintQueue {
  let entry = queuesByWindow.get(win);
  if (!entry) {
    entry = { queue: new Map(), rafId: undefined };
    queuesByWindow.set(win, entry);
  }
  return entry;
}

function flushWindowQueue(win: Window, state: WindowPaintQueue) {
  state.rafId = undefined;
  const start = performance.now();
  try {
    while (state.queue.size > 0) {
      const next = state.queue.entries().next().value;
      if (!next) break;
      const [canvas, fn] = next;
      state.queue.delete(canvas);
      try {
        fn();
      } catch (err) {
        console.error('[raidplan] canvas paint failed', err);
      }
      if (performance.now() - start >= FRAME_BUDGET_MS) break;
    }
  } finally {
    if (state.queue.size > 0) {
      state.rafId = win.requestAnimationFrame(() => flushWindowQueue(win, state));
    }
  }
}

function ownerWindow(canvas: HTMLCanvasElement): Window | undefined {
  return canvas.ownerDocument?.defaultView ?? (typeof window !== 'undefined' ? window : undefined);
}

export function scheduleCanvasPaint(canvas: HTMLCanvasElement, fn: () => void) {
  const win = ownerWindow(canvas);
  if (!win || typeof win.requestAnimationFrame !== 'function') {
    try {
      fn();
    } catch (err) {
      console.error('[raidplan] canvas paint failed', err);
    }
    return;
  }
  const state = getWindowQueue(win);
  state.queue.set(canvas, fn);
  if (state.rafId === undefined) {
    state.rafId = win.requestAnimationFrame(() => flushWindowQueue(win, state));
  }
}

export function cancelCanvasPaint(canvas: HTMLCanvasElement) {
  const win = ownerWindow(canvas);
  if (!win) return;
  const state = queuesByWindow.get(win);
  if (!state) return;
  state.queue.delete(canvas);
  if (state.queue.size === 0 && state.rafId !== undefined) {
    win.cancelAnimationFrame(state.rafId);
    state.rafId = undefined;
  }
}
