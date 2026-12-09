/**
 * Snapshot raidplan.io plans into static/raidplan/ so RaidplanBoard can render
 * them without hitting raidplan at runtime.
 *
 *   bun scripts/import-raidplan.ts <code|url> [<code|url> ...]
 *
 * For each plan this writes static/raidplan/plans/<code>.json (the plan's nodes,
 * with arena images pointed at local copies) and downloads every asset the plan
 * uses: marker icons, waypoints and ability SVGs from cdn.raidplan.io, twemoji,
 * and arena images (often imgur/discord links that can disappear; saved as
 * downscaled WebP). It then
 * regenerates src/lib/raidplan/abilities.generated.ts from all downloaded
 * ability SVGs.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import {
  RAIDPLAN_CDN,
  TWEMOJI_CDN,
  abilityAssetPath,
  emojiCodepoints,
  localPaths,
  markerAssetPath,
  waypointAssetPath
} from '../src/lib/raidplan/assets';
import type { RaidplanNode, RaidplanPlan } from '../src/lib/raidplan/types';

const ROOT = join(import.meta.dir, '..');
const OUT = join(ROOT, 'static', 'raidplan');
const ABILITIES_TS = join(ROOT, 'src', 'lib', 'raidplan', 'abilities.generated.ts');
const UA = { 'User-Agent': 'wtfdig raidplan importer (+https://wtfdig.info)' };
const SUPPORTED_VERSION = 2;

const RASTER_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

// Arena images are drawn into raidplan's 1200x675 canvas; 1440x810 (1.2x)
// stays crisp in the fullscreen preview modal while keeping decoded RGBA
// textures ~2.5-3.5x smaller than 2400x1350 uploads.
const ARENA_MAX = { width: 1440, height: 810 };
const ARENA_WEBP_QUALITY = 82;

async function fetchOk(url: string): Promise<Response> {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res;
}

function write(relPath: string, data: string | Uint8Array) {
  const abs = join(OUT, relPath);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, data);
}

/** Download url to static/raidplan/<relPath> unless it's already there. */
async function vendor(url: string, relPath: string): Promise<boolean> {
  if (existsSync(join(OUT, relPath))) return true;
  try {
    const res = await fetchOk(url);
    write(relPath, new Uint8Array(await res.arrayBuffer()));
    return true;
  } catch (e) {
    console.warn(`  ! ${(e as Error).message}`);
    return false;
  }
}

/**
 * Arena images can be any URL; the local copy is named by URL hash. Raster
 * images are downscaled to ARENA_MAX and re-encoded as WebP; SVGs are kept.
 */
async function vendorArenaImage(url: string): Promise<string | undefined> {
  const hash = createHash('sha1').update(url).digest('hex').slice(0, 16);
  const dir = join(OUT, 'arena');
  const existing = existsSync(dir) ? readdirSync(dir).filter((f) => f.startsWith(hash + '.')) : [];
  const done = existing.find((f) => f.endsWith('.webp') || f.endsWith('.svg'));
  if (done) return `arena/${done}`;
  try {
    const res = await fetchOk(url);
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim();
    const data = new Uint8Array(await res.arrayBuffer());
    if (type === 'image/svg+xml') {
      write(`arena/${hash}.svg`, data);
      return `arena/${hash}.svg`;
    }
    if (!RASTER_TYPES.has(type)) throw new Error(`unexpected content-type "${type}" for ${url}`);
    const webp = await sharp(data)
      .resize({ ...ARENA_MAX, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: ARENA_WEBP_QUALITY })
      .toBuffer();
    write(`arena/${hash}.webp`, webp);
    // Drop copies saved in other formats by earlier imports
    for (const f of existing) rmSync(join(dir, f));
    return `arena/${hash}.webp`;
  } catch (e) {
    console.warn(`  ! arena image: ${(e as Error).message}`);
    return undefined;
  }
}

type Catalog = { cdnId: string; bosses: { id: string; cdnId: string }[] };
const catalogCache = new Map<string, Catalog | undefined>();

/** Built-in raidplan maps live at cdn/raid/<raidCdnId>/map/<bossCdnId>-<map>.jpg. */
async function mapImageUrl(raid: string, boss: string, map: string): Promise<string | undefined> {
  if (!catalogCache.has(raid)) {
    const res = await fetchOk(
      `https://raidplan.io/api/catalog/bosses?raids=${encodeURIComponent(raid)}`
    );
    const { raids } = (await res.json()) as { raids: (Catalog & { path: string })[] };
    catalogCache.set(
      raid,
      raids.find((r) => r.path === raid)
    );
  }
  const entry = catalogCache.get(raid);
  const raidCdn = entry?.cdnId ?? raid.split('.').pop();
  const bossCdn = entry?.bosses.find((b) => b.id === boss)?.cdnId ?? boss;
  return `${RAIDPLAN_CDN}/raid/${raidCdn}/map/${bossCdn}-${map}.jpg`;
}

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<unknown>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (queue.length) await fn(queue.shift()!);
    })
  );
}

async function importPlan(input: string) {
  const code = input.match(/raidplan\.io\/plan\/([A-Za-z0-9_-]+)/)?.[1] ?? input;
  console.log(`Importing ${code}`);

  const meta = (await (await fetchOk(`https://raidplan.io/api/plan/${code}`)).json()) as {
    plan: { name: string; doc_url: string };
  };
  const doc = (await (await fetchOk(meta.plan.doc_url)).json()) as {
    version: number;
    steps: number;
    nodes: RaidplanNode[];
  };
  if (doc.version !== SUPPORTED_VERSION) {
    throw new Error(
      `${code}: plan format version ${doc.version}, renderer supports ${SUPPORTED_VERSION}`
    );
  }

  const cdnAssets = new Set<string>();
  const emojis = new Set<string>();
  const arenaUrls = new Map<string, RaidplanNode[]>();

  for (const node of doc.nodes) {
    const a = node.attr;
    switch (node.type) {
      case 'marker':
        if (a.asset) cdnAssets.add(markerAssetPath(a.asset));
        break;
      case 'waypoint':
        cdnAssets.add(waypointAssetPath(a.wayId || '1'));
        break;
      case 'ability':
        cdnAssets.add(abilityAssetPath(a.abilityId || 'ff-stack'));
        break;
      case 'emoji':
        emojis.add(a.emoji || '🙂');
        break;
      case 'arena': {
        const url =
          a.map && a.map !== 'custom'
            ? a.raid && a.boss
              ? await mapImageUrl(a.raid, a.boss, a.map)
              : undefined
            : a.imageUrl && a.imageUrl.length >= 16
              ? a.imageUrl
              : undefined;
        if (url) arenaUrls.set(url, [...(arenaUrls.get(url) ?? []), node]);
        break;
      }
    }
  }

  await pool([...cdnAssets], 6, (p) => vendor(`${RAIDPLAN_CDN}/${p}`, localPaths.cdn(p)));
  await pool([...emojis], 6, (e) =>
    vendor(`${TWEMOJI_CDN}/${emojiCodepoints(e)}.svg`, localPaths.emoji(e))
  );
  await pool([...arenaUrls], 4, async ([url, nodes]) => {
    const local = await vendorArenaImage(url);
    if (local) for (const n of nodes) n.attr.localImage = local;
  });

  const plan: RaidplanPlan = { code, name: meta.plan.name, steps: doc.steps, nodes: doc.nodes };
  write(localPaths.plan(code), JSON.stringify(plan));
  console.log(
    `  ${doc.nodes.length} nodes, ${doc.steps} steps, ${cdnAssets.size} cdn assets, ${emojis.size} emoji, ${arenaUrls.size} arena images`
  );
}

/**
 * Turn each ability SVG into a compact template the renderer can recolor per
 * node. Raidplan tags recolorable elements with ids like RaidPlan_<n>_<colorId>;
 * colorId 1 takes the node's colorA and 2 its colorB (fill if the element has
 * one, else stroke; gradient stops for gradients). Embedded base64 PNGs (such
 * as ff-boss) are extracted to sibling static files (%CDN%...) so browsers
 * decode and share one texture instead of duplicating base64 per instance.
 */
function abilityTemplate(id: string, svg: string, abilityDirRel: string): string {
  const rootTag = svg.match(/<svg[^>]*>/)?.[0] ?? '';
  // Paint attributes on the root (usually fill="none") are inherited, so keep them on a wrapper
  const rootPaint = [...rootTag.matchAll(/\s(fill|stroke|stroke-width)="[^"]*"/g)]
    .map((m) => m[0])
    .join('');
  const rootFillNone = /\sfill="none"/.test(rootPaint);
  const inner = svg
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .trim();
  const placeholder = (colorId: string) => (colorId === '1' ? '%A%' : '%B%');
  let iconIndex = 0;
  let body = inner
    .replace(
      /<(linearGradient|radialGradient)([^>]*id="RaidPlan_\d+_(\d)"[^>]*)>([\s\S]*?)<\/\1>/g,
      (_m, tag, attrs, colorId, gBody) =>
        `<${tag}${attrs}>${gBody.replace(/stop-color="[^"]*"/g, `stop-color="${placeholder(colorId)}"`)}</${tag}>`
    )
    .replace(/<(\w+)([^>]*\bid="RaidPlan_\d+_(\d)"[^>]*)>/g, (m, tag, attrs, colorId) => {
      if (tag.endsWith('Gradient')) return m;
      const color = placeholder(colorId);
      if (/\bfill="(?!none|url)[^"]+"/.test(attrs)) {
        return `<${tag}${attrs.replace(/\bfill="[^"]*"/, `fill="${color}"`)}>`;
      }
      if (/\bstroke="(?!none|url)[^"]+"/.test(attrs)) {
        return `<${tag}${attrs.replace(/\bstroke="[^"]*"/, `stroke="${color}"`)}>`;
      }
      // No paint attribute means the default black fill, which raidplan also recolors
      if (!/\bfill="/.test(attrs) && !rootFillNone) return `<${tag} fill="${color}"${attrs}>`;
      return m;
    })
    .replace(/(?:xlink:)?href="data:image\/(png|webp|jpeg);base64,([^"]+)"/g, (_m, ext, b64) => {
      const suffix = iconIndex++ === 0 ? '' : `-${iconIndex}`;
      const rel = `${abilityDirRel}/${id}-icon${suffix}.${ext}`;
      write(localPaths.cdn(rel), Buffer.from(b64, 'base64'));
      return `href="%CDN%${rel}"`;
    })
    .replace(/\bid="/g, 'id="%P%')
    .replace(/url\(#/g, 'url(#%P%')
    .replace(/href="#/g, 'href="#%P%');

  const roundPathD = (s: string) =>
    s.replace(/\bd="([^"]+)"/g, (_m, d: string) => {
      const rounded = d.replace(/\d+\.\d{2,}/g, (n) => String(Math.round(parseFloat(n) * 10) / 10));
      return `d="${rounded}"`;
    });

  // Merge repeated same-fill paths (e.g. ff-push's 18 chevrons -> 2 paths) when there are no defs
  if (!body.includes('<defs>')) {
    const pathRe = /<path\b[^>]*\bd="([^"]+)"[^>]*\bfill="([^"]+)"[^>]*\/>/g;
    const matches = [...body.matchAll(pathRe)];
    if (matches.length > 2) {
      const byFill = new Map<string, string[]>();
      for (const m of matches) {
        const fill = m[2];
        const list = byFill.get(fill) ?? [];
        list.push(m[1].replace(/\d+\.\d{2,}/g, (n) => String(Math.round(parseFloat(n) * 10) / 10)));
        byFill.set(fill, list);
      }
      const rest = body
        .replace(pathRe, '')
        .replace(/\s*id="%P%[^"]*"/g, '')
        .trim();
      const merged = [...byFill.entries()]
        .map(([fill, ds]) => `<path d="${ds.join(' ')}" fill="${fill}"/>`)
        .join('');
      body = rest ? `${rest}\n${merged}` : merged;
    } else {
      body = roundPathD(body);
    }
  } else {
    body = roundPathD(body);
  }

  // Drop ids that nothing references via url(#...) or href="#..."
  if (!body.includes('url(#') && !body.includes('href="#')) {
    body = body.replace(/\s*id="%P%[^"]*"/g, '');
  }

  return rootPaint ? `<g${rootPaint}>${body}</g>` : body;
}

function writeAbilities() {
  const abilityDirRel = dirname(abilityAssetPath('x')).replace(/\\/g, '/');
  const dir = join(OUT, 'cdn', abilityDirRel);
  if (!existsSync(dir)) return;
  const entries = readdirSync(dir)
    .filter((f) => f.endsWith('.svg'))
    .sort()
    .map((f) => {
      const id = f.replace(/\.svg$/, '');
      const template = abilityTemplate(id, readFileSync(join(dir, f), 'utf8'), abilityDirRel);
      return `  ${JSON.stringify(id)}: ${JSON.stringify(template)}`;
    });
  writeFileSync(
    ABILITIES_TS,
    `// Generated by scripts/import-raidplan.ts - do not edit by hand.\n` +
      `// Ability SVG bodies (100x100 viewBox) with %A%/%B% color, %P% id, and %CDN% asset placeholders.\n` +
      `export const ABILITY_TEMPLATES: Record<string, string> = {\n${entries.join(',\n')}\n};\n`
  );
  console.log(`Wrote ${entries.length} ability templates`);
}

async function optimizeArenas() {
  const dir = join(OUT, 'arena');
  if (!existsSync(dir)) return;
  let saved = 0;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.webp'))) {
    const abs = join(dir, f);
    const data = readFileSync(abs);
    const meta = await sharp(data).metadata();
    if ((meta.width ?? 0) <= ARENA_MAX.width && (meta.height ?? 0) <= ARENA_MAX.height) continue;
    const resized = await sharp(data)
      .resize({ ...ARENA_MAX, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: ARENA_WEBP_QUALITY })
      .toBuffer();
    if (resized.length < data.length) {
      writeFileSync(abs, resized);
      saved += data.length - resized.length;
      const next = await sharp(resized).metadata();
      console.log(
        `  ${f}: ${meta.width}x${meta.height} (${(data.length / 1024).toFixed(0)} KB) -> ${next.width}x${next.height} (${(resized.length / 1024).toFixed(0)} KB)`
      );
    }
  }
  console.log(`Arena optimization saved ${(saved / 1024).toFixed(1)} KB on disk`);
}

/**
 * Firefox's Canvas2D drawImage() draws nothing for SVG images whose root <svg>
 * lacks explicit width/height attributes (Bugzilla #700533). Twemoji SVGs only
 * ship viewBox="0 0 36 36", so stamp width/height from viewBox when absent.
 */
function ensureEmojiSvgDimensions() {
  const dir = join(OUT, 'emoji');
  if (!existsSync(dir)) return;
  let updated = 0;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.svg'))) {
    const abs = join(dir, f);
    const svg = readFileSync(abs, 'utf8');
    if (/<svg\b[^>]*\bwidth=/.test(svg)) continue;
    const vb = svg.match(/viewBox="[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)"/);
    const w = vb?.[1] ?? '36';
    const h = vb?.[2] ?? '36';
    const next = svg.replace(/<svg\b/, `<svg width="${w}" height="${h}"`);
    if (next !== svg) {
      writeFileSync(abs, next);
      updated++;
    }
  }
  if (updated > 0) console.log(`Added explicit dimensions to ${updated} emoji SVGs`);
}

const inputs = process.argv.slice(2);
if (!inputs.length) {
  console.error('usage: bun scripts/import-raidplan.ts <code|url> [...] | --rebuild-assets');
  process.exit(1);
}
if (inputs.includes('--rebuild-assets')) {
  await optimizeArenas();
  ensureEmojiSvgDimensions();
  writeAbilities();
} else {
  for (const input of inputs) await importPlan(input);
  ensureEmojiSvgDimensions();
  writeAbilities();
}
