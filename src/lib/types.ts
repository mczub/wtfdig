export type Role = 'Tank' | 'Healer' | 'Melee' | 'Ranged';

export interface FightRoleOption {
  /** Button text shown in the selector, e.g. "MT", "Shield". */
  label: string;
  /** Underlying role this option maps to. */
  role: Role;
  /** Underlying party (1 or 2) this option maps to. */
  party: number;
  /** Optional shorter abbreviation for compact display (defaults to label). */
  abbrev?: string;
}
export type Alliance = 'A' | 'B' | 'C';
export type Alignment = 'original' | 'truenorth' | 'relative';

export interface PlayerMechStrat {
  role?: Role;
  party?: number;
  toggleKey?: string;
  toggleValue?: string;
  description: string | Record<string, string>;
  imageUrl?: string | Record<string, string> | ImageUrls;
  imageRotated?: string;
  mask?: string | Record<string, string>;
  transform?: string;
  alignmentTransforms?: Record<Alignment, string>;
  alignmentImages?: Record<Alignment, string>;
  alignmentMasks?: Record<Alignment, string>;
}

export type StratRecord = Record<string, string | Record<string, string | PlayerMechStrat>>;

export interface MechanicStrat {
  mechanic: string;
  /** What the mechanic does. Shown with a notepad icon (and hideable) when the
   * fight has `separateDescriptionAction` set. */
  description?: string | Record<string, string>;
  /** What the player should do. Shown with a play icon when the fight has
   * `separateDescriptionAction` set. */
  action?: string | Record<string, string>;
  notes?: string | Record<string, string>;
  strats?: PlayerMechStrat[];
  imageUrl?: string | Record<string, string> | ImageUrls;
  arenaData?: import('$lib/arena').ArenaDiagramData;
  url?: string | Record<string, string>;
  /** CSS transform applied to the mech image regardless of alignment. */
  transform?: string;
  /** CSS transform per alignment (e.g. rotate to tower-relative north). */
  alignmentTransforms?: Partial<Record<Alignment, string>>;
}

export interface ImageUrls {
  default: string;
  // tagValue: url; matches on tag defined at mech level
  alt?: Record<string, string>;
}

export interface PhaseStrats {
  phaseName: string;
  tag?: string;
  description?: string | Record<string, string>;
  imageUrl?: string | Record<string, string> | ImageUrls;
  mask?: string | Record<string, string>;
  boardCode?: string | string[] | Record<string, string | string[]>;
  mechs?: MechanicStrat[] | Record<string, MechanicStrat[]>;
  url?: string | Record<string, string>;
}

export interface Strat {
  stratName: string;
  stratUrl: string | Record<string, string>;
  description: string | Record<string, string>;
  notes?: string;
  strats: PhaseStrats[];
}

export interface TimelineItem {
  mechName: string;
  mechType: string;
  mechTag?: string;
  startTimeMs: number;
}

export interface FightToggleOption {
  value: string;
  label: string;
  badges?: Badge[];
  url?: FightToggleUrl | FightToggleUrl[];
}

export interface FightToggleUrl {
  name: string;
  url: string;
}

export interface FightToggleConfig {
  key: string;
  label: string;
  defaultValue: string | null;
  options: FightToggleOption[];
  excludeFromUrl?: boolean;
  isMechToggle?: boolean;
  phaseTag?: string;
}

export interface FightOptionsContext {
  stratName?: string;
  role?: Role;
  party?: number;
  stratState: Record<string, string | null>;
}

export interface FightPFContext {
  stratName?: string;
  stratState: Record<string, string | null>;
  currentUrl?: string;
}

export interface ToggledUrl {
  toggles: Record<string, string>;
  url: string;
}

export interface Badge {
  text: string;
  class: string;
}

export interface FightStratConfig {
  [stratName: string]: {
    label: string;
    badges?: Badge[];
    jpRoles?: boolean;
    defaults?: Record<string, string>;
    defaultPfDescription?: string;
    /** `planName` of the mit plan (from `FightConfig.mitPlans`) to switch to when
     * this strat is selected. A manual mit-plan pick persists until the strat changes. */
    mitPlan?: string;
  };
}

export interface FightConfig {
  fightKey: string;
  title: string;
  abbreviatedTitle?: string;
  subtitle: string;
  cheatsheetTitle: string;
  showAllToggleUrls?: boolean;
  strats: FightStratConfig;
  toggles?: FightToggleConfig[];
  tabTags?: Record<string, string[]>;
  /** Tab names (keys of `tabTags`) to flag with an in-progress / under-construction icon. */
  inProgressTabs?: string[];
  useMainPageTabs?: boolean;
  defaultStratName?: string;
  timeline?: TimelineItem[];
  splitTimeline?: boolean;
  useEvenTimelineSpacing?: boolean;
  posterLayout?: PosterLayout;
  posterEnabled?: boolean;
  /** Path of this fight's customizable cheatsheet page, e.g. '/ultimates/ucob/cheatsheet'. */
  cheatsheetBuilderUrl?: string;
  /** Custom role selector options. When set, replaces the default 4-role + 2-group selector. */
  roleOptions?: FightRoleOption[];
  additionalResources?: {
    title: string;
    description?: string;
    links: { text: string; url: string }[];
  };
  /** Explanations of how the toggle strats differ. An optional `tab` scopes an
   * entry to a single tab (key of `tabTags`); entries without `tab` show on every
   * tab. The "difference" card shows only the entries relevant to the active tab.
   * `tag` + `value` tie an entry to a toggle option (toggle key + option value) so
   * the currently-selected strat is highlighted. */
  stratDifferences?: {
    label: string;
    description: string;
    tab?: string;
    tag?: string;
    value?: string;
    /** Optional sub-category heading within a tab (e.g. 'Bowels', 'Black Hole').
     * Consecutive entries sharing a category are grouped under one heading. */
    category?: string;
    /** Optional badges (e.g. region tags like `{ text: 'NA', class: 'na-badge' }`). */
    badges?: Badge[];
  }[];
  allianceOptions?: Alliance[];
  alignmentOptions?: { value: Alignment; label: string }[];
  /** When set, each mechanic's `description` (what happens) and `action` (what to
   * do) render as separate icon-prefixed blocks, and a "Hide descriptions" toggle
   * appears in the settings popover. */
  separateDescriptionAction?: boolean;
  /** Mitigation plans shown in the collapsible "Mits" side panel. */
  mitPlans?: MitPlan[];
}

export interface StratOption {
  value: string;
  label: string;
  badges?: Badge[];
}

export interface FightToggleState {
  key: string;
  label: string;
  value: string | null | undefined;
  options: FightToggleOption[];
  isMechToggle?: boolean;
  phaseTag?: string;
}

// Spotlight mask types for SVG overlay
export interface CircleSpotlight {
  type: 'circle';
  x: number;
  y: number;
  r: number;
}

export interface MultiCircleSpotlight {
  type: 'circles';
  circles: { x: number; y: number; r: number }[];
}

export interface RectSpotlight {
  type: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
}

export type SpotlightMask = CircleSpotlight | MultiCircleSpotlight | RectSpotlight;

// Poster Cheatsheet types

export interface PosterSectionDef {
  /** Display title for this section */
  title: string;
  /** Grid column start (1-based) */
  col: number;
  /** Grid row start (1-based) */
  row: number;
  /** Width in grid cells */
  w: number;
  /** Height in grid cells */
  h: number;
  /** Accent color for section border/header */
  accentColor?: string;
  /** The arena diagram data for this section */
  arena: import('$lib/arena').ArenaDiagramData;
  /** Show this section only when the predicate is met. Omitted = always visible. */
  visibleWhen?: import('$lib/arena').VisibilityCondition;
}

export interface PosterLayout {
  /** Grid columns (default 16) */
  cols?: number;
  /** Grid rows (default 9) */
  rows?: number;
  /** Sections placed on the grid */
  sections: PosterSectionDef[];
  /** Poster width in pixels for export (default 1920) */
  width?: number;
  /** Poster height in pixels for export (default 1080) */
  height?: number;
  /** Title displayed at top of poster */
  title?: string;
  /** Subtitle / strat name */
  subtitle?: string;
  /** Background color (default '#1a1a2e') */
  bgColor?: string;
  /** Static image shown instead of the section grid (e.g. a community cheatsheet
   * until a programmatic poster exists). Set width/height to the image size. */
  imageUrl?: string;
}

// Mitigation plan types

export type TankJob = 'PLD' | 'WAR' | 'DRK' | 'GNB';
export type HealerJob = 'WHM' | 'SCH' | 'AST' | 'SGE';
export type MeleeJob = 'MNK' | 'DRG' | 'NIN' | 'SAM' | 'RPR' | 'VPR';
export type RangedJob = 'BRD' | 'MCH' | 'DNC' | 'BLM' | 'SMN' | 'RDM' | 'PCT';
export type Job = TankJob | HealerJob | MeleeJob | RangedJob;

export type TankBoss = 'Chaos' | 'Exdeath';
export type InvulnOrder = 1 | 2;

export interface MechRoleMits {
  role: Role;
  /** Light party (1 = MT/H1/M1/R1, 2 = OT/H2/M2/R2). Omit when it applies to both. */
  party?: number;
  /** Mitigation pressed for this mechanic. Omit when only a carry-over applies. */
  mitigation?: string;
  /** Mitigation still running from an earlier mechanic. */
  carryOver?: string;
  note?: string;
  /** Restrict to specific jobs. Omit when it applies to every job in the role. */
  jobs?: Job[];
  /** Personal (tank buster) mitigation, hidden by the "Party" filter. */
  self?: boolean;
  /** Qualifier shown before the mit, e.g. "first hit". */
  label?: string;
  /** P3 only: which boss the tank holding this entry is on. */
  boss?: TankBoss;
  /** P5 only: whether this entry is for the tank invulning first or second. */
  invuln?: InvulnOrder;
}

export interface MechMits {
  /** Phase tag, matched against `FightConfig.tabTags` for the section label. */
  phase: string;
  startTimeMs: number;
  mechanic: string;
  note?: string;
  /** Roles the `note` applies to; omitted means everyone. */
  noteRoles?: Role[];
  /** The `note` is tank-buster advice, hidden with the self mits by the "Party" filter. */
  noteSelf?: boolean;
  /** Jobs with an extra mitigation should use it here. */
  extras?: boolean;
  mits: MechRoleMits[];
}

export interface MitPlan {
  planName: string;
  label: string;
  url?: string;
  /** Notes per phase tag, shown at the top of that phase's section. */
  phaseNotes?: Record<string, string>;
  mechs: MechMits[];
}
