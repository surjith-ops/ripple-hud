export interface TrackInfo {
  title: string;
  artist: string;
  album: string;
  albumArtUrl?: string;
  durationMs: number;
  positionMs: number;
  isPlaying: boolean;
  playbackRate: number;
  appId?: string;
  lastUpdatedTimestamp: number;
}

export interface LyricWord {
  text: string;
  startTimeMs: number;
  endTimeMs: number;
  originalText?: string;
  romajiText?: string;
}

export interface LyricLine {
  text: string;
  startTimeMs: number;
  endTimeMs: number;
  words?: LyricWord[];
  originalText?: string;
  romajiText?: string;
}

export interface LyricsData {
  trackTitle: string;
  artistName: string;
  isSynced: boolean;
  isWordSynced: boolean;
  rawLyrics?: string;
  lines: LyricLine[];
}

export interface MediaPositionPayload {
  positionMs: number;
  isPlaying: boolean;
  playbackRate: number;
}

export interface TrackSyncPayload {
  track: TrackInfo;
  lyrics?: {
    id?: number;
    trackName?: string;
    artistName?: string;
    albumName?: string;
    duration?: number;
    instrumental?: boolean;
    syncedLyrics?: string;
    plainLyrics?: string;
    lyricsfile?: string;
  } | null;
}

export interface AudioBeatData {
  isBeat: boolean;
  beatIntensity: number;
  bassEnergy: number;
  midEnergy: number;
  trebleEnergy: number;
  spectrumBars: number[];
  smoothBeat?: number;
}

export type TextMovementMode = 'word-pop' | 'single-word' | 'wave-sweep';

export type RomajiDisplayMode = 'dual' | 'romaji' | 'original';

export type HUDTheme = 
  | 'classic-hud'
  | 'dynamic-pill'
  | 'kinetic-scatter'
  | 'ender-pixel'
  | 'word-pop'
  | 'single-word'
  | 'wave-sweep';

export type TextColorMode = 'theme' | 'custom' | 'auto-cover';

export interface HUDPresetSlot {
  id: number;
  name: string;
  theme?: HUDTheme;
  x: number;
  y: number;
  fontSize: number;
  movement: TextMovementMode;
  textColorMode: TextColorMode;
  customTextColor: string;
  showBackdrop: boolean;
  backdropOpacity: number;
  beatBounce: boolean;
  enderColorCombo?: string;
  enderBaseColor?: string;
  enderPopColor?: string;
  showRomaji?: boolean;
  romajiMode?: RomajiDisplayMode;
  waveWordBounce?: boolean;
  updatedAt?: number;
}

export interface HUDSettings {
  theme: HUDTheme;
  movement: TextMovementMode;
  fontSize: number;
  opacity: number;
  showBackdrop: boolean; // Toggleable background for lyrics
  showBackgroundBox: boolean;
  backdropOpacity: number;
  beatBounce: boolean;
  pixelEqualizer: boolean;
  showSongTitle: boolean;
  clickThrough: boolean;
  focalBlur: boolean;
  vocalCountdown: boolean;
  syncOffsetMs: number;
  textColorMode: TextColorMode;
  customTextColor: string; // e.g. '#00F0FF'
  autoColorBoost: boolean; // boosts vibrancy & guarantees contrast against any background
  showRomaji?: boolean; // Transliterate Japanese / Asian lyrics into readable Romaji
  romajiMode?: RomajiDisplayMode; // 'dual' (top romaji, bottom japanese) | 'romaji' (romaji only) | 'original' (japanese only)
  waveWordBounce?: boolean; // When true, enables per-word beat pop on progressive wave flow; when false (default), keeps progressive flow pure smooth liquid wave
  activePresetSlot?: number;
  enderColorCombo?: string; // 'auto-harmony' | 'retro-arcade' | 'cyber-neon' | 'matrix-terminal' | 'amethyst-void' | 'nether-flame' | 'custom'
  enderBaseColor?: string;  // Base color for inactive/upcoming 3D voxel text
  enderPopColor?: string;   // Pop color for active/singing 3D voxel text
}

export const DEFAULT_SETTINGS: HUDSettings = {
  theme: 'classic-hud',
  movement: 'word-pop',
  fontSize: 24,
  opacity: 0.85,
  showBackdrop: false, // Default is 100% transparent floating text!
  showBackgroundBox: false,
  backdropOpacity: 0.85,
  beatBounce: true,
  pixelEqualizer: true,
  showSongTitle: false,
  clickThrough: false,
  focalBlur: true,
  vocalCountdown: true,
  syncOffsetMs: 0,
  textColorMode: 'auto-cover',
  customTextColor: '#00F0FF',
  autoColorBoost: true,
  showRomaji: false,
  romajiMode: 'dual',
  waveWordBounce: false,
  enderColorCombo: 'auto-harmony',
  enderBaseColor: '#55FFFF',
  enderPopColor: '#FFAA00',
};

export const PHONK_KEYWORDS = [
  'phonk',
  'drift phonk',
  'phonk house',
  'phonkwave',
  'phonk beat',
  'phonk instrumental',
  'phonk remix',
  'funk automotivo',
  'automotivo',
  'funk mandelão',
  'funk mandelao',
  'mandelão',
  'mandelao',
  'funk rj',
  'montagem',
  'mtg',
  'brazilian phonk',
  'brazil phonk',
  'dança phonk',
  'danca phonk',
  'cowbell phonk',
  'gym phonk',
  'wave phonk',
  'hardstyle phonk',
  'memphis phonk',
  'sigilkore',
  'фонк',
  'дрифт',
  'монтажем',
  'автомотиво',
];

export const PHONK_ARTISTS = [
  'kordhell',
  'dvrst',
  'interworld',
  'dxrk',
  'dxrk ダーク',
  'hensonn',
  'playamane',
  'kslv',
  'pharmacist',
  'ghostface playa',
  'moondeity',
  'sxmpra',
  'lxst cxntury',
  'mupp',
  'mup phnk',
  'shadxwbxrn',
  'shadowburn',
  'yatashigang',
  'green orxnge',
  'mishtex',
  'svnki',
  'tre savage',
  'freddie dredd',
  'kaito shoma',
  'archez',
  'cowbell cult',
  'baker ya maker',
  'dj smokey',
  'soudiere',
  'slowboy',
  'crazy mano',
  'hxvnd',
  'memphis cult',
  'skeler',
  'plxntkid',
  'fkbounce',
  'prxjek',
  'visxge',
  'nateki',
  'twisted',
  'gideon',
  'dyan dx',
  'scarlxrd',
  'shadowxfunk',
  'dj fk',
  'dj topogigio',
  'playaphonk',
  'gravechill',
  'mc orsen',
  'kute',
  'zxcursed',
  'zxkcursed',
  'sadfriendd',
  'ariis',
  'suicidal-idol',
  'pastel ghost',
  'plenka',
  'pluxry',
  'von storm',
  'shirazz',
  'kilkas',
  'hentai xander',
  'chupapi',
  'chernoburkv',
  'dj blnk',
  'nudora',
  'tokyomane',
];

export function isPhonkTrack(track: TrackInfo | null | undefined): boolean {
  if (!track) return false;
  const title = (track.title || '').toLowerCase();
  const artist = (track.artist || '').toLowerCase();
  const album = (track.album || '').toLowerCase();
  const combined = `${title} ${artist} ${album}`;

  if (PHONK_KEYWORDS.some((kw) => combined.includes(kw))) {
    return true;
  }

  if (PHONK_ARTISTS.some((a) => artist === a || artist.includes(a))) {
    return true;
  }

  // Check if title mentions phonk artist with clean boundary delimiters
  for (const a of PHONK_ARTISTS) {
    const escaped = a.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
    const regex = new RegExp(`(^|[\\s\\[\\(\\-•|x/]|feat\\.?|ft\\.?)${escaped}([\\s\\]\\)\\-•|x/]|$)`, 'i');
    if (regex.test(title)) {
      return true;
    }
  }

  return false;
}

export function isInstrumentalText(text: string | null | undefined): boolean {
  if (!text) return false;
  const cleaned = text.trim().toLowerCase();
  if (
    cleaned === 'instrumental' ||
    cleaned.startsWith('instrumental') ||
    cleaned.includes('instrumental') ||
    cleaned === 'solo' ||
    cleaned.includes('guitar solo') ||
    cleaned.includes('piano solo') ||
    cleaned.includes('sax solo') ||
    cleaned.includes('synth solo') ||
    cleaned === '♪' ||
    cleaned === '♫' ||
    cleaned === '♪♪' ||
    cleaned === '♫♫' ||
    cleaned === '♪ ♪ ♪' ||
    cleaned === '♫ ♪ ♫' ||
    /^\[\s*instrumental.*\]$/i.test(cleaned) ||
    /^\(\s*instrumental.*\)$/i.test(cleaned) ||
    /^\/\/\s*instrumental.*\/\/$/i.test(cleaned) ||
    /^♪.*♪$/.test(cleaned)
  ) {
    return true;
  }
  return false;
}
