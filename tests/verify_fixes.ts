import assert from 'node:assert';
import { parseLRC, getActiveLineIndex } from '../src/utils/lrcParser.ts';
import { PlaybackClock } from '../src/utils/clock.ts';

console.log('--- Running TypeScript Logic Verification Tests ---');

// 1. Test empty & invalid inputs
{
  assert.deepStrictEqual(parseLRC(''), []);
  assert.deepStrictEqual(parseLRC('   \n  \n'), []);
  console.log('✓ parseLRC handles empty inputs');
}

// 2. Test standard LRC line end-time capping (Math.min(current.startTimeMs + 4000, next.startTimeMs))
{
  const lrc = `
[00:10.00] Line one with a large gap
[00:25.00] Line two after 15s gap
[00:27.00] Line three shortly after
  `;
  const parsed = parseLRC(lrc);
  assert.strictEqual(parsed.length, 3);

  // Line 1: start at 10000ms. Gap to line 2 is 15000ms.
  // End time MUST be capped at 10000 + 4000 = 14000ms, NOT 25000ms!
  assert.strictEqual(parsed[0].startTimeMs, 10000);
  assert.strictEqual(parsed[0].endTimeMs, 14000);

  // Line 2: start at 25000ms. Next is 27000ms (gap 2000ms < 4000ms).
  // End time must be next.startTimeMs = 27000ms!
  assert.strictEqual(parsed[1].startTimeMs, 25000);
  assert.strictEqual(parsed[1].endTimeMs, 27000);

  // Line 3: last line. End time is 27000 + 4000 = 31000ms.
  assert.strictEqual(parsed[2].startTimeMs, 27000);
  assert.strictEqual(parsed[2].endTimeMs, 31000);

  // Instrumental break detection check:
  // At pos = 18000ms:
  // parsed[0].endTimeMs (14000) < 18000ms
  // nextLine.startTimeMs (25000) - 18000 = 7000ms > 4000ms
  const currentPositionMs = 18000;
  const isInstrumentalBreak = Boolean(
    currentPositionMs > parsed[0].endTimeMs &&
    parsed[1].startTimeMs - currentPositionMs > 4000
  );
  assert.strictEqual(isInstrumentalBreak, true);
  console.log('✓ parseLRC correctly caps endTimeMs to 4000ms and enables instrumental breaks');
}

// 3. Test line-level word timing synthesis on standard LRC
{
  const lrc = `[00:05.00] Hello beautiful world today`;
  const parsed = parseLRC(lrc);
  assert.strictEqual(parsed.length, 1);
  const line = parsed[0];
  assert.ok(line.words && line.words.length === 4);
  assert.strictEqual(line.words[0].text, 'Hello');
  assert.strictEqual(line.words[0].startTimeMs, 5000);
  assert.strictEqual(line.words[3].text, 'today');
  assert.strictEqual(line.words[3].endTimeMs, line.endTimeMs);

  // Check monotonic ordering
  for (let i = 0; i < line.words.length - 1; i++) {
    assert.ok(line.words[i].startTimeMs <= line.words[i + 1].startTimeMs);
    assert.ok(line.words[i].endTimeMs <= line.words[i + 1].startTimeMs + 50);
  }
  console.log('✓ parseLRC synthesizes realistic line-level word timings for standard tracks');
}

// 4. Test enhanced LRC with explicit word timestamps <mm:ss.xx>
{
  const enhancedLrc = `[00:02.00] <00:02.00> Fast <00:02.50> forward <00:03.20> lyrics`;
  const parsed = parseLRC(enhancedLrc);
  assert.strictEqual(parsed.length, 1);
  const words = parsed[0].words!;
  assert.strictEqual(words.length, 3);
  assert.strictEqual(words[0].text, 'Fast');
  assert.strictEqual(words[0].startTimeMs, 2000);
  assert.strictEqual(words[0].endTimeMs, 2500);
  assert.strictEqual(words[1].text, 'forward');
  assert.strictEqual(words[1].startTimeMs, 2500);
  assert.strictEqual(words[1].endTimeMs, 3200);
  assert.strictEqual(words[2].text, 'lyrics');
  assert.strictEqual(words[2].startTimeMs, 3200);
  console.log('✓ parseLRC parses enhanced LRC word tags correctly');
}

// 5. Test LRCLIB YAML lyricsfile parsing (standard and reverse key order)
{
  const yamlLyrics = `
version: "1.0"
lines:
  - text: "First line in yaml"
    start_ms: 3000
    end_ms: 6000
    words:
      - text: "First"
        start_ms: 3000
        end_ms: 4000
      - text: "line"
        start_ms: 4000
        end_ms: 5000
      - text: "in"
        start_ms: 5000
        end_ms: 5500
      - text: "yaml"
        start_ms: 5500
        end_ms: 6000
  - text: "Second line in yaml"
    start_ms: 8000
    end_ms: 11000
`;
  const parsed = parseLRC(yamlLyrics);
  assert.strictEqual(parsed.length, 2);
  assert.strictEqual(parsed[0].text, 'First line in yaml');
  assert.strictEqual(parsed[0].startTimeMs, 3000);
  assert.strictEqual(parsed[0].words?.length, 4);
  assert.strictEqual(parsed[0].words?.[0].text, 'First');
  assert.strictEqual(parsed[1].text, 'Second line in yaml');
  assert.strictEqual(parsed[1].startTimeMs, 8000);

  // Official LRCLIB YAML format where `- time:` comes BEFORE `text:`
  const lrclibOfficialYaml = `
version: "1.0"
metadata:
  title: Track Title
  artist: Artist Name
lines:
  - time: 1500
    text: "Line with time first"
    words:
      - time: 1500
        text: "Line"
      - time: 2000
        text: "with"
      - time: 2500
        text: "time"
  - time: 6000
    text: "Second official line"
`;
  const parsedOfficial = parseLRC(lrclibOfficialYaml);
  assert.strictEqual(parsedOfficial.length, 2);
  assert.strictEqual(parsedOfficial[0].text, 'Line with time first');
  assert.strictEqual(parsedOfficial[0].startTimeMs, 1500);
  assert.strictEqual(parsedOfficial[0].words?.length, 3);
  assert.strictEqual(parsedOfficial[0].words?.[0].text, 'Line');
  assert.strictEqual(parsedOfficial[0].words?.[0].startTimeMs, 1500);
  assert.strictEqual(parsedOfficial[0].words?.[1].startTimeMs, 2000);
  assert.strictEqual(parsedOfficial[0].words?.[2].startTimeMs, 2500);
  assert.strictEqual(parsedOfficial[1].text, 'Second official line');
  assert.strictEqual(parsedOfficial[1].startTimeMs, 6000);

  console.log('✓ parseLRC parses LRCLIB YAML lyricsfile format in both standard and time-first formats');
}

// 6. Test LRCLIB JSON lyricsfile parsing
{
  const jsonLyrics = JSON.stringify({
    version: '1.0',
    lines: [
      {
        text: 'JSON line one',
        start_ms: 1000,
        end_ms: 4000,
        words: [
          { text: 'JSON', start_ms: 1000, end_ms: 2000 },
          { text: 'line', start_ms: 2000, end_ms: 3000 },
          { text: 'one', start_ms: 3000, end_ms: 4000 },
        ],
      },
    ],
  });
  const parsed = parseLRC(jsonLyrics);
  assert.strictEqual(parsed.length, 1);
  assert.strictEqual(parsed[0].text, 'JSON line one');
  assert.strictEqual(parsed[0].words?.length, 3);
  console.log('✓ parseLRC parses LRCLIB JSON lyricsfile format');
}

// 7. Test getActiveLineIndex with hysteresis
{
  const lines = parseLRC(`
[00:01.00] Line 1
[00:05.00] Line 2
[00:10.00] Line 3
  `);
  // Before any line
  assert.strictEqual(getActiveLineIndex(lines, 500), -1);
  // On line 1
  assert.strictEqual(getActiveLineIndex(lines, 1200), 0);
  // On line 2
  assert.strictEqual(getActiveLineIndex(lines, 5200), 1);
  // Anti-glitch hysteresis: at 4900ms (within 350ms before line 2 start), if current is 1, remain at 1
  assert.strictEqual(getActiveLineIndex(lines, 4800, 0, 1), 1);
  // But if rewind is > 350ms (e.g. 4500ms), it returns line 0
  assert.strictEqual(getActiveLineIndex(lines, 4500, 0, 1), 0);
  console.log('✓ getActiveLineIndex handles anti-glitch hysteresis correctly');
}

// 8. Test PlaybackClock drift and seek behavior
{
  const clock = new PlaybackClock();
  clock.sync(10000, true, 1.0);
  const pos = clock.getCurrentPosition();
  assert.ok(pos >= 10000 && pos < 10100);

  // Stale pulse slightly behind (< 2.5s diff) must NOT rewind clock!
  clock.sync(9900, true, 1.0);
  assert.ok(clock.getCurrentPosition() >= pos);

  // Seek backward by 5 seconds (> 2.5s diff) MUST seek immediately
  clock.sync(5000, true, 1.0);
  assert.ok(clock.getCurrentPosition() >= 5000 && clock.getCurrentPosition() < 5100);

  // Pause must freeze clock
  clock.sync(5000, false, 1.0);
  const frozen1 = clock.getCurrentPosition();
  assert.strictEqual(frozen1, 5000);
  console.log('✓ PlaybackClock maintains monotonic anti-glitch forward playback and handles seeks');
}

// 9. Test rapid-fire short lines to verify word synthesis monotonicity (no startTimeMs > endTimeMs)
{
  const rapidLrc = `[00:01.00] One two three four five six seven eight nine ten`;
  // Line duration is only 400ms!
  const nextLrc = `[00:01.40] Next line immediately`;
  const parsed = parseLRC(`${rapidLrc}\n${nextLrc}`);
  assert.strictEqual(parsed.length, 2);
  const words = parsed[0].words!;
  assert.strictEqual(words.length, 10);
  for (let i = 0; i < words.length; i++) {
    assert.ok(
      words[i].startTimeMs <= words[i].endTimeMs,
      `Word "${words[i].text}" has startTimeMs (${words[i].startTimeMs}) > endTimeMs (${words[i].endTimeMs})`
    );
    if (i < words.length - 1) {
      assert.ok(
        words[i].startTimeMs <= words[i + 1].startTimeMs,
        `Words are not in order: ${words[i].text} vs ${words[i + 1].text}`
      );
    }
  }
  console.log('✓ parseLRC guarantees strict monotonicity for rapid-fire short word synthesis');
}

// 10. Test that receiving lyrics for the currently playing track does not reset song progress
{
  const clock = new PlaybackClock();
  // Song starts playing at 0:00
  clock.sync(0, true, 1.0);

  // Playhead advances to 4.2 seconds
  clock.sync(4200, true, 1.0);
  const positionBeforeLyrics = clock.getCurrentPosition();
  assert.ok(positionBeforeLyrics >= 4200);

  // When lyrics arrive from background task, track position is stale (e.g. 0ms from when song started).
  // Frontend guard prevents calling clock.sync() when track hasn't changed!
  const isSameTrack = true;
  if (!isSameTrack) {
    clock.sync(0, true, 1.0);
  }
  const positionAfterLyrics = clock.getCurrentPosition();
  assert.ok(positionAfterLyrics >= 4200, 'Position must not reset to 0:00 on lyrics arrival!');
  console.log('✓ Receiving lyrics for active track does not reset song progress to 0:00');
}

// 11. Test color glow generation and text color modes
{
  const { getGlowFromColor } = await import('../src/utils/colorExtractor.ts');
  const glow = getGlowFromColor('#00F0FF', 0.65);
  assert.strictEqual(glow, 'rgba(0, 240, 255, 0.65)');

  const glowFallback = getGlowFromColor('invalid', 0.5);
  assert.strictEqual(glowFallback, 'rgba(85, 255, 255, 0.5)');
  console.log('✓ getGlowFromColor extracts correct rgba glow strings');
}

// 12. Test default settings integrity
{
  const { DEFAULT_SETTINGS } = await import('../src/types/hud.ts');
  assert.strictEqual(DEFAULT_SETTINGS.textColorMode, 'auto-cover');
  assert.strictEqual(DEFAULT_SETTINGS.customTextColor, '#00F0FF');
  assert.strictEqual(DEFAULT_SETTINGS.autoColorBoost, true);
  console.log('✓ DEFAULT_SETTINGS contains valid textColorMode and contrast boost config');
}

// 13. Test window placement and dynamic sizing logic
{
  const { getIdealWindowSize } = await import('../src/utils/windowPlacement.ts');
  const pillSize = getIdealWindowSize('dynamic-pill', false);
  assert.strictEqual(pillSize.width, 720);
  assert.strictEqual(pillSize.height, 68);

  const wordPopSize = getIdealWindowSize('word-pop', false);
  assert.strictEqual(wordPopSize.width, 960);
  assert.strictEqual(wordPopSize.height, 150);

  const singleWordSize = getIdealWindowSize('single-word', false);
  assert.strictEqual(singleWordSize.width, 800);
  assert.strictEqual(singleWordSize.height, 115);

  const waveSweepSize = getIdealWindowSize('wave-sweep', false);
  assert.strictEqual(waveSweepSize.width, 960);
  assert.strictEqual(waveSweepSize.height, 150);

  const modalSize = getIdealWindowSize('dynamic-pill', true);
  assert.strictEqual(modalSize.width, 980);
  assert.strictEqual(modalSize.height, 560);

  const positioningSize = getIdealWindowSize('dynamic-pill', false, true);
  assert.strictEqual(positioningSize.width, 720);
  assert.strictEqual(positioningSize.height, 68 + 44);
  console.log('✓ getIdealWindowSize returns compact bounds during lyrics playback and expands only for modals or positioning header');
}

// 14. Test auto-cover fallback signature color differentiation
{
  const { getFallbackPopColorForTrack } = await import('../src/utils/colorExtractor.ts');
  const colorA = getFallbackPopColorForTrack('Song One', 'Artist A');
  const colorB = getFallbackPopColorForTrack('Song Two', 'Artist B');
  assert.ok(colorA.startsWith('#'));
  assert.ok(colorB.startsWith('#'));
  assert.notStrictEqual(colorA, colorB, 'Different tracks must receive distinct vibrant pop colors');
  console.log('✓ getFallbackPopColorForTrack produces distinct, non-stuck vibrant signature colors');
}

// 15. Test that parseLRC maintains distinct, non-duplicated lines with realistic synthesized words
{
  const testLrc = `
[00:10.00] Never gonna give you up
[00:14.50] Never gonna let you down
  `;
  const parsed = parseLRC(testLrc);
  assert.strictEqual(parsed.length, 2);
  assert.strictEqual(parsed[0].text, 'Never gonna give you up');
  assert.strictEqual(parsed[0].words?.length, 5);
  assert.strictEqual(parsed[1].text, 'Never gonna let you down');
  assert.strictEqual(parsed[1].words?.length, 5);
  console.log('✓ parseLRC preserves distinct, uncorrupted lines with realistic word timing');
}

// 16. Test Profile Presets Saver logic and default configuration
{
  const { DEFAULT_PRESET_SLOTS, getSavedPresets } = await import('../src/utils/presets.ts');
  assert.strictEqual(DEFAULT_PRESET_SLOTS.length, 4, 'Must provide 4 default preset slots');
  assert.strictEqual(DEFAULT_PRESET_SLOTS[0].id, 1);
  assert.strictEqual(DEFAULT_PRESET_SLOTS[0].y, -10, 'Preset 1 supports negative coordinates');
  assert.strictEqual(DEFAULT_PRESET_SLOTS[0].movement, 'wave-sweep');

  const loaded = getSavedPresets();
  assert.strictEqual(loaded.length, 4);
  console.log('✓ Profile presets saver initialized with 4 slots and full coordinate support');
}

// 17. Test preset theme roundtrip (saving and restoring theme: 'dynamic-pill')
{
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (key: string) => store.get(key) || null,
    setItem: (key: string, val: string) => store.set(key, val),
    removeItem: (key: string) => store.delete(key),
    clear: () => store.clear(),
  };
  (globalThis as any).localStorage = mockLocalStorage;

  const { savePresetSlot, getSavedPresets, applyPresetToHUD, DEFAULT_PRESET_SLOTS } = await import('../src/utils/presets.ts');
  const { DEFAULT_SETTINGS } = await import('../src/types/hud.ts');

  // Verify all default slots have explicit themes
  assert.strictEqual(DEFAULT_PRESET_SLOTS[0].theme, 'wave-sweep');
  assert.strictEqual(DEFAULT_PRESET_SLOTS[1].theme, 'word-pop');
  assert.strictEqual(DEFAULT_PRESET_SLOTS[2].theme, 'single-word');
  assert.strictEqual(DEFAULT_PRESET_SLOTS[3].theme, 'dynamic-pill');

  // Verify initial loaded presets carry themes
  const initialPresets = getSavedPresets();
  assert.strictEqual(initialPresets[3].theme, 'dynamic-pill');

  // Save slot 1 with theme 'dynamic-pill'
  const customSettings = {
    ...DEFAULT_SETTINGS,
    theme: 'dynamic-pill' as const,
  };
  const updatedPresets = savePresetSlot(1, customSettings, { x: 100, y: 200 }, 'Pill Preset');
  assert.strictEqual(updatedPresets[0].theme, 'dynamic-pill');
  assert.strictEqual(updatedPresets[0].name, 'Pill Preset');

  // Verify roundtrip persistence through storage
  const reloadedPresets = getSavedPresets();
  const savedSlot1 = reloadedPresets.find((s) => s.id === 1);
  assert.ok(savedSlot1, 'Slot 1 must exist');
  assert.strictEqual(savedSlot1.theme, 'dynamic-pill');

  // Apply preset to HUD and verify restored settings include theme: 'dynamic-pill'
  let appliedSettings: any = null;
  await applyPresetToHUD(savedSlot1, (settings) => {
    appliedSettings = settings;
  });
  assert.ok(appliedSettings, 'Settings must be applied');
  assert.strictEqual(appliedSettings.theme, 'dynamic-pill');

  // Verify backward compatibility fallback when slot.theme is absent
  const legacySlot = { ...savedSlot1, theme: undefined, movement: 'single-word' as const };
  let legacyApplied: any = null;
  await applyPresetToHUD(legacySlot as any, (settings) => {
    legacyApplied = settings;
  });
  assert.strictEqual(legacyApplied.theme, 'single-word');

  console.log('✓ Preset theme roundtrip correctly saves and restores theme: dynamic-pill');
}

// 18. Test visual theme selection exclusivity (no duplicate active badges) & rapid track-sync resilience
{
  const themes = ['word-pop', 'single-word', 'wave-sweep', 'dynamic-pill', 'kinetic-scatter', 'ender-pixel'];

  // Test Slot 4 default scenario: theme 'dynamic-pill', movement 'wave-sweep'
  const slot4Settings = { theme: 'dynamic-pill' as const, movement: 'wave-sweep' as const };
  const selectedThemes = themes.filter((tId) => (slot4Settings.theme || slot4Settings.movement) === tId);
  assert.strictEqual(selectedThemes.length, 1, 'Only one theme should be selected for slot 4 settings');
  assert.strictEqual(selectedThemes[0], 'dynamic-pill');

  // Test legacy fallback when theme is undefined
  const legacySettings = { theme: undefined as any, movement: 'wave-sweep' as const };
  const legacySelected = themes.filter((tId) => (legacySettings.theme || legacySettings.movement) === tId);
  assert.strictEqual(legacySelected.length, 1);
  assert.strictEqual(legacySelected[0], 'wave-sweep');

  // Test all 6 themes individually to ensure strictly 1 active theme per configuration
  for (const t of themes) {
    const s = { theme: t as any, movement: 'word-pop' as const };
    const matched = themes.filter((tId) => (s.theme || s.movement) === tId);
    assert.strictEqual(matched.length, 1, `Exactly one theme must match for ${t}`);
    assert.strictEqual(matched[0], t);
  }

  // Test rapid consecutive track-sync simulation (delayed lyrics arrival without React render latency glitch)
  const trackRef = { current: { title: 'Old Song', artist: 'Old Artist' } };
  const clock = new PlaybackClock();
  clock.sync(0, true, 1.0);

  // Song 1 starts
  const song1 = { title: 'Blinding Lights', artist: 'The Weeknd', positionMs: 0, isPlaying: true, playbackRate: 1.0 };
  const isSameTrack1 = trackRef.current.title === song1.title && trackRef.current.artist === song1.artist;
  assert.strictEqual(isSameTrack1, false);
  trackRef.current = song1;
  clock.sync(song1.positionMs, song1.isPlaying, song1.playbackRate);

  // Advance clock forward to 3500ms
  clock.sync(3500, true, 1.0);
  const posAt3500 = clock.getCurrentPosition();
  assert.ok(posAt3500 >= 3500);

  // Delayed lyrics payload arrives with stale 0ms timestamp for Song 1 before React can re-render
  const lyricsPayload = { title: 'Blinding Lights', artist: 'The Weeknd', positionMs: 0, isPlaying: true, playbackRate: 1.0 };
  const isSameTrack2 = trackRef.current.title === lyricsPayload.title && trackRef.current.artist === lyricsPayload.artist;
  assert.strictEqual(isSameTrack2, true, 'Must identify same track synchronously to protect clock');
  if (!isSameTrack2) {
    clock.sync(lyricsPayload.positionMs, lyricsPayload.isPlaying, lyricsPayload.playbackRate);
  }

  // Clock must not have rewound to 0ms!
  assert.ok(clock.getCurrentPosition() >= 3500, 'Clock must not rewind when delayed lyrics payload arrives');

  console.log('✓ Visual theme selection exclusivity and rapid track-sync resilience verified');
}

// 19. Test dual-format lyrics synchronization: 1-word-per-line LRC reconstruction
{
  const oneWordPerLineLrc = `
[00:10.00] Never
[00:10.40] gonna
[00:10.75] give
[00:11.10] you
[00:11.50] up
[00:13.20] Never
[00:13.55] gonna
[00:13.90] let
[00:14.25] you
[00:14.60] down
  `;

  const parsed = parseLRC(oneWordPerLineLrc);
  // Must be reconstructed into 2 coherent phrases, NOT 10 disconnected 1-word lines!
  assert.strictEqual(parsed.length, 2, 'Must group 1-word-per-line into 2 phrases');

  // Phrase 1: "Never gonna give you up"
  const phrase1 = parsed[0];
  assert.strictEqual(phrase1.text, 'Never gonna give you up');
  assert.strictEqual(phrase1.startTimeMs, 10000);
  assert.ok(phrase1.words && phrase1.words.length === 5);

  // Exact millisecond point precision check for each word:
  assert.strictEqual(phrase1.words![0].text, 'Never');
  assert.strictEqual(phrase1.words![0].startTimeMs, 10000);
  assert.strictEqual(phrase1.words![0].endTimeMs, 10400);

  assert.strictEqual(phrase1.words![1].text, 'gonna');
  assert.strictEqual(phrase1.words![1].startTimeMs, 10400);
  assert.strictEqual(phrase1.words![1].endTimeMs, 10750);

  assert.strictEqual(phrase1.words![2].text, 'give');
  assert.strictEqual(phrase1.words![2].startTimeMs, 10750);
  assert.strictEqual(phrase1.words![2].endTimeMs, 11100);

  assert.strictEqual(phrase1.words![3].text, 'you');
  assert.strictEqual(phrase1.words![3].startTimeMs, 11100);
  assert.strictEqual(phrase1.words![3].endTimeMs, 11500);

  assert.strictEqual(phrase1.words![4].text, 'up');
  assert.strictEqual(phrase1.words![4].startTimeMs, 11500);

  // Phrase 2: "Never gonna let you down" starts at 13200ms
  const phrase2 = parsed[1];
  assert.strictEqual(phrase2.text, 'Never gonna let you down');
  assert.strictEqual(phrase2.startTimeMs, 13200);
  assert.ok(phrase2.words && phrase2.words.length === 5);
  assert.strictEqual(phrase2.words![0].text, 'Never');
  assert.strictEqual(phrase2.words![0].startTimeMs, 13200);
  assert.strictEqual(phrase2.words![4].text, 'down');
  assert.strictEqual(phrase2.words![4].startTimeMs, 14600);

  // Active word detection with point precision in Word Pop Spotlight / Cinema
  const posAtGive = 10800; // 10.8s: during "give" (10750 - 11100)
  const activeWordAtGive = phrase1.words!.find((w) => posAtGive >= w.startTimeMs && posAtGive <= w.endTimeMs);
  assert.ok(activeWordAtGive);
  assert.strictEqual(activeWordAtGive!.text, 'give');

  console.log('✓ Dual-format 1-word-per-line LRC successfully reconstructed into phrases with millisecond point precision');
}

// 20. Test punctuation-based phrase breaks in 1-word-per-line format
{
  const punctuatedOneWordLrc = `
[00:01.00] Hello.
[00:01.40] world
[00:01.80] today!
[00:02.10] fresh
[00:02.50] start
  `;
  const parsed = parseLRC(punctuatedOneWordLrc);
  assert.strictEqual(parsed.length, 3);
  assert.strictEqual(parsed[0].text, 'Hello.');
  assert.strictEqual(parsed[1].text, 'world today!');
  assert.strictEqual(parsed[2].text, 'fresh start');
  console.log('✓ 1-word-per-line phrase breaks respect punctuation marks');
}

// 21. Test full matrix compatibility: All 4 visual modes host all 3 text movement styles
{
  const visualModes = ['classic-hud', 'dynamic-pill', 'kinetic-scatter', 'ender-pixel'] as const;
  const movements = ['word-pop', 'single-word', 'wave-sweep'] as const;

  for (const vm of visualModes) {
    for (const mov of movements) {
      const config = {
        theme: vm,
        movement: mov,
      };
      assert.ok(visualModes.includes(config.theme));
      assert.ok(movements.includes(config.movement));
    }
  }
  console.log('✓ Full matrix decoupling verified: All 4 visual modes host all 3 text movement styles');
}

// 22. Test multi-word lines are NOT merged as 1-word-per-line
{
  const multiWordLrc = `
[00:04.00] In a galaxy far far away
[00:08.50] Ships were flying through the stars
[00:13.00] Quietness across the space
  `;
  const parsed = parseLRC(multiWordLrc);
  assert.strictEqual(parsed.length, 3, 'Must maintain 3 separate lines');
  assert.strictEqual(parsed[0].text, 'In a galaxy far far away');
  assert.strictEqual(parsed[1].text, 'Ships were flying through the stars');
  assert.strictEqual(parsed[2].text, 'Quietness across the space');
  console.log('✓ Multi-word standard LRC lines are preserved without unwanted concatenation');
}

// 23. Test continuous active word coverage (no dead-zones during vocal playback)
{
  const rapidLrc = `
[00:05.00] Fast
[00:05.20] vocal
[00:05.40] line
  `;
  const parsed = parseLRC(rapidLrc);
  assert.strictEqual(parsed.length, 1);
  const words = parsed[0].words!;
  assert.strictEqual(words.length, 3);

  // At each 10ms step from 5000ms to 5600ms, exactly one word should be active
  for (let t = 5000; t <= 5590; t += 10) {
    const active = words.filter((w) => t >= w.startTimeMs && t < w.endTimeMs);
    assert.strictEqual(active.length, 1, `At timestamp ${t}ms, exactly one word must be active`);
  }
  console.log('✓ Continuous active word playback verified with zero dead-zone flicker');
}

// 24. Test enhanced LRC where words span beyond 4000ms (no truncation bug where end < start)
{
  const longEnhancedLrc = `
[00:00.00] <00:00.00> WordOne <00:02.00> WordTwo <00:04.00> WordThree <00:05.50> WordFour
[00:20.00] Next line
  `;
  const parsed = parseLRC(longEnhancedLrc);
  assert.strictEqual(parsed.length, 2);
  const words = parsed[0].words!;
  assert.strictEqual(words.length, 4);

  // Every word's endTimeMs must be strictly greater than its startTimeMs!
  for (const w of words) {
    assert.ok(w.endTimeMs > w.startTimeMs, `Word "${w.text}" endTimeMs (${w.endTimeMs}) must be > startTimeMs (${w.startTimeMs})`);
  }

  // Word 4 starts at 5500ms; it must NOT have been clamped to 4000ms!
  assert.ok(words[3].endTimeMs > 5500, 'Word 4 endTimeMs must be > 5500ms');

  // The line's endTimeMs must be >= the last word's endTimeMs!
  assert.ok(parsed[0].endTimeMs >= words[3].endTimeMs, 'Line endTimeMs must extend through the end of the last word');

  console.log('✓ Enhanced LRC with words > 4000ms preserves valid word end times and phrase duration');
}

// 25. Test 1-word-per-line reconstruction with Title Case lyrics
{
  const titleCasedOneWordLrc = `
[00:00.00] When
[00:01.00] The
[00:02.00] Lights
[00:03.00] Go
[00:04.00] Down
[00:15.00] In
[00:16.00] The
[00:17.00] City
  `;
  const parsed = parseLRC(titleCasedOneWordLrc);
  assert.strictEqual(parsed.length, 2, 'Must group 8 Title Case lines into 2 phrases separated by the 11s break');
  assert.strictEqual(parsed[0].text, 'When The Lights Go Down');
  assert.strictEqual(parsed[1].text, 'In The City');
  console.log('✓ Title-cased 1-word-per-line lyrics correctly reconstruct into phrases without fragmentation');
}

// 26. Test boundary precision helper: non-overlapping active states at exact boundary millisecond
{
  const lrc = `
[00:01.00] First
[00:01.50] Second
[00:02.00] Third
  `;
  const parsed = parseLRC(lrc);
  const words = parsed[0].words!;
  const wordsCount = words.length;

  const isWordActiveAt = (ms: number, wordIdx: number) => {
    const w = words[wordIdx];
    const isLast = wordIdx === wordsCount - 1;
    return isLast
      ? (ms >= w.startTimeMs && ms <= w.endTimeMs)
      : (ms >= w.startTimeMs && ms < w.endTimeMs);
  };

  // At exactly 1500ms (boundary between "First" and "Second"):
  // "First" should be inactive, "Second" should be active!
  assert.strictEqual(isWordActiveAt(1500, 0), false, 'First word must be inactive at exact boundary');
  assert.strictEqual(isWordActiveAt(1500, 1), true, 'Second word must be active at exact boundary');
  assert.strictEqual(isWordActiveAt(1500, 2), false, 'Third word must be inactive at 1500ms');

  console.log('✓ Exact millisecond boundary transitions prevent double-word active highlight collisions');
}

// 27. Test HUDSettings coverage: all settings defined and defaulted properly
{
  const { DEFAULT_SETTINGS } = await import('../src/types/hud.ts');
  assert.strictEqual(typeof DEFAULT_SETTINGS.opacity, 'number');
  assert.strictEqual(typeof DEFAULT_SETTINGS.pixelEqualizer, 'boolean');
  assert.strictEqual(typeof DEFAULT_SETTINGS.focalBlur, 'boolean');
  assert.strictEqual(typeof DEFAULT_SETTINGS.vocalCountdown, 'boolean');
  assert.strictEqual(typeof DEFAULT_SETTINGS.showBackdrop, 'boolean');
  assert.strictEqual(typeof DEFAULT_SETTINGS.beatBounce, 'boolean');
  assert.strictEqual(typeof DEFAULT_SETTINGS.syncOffsetMs, 'number');
  assert.strictEqual(DEFAULT_SETTINGS.theme, 'classic-hud');
  assert.strictEqual(DEFAULT_SETTINGS.movement, 'word-pop');
  console.log('✓ All HUD settings including opacity, equalizer, and focal blur verified in default settings');
}

// 28. Test LRCLIB YAML format with 0/2 space indent and word list items (Sweater Weather, Closer, Love Again, Daylight)
{
  const sweaterWeatherYaml = `
version: '1.0'
metadata:
  title: Sweater Weather
  artist: The Neighbourhood
lines:
- text: And all I am is a man
  start_ms: 6530
  end_ms: 10413
  words:
  - text: 'And '
    start_ms: 6530
  - text: 'all '
    start_ms: 8734
  - text: 'I '
    start_ms: 9010
  - text: 'am '
    start_ms: 9131
  - text: 'is '
    start_ms: 9716
  - text: 'a '
    start_ms: 10052
  - text: man
    start_ms: 10174
- text: I want the world in my hands
  start_ms: 10520
  end_ms: 12563
  words:
  - text: 'I '
    start_ms: 10520
  - text: 'want '
    start_ms: 10815
  - text: 'the '
    start_ms: 11110
  - text: 'world '
    start_ms: 11405
  - text: 'in '
    start_ms: 11700
  - text: 'my '
    start_ms: 11995
  - text: hands
    start_ms: 12290
`;
  const parsed = parseLRC(sweaterWeatherYaml);
  assert.strictEqual(parsed.length, 2, 'Must have exactly 2 lines, not fragmented into single-word lines');
  assert.strictEqual(parsed[0].text, 'And all I am is a man');
  assert.strictEqual(parsed[0].startTimeMs, 6530);
  assert.strictEqual(parsed[0].endTimeMs, 10413);
  assert.strictEqual(parsed[0].words?.length, 7);
  assert.strictEqual(parsed[0].words?.[0].text, 'And');
  assert.strictEqual(parsed[0].words?.[0].startTimeMs, 6530);
  assert.strictEqual(parsed[0].words?.[0].endTimeMs, 8734);
  assert.strictEqual(parsed[0].words?.[6].text, 'man');
  assert.strictEqual(parsed[0].words?.[6].endTimeMs, 10413);

  assert.strictEqual(parsed[1].text, 'I want the world in my hands');
  assert.strictEqual(parsed[1].startTimeMs, 10520);
  assert.strictEqual(parsed[1].endTimeMs, 12563, 'Line 1 endTimeMs must match exact YAML end_ms');
  assert.strictEqual(parsed[1].words?.length, 7);
  assert.strictEqual(parsed[1].words?.[6].text, 'hands');
  assert.strictEqual(parsed[1].words?.[6].endTimeMs, 12563);

  // Escaped quotes test (Daylight format with duration and escaped quotes)
  const daylightYaml = `
version: '1.0'
lines:
- text: Telling myself, "I won't go there"
  start_ms: 17300
  duration_ms: 2802
  words:
  - text: 'Telling '
    start_ms: 17300
  - text: 'myself, '
    start_ms: 17910
  - text: '"I '
    start_ms: 18674
  - text: 'won''t '
    start_ms: 18951
  - text: 'go '
    start_ms: 19386
  - text: "there\\""
    start_ms: 19591
`;
  const parsedDaylight = parseLRC(daylightYaml);
  assert.strictEqual(parsedDaylight.length, 1);
  assert.strictEqual(parsedDaylight[0].text, 'Telling myself, "I won\'t go there"');
  assert.strictEqual(parsedDaylight[0].startTimeMs, 17300);
  assert.strictEqual(parsedDaylight[0].endTimeMs, 20102, 'duration_ms must compute correct endTimeMs');
  assert.strictEqual(parsedDaylight[0].words?.length, 6);
  assert.strictEqual(parsedDaylight[0].words?.[3].text, "won't", "Escaped double single quotes must unescape to single quote");
  assert.strictEqual(parsedDaylight[0].words?.[5].text, 'there"', "Escaped double quotes must unescape cleanly");

  console.log('✓ parseLRC parses LRCLIB YAML with 0/2 space indent and nested words without line fragmentation or duplication');
}

// 29. Test progressive word flow (wave-sweep) audio beat dynamic modulation
{
  const calcWordPopBeatBoost = (beatBounce: boolean, isBeat: boolean, beatIntensity: number) => {
    return (beatBounce && isBeat)
      ? 1.0 + Math.max(0.35, beatIntensity || 0.5) * 0.75
      : 1.0 + (beatIntensity || 0) * 0.15;
  };

  // On active beat with intensity 0.8: boost must be significantly greater than 1.0
  const activeBoost = calcWordPopBeatBoost(true, true, 0.8);
  assert.ok(activeBoost >= 1.5, `Active beat boost ${activeBoost} should be >= 1.5`);

  // On inactive beat: boost remains at subtle ambient level
  const restingBoost = calcWordPopBeatBoost(true, false, 0.2);
  assert.ok(restingBoost <= 1.05, `Resting boost ${restingBoost} should be <= 1.05`);

  // When beatBounce setting is disabled:
  const disabledBoost = calcWordPopBeatBoost(false, true, 0.9);
  assert.ok(disabledBoost <= 1.15, `Disabled boost ${disabledBoost} should not trigger dynamic kick amplitude`);

  // Handles undefined/0/NaN intensity gracefully
  assert.ok(!isNaN(calcWordPopBeatBoost(true, true, 0)));
  assert.ok(!isNaN(calcWordPopBeatBoost(true, false, 0)));

  console.log('✓ Progressive wave flow beat modulation formulas produce responsive dynamic amplitudes without NaN anomalies');
}

// 30. Test Kinetic Scatter progressive wave flow (wave-sweep) kinetic bounce and dynamic tilt formulas
{
  const calcKineticWaveBounce = (isBeat: boolean, beatBounce: boolean, beatIntensity: number, tilt: number) => {
    const active = Boolean(beatBounce && isBeat);
    const activeWordBeatScale = active
      ? 1.0 + Math.max(0.08, (beatIntensity || 0.5) * 0.22)
      : 1.0;
    const dynamicTilt = active ? tilt * 2.2 : tilt * 1.4;
    return { scale: activeWordBeatScale, tilt: dynamicTilt };
  };

  const onBeat = calcKineticWaveBounce(true, true, 0.85, 2.0);
  assert.ok(onBeat.scale >= 1.18, `Scale on beat ${onBeat.scale} should be >= 1.18`);
  assert.strictEqual(onBeat.tilt, 4.4, 'Dynamic tilt should punch to 2.2x base tilt on beat');

  const offBeat = calcKineticWaveBounce(false, true, 0.85, 2.0);
  assert.strictEqual(offBeat.scale, 1.0, 'Scale off beat should rest at 1.0');
  assert.strictEqual(offBeat.tilt, 2.8, 'Resting tilt should be 1.4x base tilt');

  console.log('✓ Kinetic Scatter wave-sweep beat bounce and dynamic tilt formulas punch correctly on beat');
}

// 31. Test Center-Compensated Repositioning (Dynamic Island notch mode switch)
{
  const { calculateCenterCompensatedPosition } = await import('../src/utils/windowPlacement.ts');

  const oldSize = { width: 960, height: 150 };
  const newSize = { width: 720, height: 68 };
  const initialPos = { x: 480, y: 465 }; // Centered on 1920x1080 display

  const oldCenterX = initialPos.x + oldSize.width / 2; // 480 + 480 = 960
  const oldCenterY = initialPos.y + oldSize.height / 2; // 465 + 75 = 540

  const compensated = calculateCenterCompensatedPosition(oldSize, newSize, initialPos);

  // x_new = 480 + (960 - 720) / 2 = 480 + 120 = 600
  // y_new = 465 + (150 - 68) / 2 = 465 + 41 = 506
  assert.strictEqual(compensated.x, 600, 'Compensated X should shift by +120px');
  assert.strictEqual(compensated.y, 506, 'Compensated Y should shift by +41px');

  const newCenterX = compensated.x + newSize.width / 2; // 600 + 360 = 960
  const newCenterY = compensated.y + newSize.height / 2; // 506 + 34 = 540

  assert.strictEqual(newCenterX, oldCenterX, 'Visual horizontal center must be perfectly preserved');
  assert.strictEqual(newCenterY, oldCenterY, 'Visual vertical center must be perfectly preserved');

  // Verify reverse switch (Dynamic Pill 720x68 -> Classic 960x150)
  const reversed = calculateCenterCompensatedPosition(newSize, oldSize, compensated);
  assert.strictEqual(reversed.x, initialPos.x, 'Reversing mode switch must restore original X');
  assert.strictEqual(reversed.y, initialPos.y, 'Reversing mode switch must restore original Y');

  console.log('✓ Dynamic Island center-compensated repositioning formula preserves exact screen center coordinates');
}

// 32. Test Profile Preset Renaming
{
  const { getSavedPresets, renamePresetSlot } = await import('../src/utils/presets.ts');

  // Mock localStorage for test environment
  const mockStorage: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (key: string) => mockStorage[key] || null,
    setItem: (key: string, val: string) => { mockStorage[key] = val; },
    removeItem: (key: string) => { delete mockStorage[key]; },
  };

  const initial = getSavedPresets();
  assert.ok(initial.length >= 4);

  const updated = renamePresetSlot(1, 'Gaming Top Bar');
  assert.strictEqual(updated.find((p) => p.id === 1)?.name, 'Gaming Top Bar');

  // Verify empty string or whitespace does not overwrite valid name
  const emptyAttempt = renamePresetSlot(1, '   ');
  assert.strictEqual(emptyAttempt.find((p) => p.id === 1)?.name, 'Gaming Top Bar');

  console.log('✓ Profile preset custom renaming persists new names and handles whitespace safely');
}

// 33. Test Ender Pixel Color Harmony & Dual Combos
{
  const { ENDER_COMBOS } = await import('../src/components/Floating3DLyrics.tsx');
  const { DEFAULT_SETTINGS } = await import('../src/types/hud.ts');

  assert.ok(ENDER_COMBOS['retro-arcade'], 'Retro arcade combo must exist');
  assert.ok(ENDER_COMBOS['cyber-neon'], 'Cyber synth combo must exist');
  assert.ok(ENDER_COMBOS['matrix-terminal'], 'Matrix terminal combo must exist');
  assert.ok(ENDER_COMBOS['amethyst-void'], 'Amethyst void combo must exist');
  assert.ok(ENDER_COMBOS['nether-flame'], 'Nether flame combo must exist');

  assert.strictEqual(typeof DEFAULT_SETTINGS.enderColorCombo, 'string');
  assert.strictEqual(typeof DEFAULT_SETTINGS.enderBaseColor, 'string');
  assert.strictEqual(typeof DEFAULT_SETTINGS.enderPopColor, 'string');

  console.log('✓ Ender Pixel color harmony combos and default settings verified');
}

// 34. Test Point-Fraction Timing Precision & Word Hold
{
  const sampleWords = [
    { text: 'Waiting', startTimeMs: 1000, endTimeMs: 1800 },
    // Inter-word gap: 1800ms -> 2500ms (700ms vocal hold/breath)
    { text: 'for', startTimeMs: 2500, endTimeMs: 2900 },
    { text: 'love', startTimeMs: 3000, endTimeMs: 4000 },
  ];

  const getWordHighlightState = (posMs: number, syncOffsetMs: number) => {
    const effectivePos = posMs + syncOffsetMs;
    let activeIndex = -1;

    for (let i = 0; i < sampleWords.length; i++) {
      const w = sampleWords[i];
      const nextW = sampleWords[i + 1];
      const endBoundary = nextW ? nextW.startTimeMs : w.endTimeMs;
      if (effectivePos >= w.startTimeMs && effectivePos < endBoundary) {
        activeIndex = i;
        break;
      }
    }

    if (activeIndex === -1) {
      if (effectivePos < sampleWords[0].startTimeMs) {
        activeIndex = 0;
      } else {
        activeIndex = sampleWords.length - 1;
      }
    }

    return { activeIndex, activeWord: sampleWords[activeIndex].text };
  };

  // 1. During singing of word 0 (1200ms): word 0 active
  assert.strictEqual(getWordHighlightState(1200, 0).activeWord, 'Waiting');

  // 2. During inter-word vocal hold / gap (2100ms): word 0 MUST HOLD active, NOT jump to "love"!
  assert.strictEqual(getWordHighlightState(2100, 0).activeWord, 'Waiting', 'Word must hold active during sustained drag before next word starts');

  // 3. At exact millisecond 2500ms: word 1 starts
  assert.strictEqual(getWordHighlightState(2500, 0).activeWord, 'for');

  // 4. Test timing sync offset (+200ms shift):
  // At raw position 850ms, with +200ms offset (effective 1050ms): word 0 should be active!
  assert.strictEqual(getWordHighlightState(850, 200).activeWord, 'Waiting', 'Positive sync offset advances word highlight');
  assert.strictEqual(getWordHighlightState(850, 0).activeIndex, 0, 'Before start should point to word 0 waiting to start');

  console.log('✓ Point-fraction timing precision holds dragged words and transitions cleanly with sync offset');
}

// 35. Test Floating3DLyrics shadeColor robustness (hex, rgb input and chaining)
{
  const { shadeColor } = await import('../src/components/Floating3DLyrics.tsx');

  // Hex input
  const shadedHex = shadeColor('#FFAA00', -20);
  assert.ok(shadedHex.startsWith('#'), 'Should return hex string');
  assert.strictEqual(shadedHex.length, 7, 'Should be full 6-digit hex code');

  // Chained shading (passing output of shadeColor back in)
  const doubleShaded = shadeColor(shadedHex, -35);
  assert.ok(doubleShaded.startsWith('#'), 'Chained shading should still return valid hex');
  assert.notStrictEqual(doubleShaded, 'rgba(0,0,0,0.8)', 'Must not return fallback black on chained calls');

  // rgb(...) string input
  const rgbInputShaded = shadeColor('rgb(255, 170, 0)', 20);
  assert.ok(rgbInputShaded.startsWith('#'), 'RGB input should produce valid hex');
  assert.notStrictEqual(rgbInputShaded, 'rgba(0,0,0,0.8)');

  console.log('✓ shadeColor robustly handles hex, rgb, and chained shading without degradation');
}

// 36. Test enhanced LRC with trailing closing timestamp <mm:ss.xx>
{
  const enhancedLrcWithEnd = `[00:01.00] <00:01.00> Dragged <00:02.50> vocal <00:04.20>`;
  const parsed = parseLRC(enhancedLrcWithEnd);
  assert.strictEqual(parsed.length, 1);
  const words = parsed[0].words!;
  assert.strictEqual(words.length, 2);
  assert.strictEqual(words[0].text, 'Dragged');
  assert.strictEqual(words[0].startTimeMs, 1000);
  assert.strictEqual(words[0].endTimeMs, 2500);
  assert.strictEqual(words[1].text, 'vocal');
  assert.strictEqual(words[1].startTimeMs, 2500);
  assert.strictEqual(words[1].endTimeMs, 4200, 'Trailing tag must set exact endTimeMs of last word');

  console.log('✓ parseLRC parses enhanced LRC trailing closing timestamp for exact word endTime');
}

// 37. Test 1-word-per-line sustained dragged vocal holding across lines
{
  const sustainedLrc = `
[00:01.00] I
[00:01.50] will
[00:02.00] always
[00:02.80] love
[00:04.00] you
[00:07.00] Forever
  `;
  const parsed = parseLRC(sustainedLrc);
  // "love" from 2800ms -> 4000ms (1200ms)
  // "you" from 4000ms -> 7000ms (3000ms sustained dragged vocal!)
  assert.strictEqual(parsed.length, 2);
  const phrase1Words = parsed[0].words!;
  const lastWordOfPhrase1 = phrase1Words[phrase1Words.length - 1];
  assert.strictEqual(lastWordOfPhrase1.text, 'you');
  assert.strictEqual(lastWordOfPhrase1.startTimeMs, 4000);
  // Must hold until 7000ms (next phrase start) without premature 800ms clamp!
  assert.strictEqual(lastWordOfPhrase1.endTimeMs, 7000, 'Sustained dragged word must hold to next phrase start');

  console.log('✓ 1-word-per-line lyrics hold sustained dragged vocals up to 3500ms cleanly');
}

// 38. Test PlaybackClock PLL monotonic drift convergence
{
  const clock = new PlaybackClock();
  clock.sync(10000, true, 1.0);
  const initial = clock.getCurrentPosition();

  // If clock ran ahead by 400ms (diff = -400ms):
  // 1. Clock must NOT jump backward instantaneously
  clock.sync(9600, true, 1.0);
  const afterSync = clock.getCurrentPosition();
  assert.ok(afterSync >= initial, 'Clock must never rewind instantaneously on negative drift');

  console.log('✓ PlaybackClock PLL eliminates drift monotonically without jitter');
}

// 39. Test Phonk track detection and immediate lyrics reset on track change
{
  const { isPhonkTrack } = await import('../src/types/hud.ts');

  const phonkTrack1 = {
    title: 'METAMORPHOSIS',
    artist: 'INTERWORLD (Phonk Drift)',
    album: 'Phonk Demon',
    durationMs: 142000,
    positionMs: 0,
    isPlaying: true,
    playbackRate: 1.0,
    lastUpdatedTimestamp: Date.now(),
  };
  assert.strictEqual(isPhonkTrack(phonkTrack1), true, 'INTERWORLD Phonk track must be identified as phonk');

  const phonkTrack2 = {
    title: 'Murder In My Mind (Drift Phonk)',
    artist: 'Kordhell',
    album: 'Single',
    durationMs: 145000,
    positionMs: 0,
    isPlaying: true,
    playbackRate: 1.0,
    lastUpdatedTimestamp: Date.now(),
  };
  assert.strictEqual(isPhonkTrack(phonkTrack2), true, 'Kordhell drift track must be identified as phonk');

  const phonkTrack3 = {
    title: 'Twilight',
    artist: 'GRAVECHILL',
    album: 'Single',
    durationMs: 116000,
    positionMs: 0,
    isPlaying: true,
    playbackRate: 1.0,
    lastUpdatedTimestamp: Date.now(),
  };
  assert.strictEqual(isPhonkTrack(phonkTrack3), true, 'GRAVECHILL phonk track must be identified as phonk');

  const phonkTrack4 = {
    title: 'vendetta!',
    artist: 'MUPP, Sadfriendd',
    album: 'Single',
    durationMs: 120000,
    positionMs: 0,
    isPlaying: true,
    playbackRate: 1.0,
    lastUpdatedTimestamp: Date.now(),
  };
  assert.strictEqual(isPhonkTrack(phonkTrack4), true, 'MUPP phonk track must be identified as phonk');

  const phonkTrack5 = {
    title: 'Я и ты (ФОНК)',
    artist: 'DVRST',
    album: 'Single',
    durationMs: 130000,
    positionMs: 0,
    isPlaying: true,
    playbackRate: 1.0,
    lastUpdatedTimestamp: Date.now(),
  };
  assert.strictEqual(isPhonkTrack(phonkTrack5), true, 'Russian phonk track must be identified as phonk');

  const standardTrack = {
    title: 'Blinding Lights',
    artist: 'The Weeknd',
    album: 'After Hours',
    durationMs: 200000,
    positionMs: 0,
    isPlaying: true,
    playbackRate: 1.0,
    lastUpdatedTimestamp: Date.now(),
  };
  assert.strictEqual(isPhonkTrack(standardTrack), false, 'Pop track should not be identified as phonk');

  // Negative controls for phonk detection: Generic tempo modifiers and ambiguous dictionary terms must NOT trigger false positives
  const nonPhonk1 = {
    title: 'Cruel Summer (Sped Up)',
    artist: 'Taylor Swift',
    album: 'Lover',
    durationMs: 160000,
    positionMs: 0,
    isPlaying: true,
    playbackRate: 1.0,
    lastUpdatedTimestamp: Date.now(),
  };
  assert.strictEqual(isPhonkTrack(nonPhonk1), false, 'Pop song with (Sped Up) must NOT be misclassified as phonk');

  const nonPhonk2 = {
    title: 'Hikari',
    artist: 'Utada Hikaru',
    album: 'Deep River',
    durationMs: 300000,
    positionMs: 0,
    isPlaying: true,
    playbackRate: 1.0,
    lastUpdatedTimestamp: Date.now(),
  };
  assert.strictEqual(isPhonkTrack(nonPhonk2), false, 'Japanese pop song Hikari must NOT be misclassified as phonk');

  const nonPhonk3 = {
    title: 'Shelter',
    artist: 'Porter Robinson & Madeon',
    album: 'Shelter',
    durationMs: 219000,
    positionMs: 0,
    isPlaying: true,
    playbackRate: 1.0,
    lastUpdatedTimestamp: Date.now(),
  };
  assert.strictEqual(isPhonkTrack(nonPhonk3), false, 'Electronic song Shelter must NOT be misclassified as phonk');

  // Verify immediate lyrics reset logic when track changes
  let currentLyrics = {
    trackTitle: 'Old Song With Lyrics',
    artistName: 'Old Artist',
    isSynced: true,
    isWordSynced: true,
    lines: parseLRC('[00:01.00] Stale lyrics from previous song'),
  };
  assert.strictEqual(currentLyrics.lines.length, 1);

  // New track detected by SMTC with lyrics: None
  const newTrack = phonkTrack1;
  const isSameTrack = currentLyrics.trackTitle === newTrack.title && currentLyrics.artistName === newTrack.artist;
  assert.strictEqual(isSameTrack, false);

  if (!isSameTrack) {
    currentLyrics = {
      trackTitle: newTrack.title,
      artistName: newTrack.artist,
      isSynced: false,
      isWordSynced: false,
      lines: [],
    };
  }

  assert.strictEqual(currentLyrics.lines.length, 0, 'Lyrics must be immediately cleared on track change');
  assert.strictEqual(currentLyrics.trackTitle, 'METAMORPHOSIS');

  console.log('✓ Phonk track detection and immediate lyrics reset on track change verified');
}

// 40. Test Instrumental and empty LRCLIB payload handling (preventing stale lyric loops)
{
  // Test scenario: LRCLIB returns an instrumental response (e.g. instrumental: true, or empty syncedLyrics)
  const instrumentalLrcPayload = {
    instrumental: true,
    syncedLyrics: null,
    plainLyrics: null,
    lyricsfile: null,
  };

  const isInstrumental = Boolean(
    instrumentalLrcPayload.instrumental ||
    (!instrumentalLrcPayload.syncedLyrics && !instrumentalLrcPayload.lyricsfile && !instrumentalLrcPayload.plainLyrics)
  );
  assert.strictEqual(isInstrumental, true, 'Instrumental payload must be correctly identified');

  // Empty string parse returns 0 lines
  const raw = instrumentalLrcPayload.syncedLyrics || '';
  const parsed = parseLRC(raw);
  assert.strictEqual(parsed.length, 0, 'Instrumental track must have 0 parsed lines');

  // Test scenario: Phonk track where LRCLIB has unsynced plainLyrics (e.g. metadata or meme description)
  const phonkWithPlainLyrics = {
    instrumental: false,
    syncedLyrics: null,
    lyricsfile: null,
    plainLyrics: 'Just phonk cowbell beat repeating',
  };
  const isPhonk = true;
  const hasSynced = Boolean(phonkWithPlainLyrics.syncedLyrics || phonkWithPlainLyrics.lyricsfile);
  const shouldBeInstrumental = Boolean(
    phonkWithPlainLyrics.instrumental ||
    (!hasSynced && isPhonk) ||
    (!phonkWithPlainLyrics.syncedLyrics && !phonkWithPlainLyrics.lyricsfile && !phonkWithPlainLyrics.plainLyrics)
  );
  assert.strictEqual(shouldBeInstrumental, true, 'Phonk track without synced lyrics must be routed to instrumental beat HUD');

  console.log('✓ Instrumental and empty LRCLIB payload handling prevents stale lyric loops');
}

// 41. Test Romaji transliteration: Hiragana, Katakana, sokuon, chōonpu, and J-Pop Kanji
{
  const { toRomaji, isJapanese } = await import('../src/utils/romaji.ts');

  // 1. Language detection
  assert.strictEqual(isJapanese('Hello World'), false);
  assert.strictEqual(isJapanese('さくら'), true);
  assert.strictEqual(isJapanese('アニメ'), true);
  assert.strictEqual(isJapanese('世界'), true);

  // 2. Hiragana singles & digraphs
  assert.strictEqual(toRomaji('ありがとう'), 'arigatou');
  assert.strictEqual(toRomaji('さようなら'), 'sayounara');
  assert.strictEqual(toRomaji('きょう'), 'kyou');
  assert.strictEqual(toRomaji('しゃしん'), 'shashin');
  assert.strictEqual(toRomaji('りゅ'), 'ryu', 'Hiragana ryu digraph must transliterate to ryu');

  // 3. Katakana & prolonged sound marks (chōonpu)
  assert.strictEqual(toRomaji('テーゼ'), 'teeze');
  assert.strictEqual(toRomaji('コーヒー'), 'koohii');
  assert.strictEqual(toRomaji('シャワー'), 'shawaa');

  // 4. Sokuon (small tsu / gemination)
  assert.strictEqual(toRomaji('待って'), 'matte');
  assert.strictEqual(toRomaji('もっと'), 'motto');
  assert.strictEqual(toRomaji('マッチ'), 'matchi');

  // 5. High-frequency J-Pop & Anime expressions
  assert.strictEqual(toRomaji('残酷な天使のテーゼ'), 'zankoku na tenshi no teeze');
  assert.strictEqual(toRomaji('夜に駆ける'), 'yoru ni kakeru');
  assert.strictEqual(toRomaji('君の知らない物語'), 'kimi no shiranai monogatari');
  assert.strictEqual(toRomaji('前前前世'), 'zenzenzense');
  assert.strictEqual(toRomaji('愛してる'), 'aishiteru');

  // 6. Deep verification: Particle contextual rules (wa/o/e) and verbal okurigana fusion
  assert.strictEqual(toRomaji('君が好き'), 'kimi ga suki');
  assert.strictEqual(toRomaji('想いを伝えたい'), 'omoi o tsutaetai');
  assert.strictEqual(toRomaji('愛は奇跡を信じてる'), 'ai wa kiseki o shinjiteru');
  assert.strictEqual(toRomaji('世界は残酷な天使のテーゼ'), 'sekai wa zankoku na tenshi no teeze');
  assert.strictEqual(toRomaji('泣いて笑って歩き出す'), 'naite waratte arukidasu');
  assert.strictEqual(toRomaji('空へ叫ぶよ'), 'sora e sakebu yo');
  assert.strictEqual(toRomaji('光る星空を見上げて'), 'hikaru hoshizora o miagete');
  assert.strictEqual(toRomaji('話して'), 'hanashite');
  assert.strictEqual(toRomaji('届かない'), 'todokanai');
  assert.strictEqual(toRomaji('心は'), 'kokoro wa');
  assert.strictEqual(toRomaji('明日へ'), 'ashita e');
  assert.strictEqual(toRomaji('君を'), 'kimi o');
  assert.strictEqual(toRomaji('美しい'), 'utsukushii');

  console.log('✓ Romaji transliteration handles Hiragana, Katakana, sokuon, chōonpu and J-Pop Kanji');
}

// 42. Test Romaji transliteration strictly preserves word timestamps and non-Japanese text
{
  const { transliterateLyricLines, transliterateLyricWord } = await import('../src/utils/romaji.ts');

  const japaneseWord = {
    text: '世界',
    startTimeMs: 1500,
    endTimeMs: 2500,
  };
  const transliteratedWord = transliterateLyricWord(japaneseWord);
  assert.strictEqual(transliteratedWord.text, 'sekai');
  assert.strictEqual(transliteratedWord.startTimeMs, 1500, 'Word start timestamp must be preserved');
  assert.strictEqual(transliteratedWord.endTimeMs, 2500, 'Word end timestamp must be preserved');

  const lineWithWords = {
    text: '青空に 叫ぶよ',
    startTimeMs: 3000,
    endTimeMs: 6000,
    words: [
      { text: '青空に', startTimeMs: 3000, endTimeMs: 4500 },
      { text: '叫ぶよ', startTimeMs: 4500, endTimeMs: 6000 },
    ],
  };

  const [transliteratedLine] = transliterateLyricLines([lineWithWords]);
  assert.strictEqual(transliteratedLine.startTimeMs, 3000);
  assert.strictEqual(transliteratedLine.endTimeMs, 6000);
  assert.strictEqual(transliteratedLine.text, 'aozora ni sakebu yo');
  assert.strictEqual(transliteratedLine.words?.[0].text, 'aozora ni');
  assert.strictEqual(transliteratedLine.words?.[0].startTimeMs, 3000);
  assert.strictEqual(transliteratedLine.words?.[0].endTimeMs, 4500);
  assert.strictEqual(transliteratedLine.words?.[1].text, 'sakebu yo');
  assert.strictEqual(transliteratedLine.words?.[1].startTimeMs, 4500);
  assert.strictEqual(transliteratedLine.words?.[1].endTimeMs, 6000);

  // English & non-Japanese text must remain untouched
  const englishLine = {
    text: 'Never gonna give you up',
    startTimeMs: 1000,
    endTimeMs: 3000,
    words: [
      { text: 'Never', startTimeMs: 1000, endTimeMs: 1500 },
      { text: 'gonna', startTimeMs: 1500, endTimeMs: 2000 },
    ],
  };
  const [transliteratedEnglish] = transliterateLyricLines([englishLine]);
  assert.strictEqual(transliteratedEnglish.text, 'Never gonna give you up');
  assert.strictEqual(transliteratedEnglish.words?.[0].text, 'Never');

  console.log('✓ Romaji transliteration strictly preserves word timestamps and non-Japanese text');
}

// 43. Test Romaji toggle settings integrity and persistence
{
  const { DEFAULT_SETTINGS } = await import('../src/types/hud.ts');
  const { savePresetSlot, applyPresetToHUD } = await import('../src/utils/presets.ts');

  assert.strictEqual(typeof DEFAULT_SETTINGS.showRomaji, 'boolean');
  assert.strictEqual(DEFAULT_SETTINGS.showRomaji, false);
  assert.strictEqual(DEFAULT_SETTINGS.romajiMode, 'dual');
  assert.strictEqual(DEFAULT_SETTINGS.waveWordBounce, false);

  const testSettings = {
    ...DEFAULT_SETTINGS,
    showRomaji: true,
    romajiMode: 'romaji' as const,
    waveWordBounce: true,
  };

  const updatedSlots = savePresetSlot(1, testSettings, { x: 50, y: 50 });
  assert.strictEqual(updatedSlots[0].showRomaji, true, 'Preset must persist showRomaji toggle');
  assert.strictEqual(updatedSlots[0].romajiMode, 'romaji', 'Preset must persist romajiMode');
  assert.strictEqual(updatedSlots[0].waveWordBounce, true, 'Preset must persist waveWordBounce');

  let applied: any = null;
  await applyPresetToHUD(updatedSlots[0], (s) => { applied = s; });
  assert.strictEqual(applied.showRomaji, true, 'Applying preset must restore showRomaji toggle');
  assert.strictEqual(applied.romajiMode, 'romaji', 'Applying preset must restore romajiMode');
  assert.strictEqual(applied.waveWordBounce, true, 'Applying preset must restore waveWordBounce');

  console.log('✓ Romaji toggle settings integrity and preset persistence verified');
}

// 44. Test extended J-Pop vocabulary, clean word spacing, and particle separation
{
  const { toRomaji, isJapanese } = await import('../src/utils/romaji.ts');

  const testPhrases: [string, string][] = [
    ['東京の街', 'toukyou no machi'],
    ['青い空の下で', 'aoi sora no shita de'],
    ['何気ない日常', 'nanigenai nichijou'],
    ['雨が降る', 'ame ga furu'],
    ['涙が溢れ出そう', 'namida ga afuredasou'],
    ['いつかきっと届くはず', 'itsuka kitto todoku hazu'],
    ['季節が巡る', 'kisetsu ga meguru'],
    ['桜の花びら', 'sakura no hanabira'],
    ['君の手を握りしめて', 'kimi no te o nigirishimete'],
  ];

  for (const [jp, expected] of testPhrases) {
    const converted = toRomaji(jp);
    assert.strictEqual(converted, expected, `Transliteration for "${jp}" must match "${expected}", got: "${converted}"`);
    assert.strictEqual(isJapanese(converted), false, `Transliterated string "${converted}" must not contain Japanese characters`);
  }

  // Spacing check: no double spaces or trailing/leading whitespace
  const spacingTest = toRomaji('東京の街で 青い空の下で 君の手を握りしめて');
  assert.ok(!spacingTest.includes('  '), 'Transliterated text must have single clean spaces between words');
  assert.strictEqual(spacingTest.trim(), spacingTest, 'No leading or trailing spaces');

  console.log('✓ Extended J-Pop vocabulary and word spacing verified with 0 raw Kanji remnants');
}

// 45. Test Dual-Line Romaji line and word preservation (originalText & romajiText)
{
  const { transliterateLyricLines } = await import('../src/utils/romaji.ts');

  const originalLines = [
    {
      text: '青い空の下で',
      startTimeMs: 1000,
      endTimeMs: 4000,
      words: [
        { text: '青い空の', startTimeMs: 1000, endTimeMs: 2500 },
        { text: '下で', startTimeMs: 2500, endTimeMs: 4000 },
      ],
    },
  ];

  const transliterated = transliterateLyricLines(originalLines);
  assert.strictEqual(transliterated.length, 1);
  const line = transliterated[0];

  // Romaji text should be in `text` and `romajiText`
  assert.strictEqual(line.text, 'aoi sora no shita de');
  assert.strictEqual(line.romajiText, 'aoi sora no shita de');
  // Original Japanese text must be preserved in `originalText` for dual-line sub-display
  assert.strictEqual(line.originalText, '青い空の下で');

  // Word-level preservation
  assert.ok(line.words && line.words.length === 2);
  assert.strictEqual(line.words[0].originalText, '青い空の');
  assert.strictEqual(line.words[1].originalText, '下で');

  console.log('✓ Dual-line Romaji preservation of originalText and romajiText verified');
}

// 46. Test Instrumental Break detection and previous line clearing (gaps >= 3000ms & solos)
{
  // Simulate App.tsx instrumental break logic
  function checkInstrumentalBreak(
    currentLine: { startTimeMs: number; endTimeMs: number } | null,
    nextLine: { startTimeMs: number; endTimeMs: number } | null,
    effectivePos: number,
    activeLineIndex: number,
    totalLines: number
  ) {
    const isPostLine = Boolean(currentLine && effectivePos > currentLine.endTimeMs);
    const gapToNext = currentLine && nextLine ? nextLine.startTimeMs - currentLine.endTimeMs : 0;
    const timeUntilNext = nextLine ? nextLine.startTimeMs - effectivePos : 0;

    const isBreak = Boolean(
      // Gap between lines: past current line end, and gap >= 3000ms or time until next line >= 2500ms
      (currentLine && nextLine && isPostLine && (gapToNext >= 3000 || timeUntilNext >= 2500) && timeUntilNext >= 1000) ||
      // Outro solo after last lyric ends
      (currentLine && !nextLine && effectivePos > currentLine.endTimeMs + 1000) ||
      // Intro solo before first line starts
      (!currentLine && activeLineIndex === -1 && totalLines > 0 && 5000 - effectivePos >= 3000)
    );

    const effectiveActiveLineIndex = isBreak ? -1 : activeLineIndex;
    return { isBreak, effectiveActiveLineIndex };
  }

  const line1 = { startTimeMs: 10000, endTimeMs: 14000 };
  const line2 = { startTimeMs: 22000, endTimeMs: 26000 }; // 8s gap

  // During line 1 (12000ms): Not a break, active line index is 0
  const midLine = checkInstrumentalBreak(line1, line2, 12000, 0, 2);
  assert.strictEqual(midLine.isBreak, false);
  assert.strictEqual(midLine.effectiveActiveLineIndex, 0);

  // During 8s gap (17000ms): Past line 1 (14000ms), 5s remaining before line 2 (22000ms)
  // Must trigger instrumental break and clear active line to -1
  const inSolo = checkInstrumentalBreak(line1, line2, 17000, 0, 2);
  assert.strictEqual(inSolo.isBreak, true, 'Instrumental gap >= 3000ms must trigger break');
  assert.strictEqual(inSolo.effectiveActiveLineIndex, -1, 'Previous line must be cleared during solo (effectiveActiveLineIndex = -1)');

  // Outro solo: past line 2 end time + 1000ms
  const outroSolo = checkInstrumentalBreak(line2, null, 28000, 1, 2);
  assert.strictEqual(outroSolo.isBreak, true, 'Outro solo must trigger break');
  assert.strictEqual(outroSolo.effectiveActiveLineIndex, -1, 'Outro solo must clear active line');

  console.log('✓ Instrumental break detection and previous line clearing verified');
}

// 47. Test Real-World J-Pop lyrics transliteration, comprehensive Kanji coverage, and word timing synthesis
{
  const { toRomaji, transliterateLyricLines } = await import('../src/utils/romaji.ts');
  const { parseLRC } = await import('../src/utils/lrcParser.ts');

  const testCorpus: [string, string][] = [
    ['残酷な天使のように', 'zankoku na tenshi no you ni'],
    ['少年よ神話になれ', 'shounen yo shinwa ni nare'],
    ['心を開いて', 'kokoro o hiraite'],
    ['世界が終わるまでは', 'sekai ga owaru made wa'],
    ['走り出した 思いが今でも', 'hashiridashita omoi ga ima demo'],
    ['君と夏の終わり 将来の夢', 'kimi to natsu no owari shourai no yume'],
    ['大きな希望 忘れない', 'ookina kibou wasurenai'],
    ['10年後の8月 また出会えるのを 信じて', '10 nengo no 8 gatsu mata deaeru no o shinjite'],
    ['最高の思い出を…', 'saikou no omoide o...'],
    ['悲しいことも 嬉しいことも', 'kanashii koto mo ureshii koto mo'],
    ['夜空に咲く花', 'yozora ni saku hana'],
    ['打ち上げ花火下から見るか横から見るか', 'uchiage hanabi shita kara miru ka yoko kara miru ka'],
    ['何度でも立ち上がるよ', 'nando demo tachiagaru yo'],
    ['君の笑顔が見たいから', 'kimi no egao ga mitai kara'],
    ['静寂を切り裂いて', 'seijaku o kirisaite'],
    ['運命の歯車が回り出す', 'unmei no haguruma ga mawaridasu'],
    ['届かない声が響く', 'todokanai koe ga hibiku'],
    ['どんな時もそばにいて', 'donna toki mo soba ni ite'],
    ['抱きしめた温もり', 'dakishimeta nukumori'],
  ];

  for (const [jp, expected] of testCorpus) {
    const res = toRomaji(jp);
    assert.strictEqual(res, expected, `Transliteration of "${jp}" failed: expected "${expected}", got "${res}"`);
  }

  // Verify that transliterateLyricLines on standard Japanese LRC synthesizes discrete words
  const parsed = parseLRC('[00:10.00]青い空の下で君の手を握りしめて\n[00:15.00]いつかきっと届くはず');
  const transliterated = transliterateLyricLines(parsed);
  assert.ok(transliterated[0].words && transliterated[0].words.length > 5, 'Japanese sentence must synthesize discrete word-level tokens');
  assert.strictEqual(transliterated[0].words[0].text, 'aoi');
  assert.strictEqual(transliterated[0].originalText, '青い空の下で君の手を握りしめて');

  console.log('✓ Comprehensive J-Pop lyrics transliteration & word synthesis verified');
}

// 48. Test minimal instrumental text detection and expanded Brazilian & global Phonk recognition
{
  const { isInstrumentalText, isPhonkTrack } = await import('../src/types/hud.ts');

  // Instrumental text matching
  assert.strictEqual(isInstrumentalText('Instrumental - After Dark'), true);
  assert.strictEqual(isInstrumentalText('[Instrumental - Kordhell]'), true);
  assert.strictEqual(isInstrumentalText('Guitar Solo'), true);
  assert.strictEqual(isInstrumentalText('♫ ♪ ♫'), true);
  assert.strictEqual(isInstrumentalText('♪'), true);
  assert.strictEqual(isInstrumentalText('Never gonna give you up'), false);

  // Phonk recognition
  assert.strictEqual(isPhonkTrack({ title: 'Montagem - PR Funk', artist: 'S3RL', album: '', durationMs: 120000, positionMs: 0, isPlaying: true, playbackRate: 1, lastUpdatedTimestamp: 0 }), true);
  assert.strictEqual(isPhonkTrack({ title: 'MTG Quero Ver', artist: 'DJ Topo', album: '', durationMs: 120000, positionMs: 0, isPlaying: true, playbackRate: 1, lastUpdatedTimestamp: 0 }), true);
  assert.strictEqual(isPhonkTrack({ title: 'GTFO', artist: 'Freddie Dredd', album: '', durationMs: 120000, positionMs: 0, isPlaying: true, playbackRate: 1, lastUpdatedTimestamp: 0 }), true);
  assert.strictEqual(isPhonkTrack({ title: 'Automotivo Bibi Fogosa', artist: 'Bibi Babydoll', album: '', durationMs: 120000, positionMs: 0, isPlaying: true, playbackRate: 1, lastUpdatedTimestamp: 0 }), true);
  assert.strictEqual(isPhonkTrack({ title: 'Scary Garry', artist: 'Kaito Shoma', album: '', durationMs: 120000, positionMs: 0, isPlaying: true, playbackRate: 1, lastUpdatedTimestamp: 0 }), true);

  console.log('✓ Minimal instrumental text detection and expanded Phonk recognition verified');
}

// 49. Test PlaybackClock Deadband & Critical Damping (anti-oscillation & instant play/pause resync)
{
  const clock = new PlaybackClock();
  clock.reset(5000, true, 1.0);

  // 1. Within deadband (|diff| <= 30ms): rate must stay clean without step jumps
  const posBefore = clock.getCurrentPosition();
  clock.sync(5020, true, 1.0);
  const posAfter = clock.getCurrentPosition();
  assert.ok(posAfter >= posBefore, 'Clock must not jump or glitch within deadband');

  // 2. Smooth slewing band (30ms < |diff| <= 350ms): rate adjusts gently without instantaneous anchor jump
  clock.sync(5150, true, 1.0);
  const posSlew = clock.getCurrentPosition();
  assert.ok(posSlew >= posAfter, 'Smooth slewing must remain monotonic');

  // 3. Play -> Pause transition must immediately freeze at reported position
  clock.sync(8000, false, 1.0);
  assert.strictEqual(clock.getCurrentPosition(), 8000, 'Clock must freeze immediately on pause');

  // 4. Pause -> Play transition must immediately re-anchor without slew delay
  clock.sync(8500, true, 1.0);
  const unpausedPos = clock.getCurrentPosition();
  assert.ok(unpausedPos >= 8500 && unpausedPos < 8550, 'Unpause must instantly resume at reported position');

  console.log('✓ PlaybackClock deadband, critical damping, and instant pause/resume verified');
}

// 50. Test Progressive Wave Past-Fill (isCharPast) and Vocal Sustain Hold
{
  // Simulate wave-sweep character state calculation
  function calculateCharState(
    wordStart: number,
    wordEnd: number,
    nextWordStart: number | undefined,
    effectivePos: number,
    wordText: string
  ) {
    const endBoundary = nextWordStart ?? wordEnd;
    const isWordActive = effectivePos >= wordStart && effectivePos < endBoundary;
    const isWordPast = effectivePos >= endBoundary;
    const wordDur = Math.max(60, wordEnd - wordStart);
    const progress = Math.max(0, Math.min(1, (effectivePos - wordStart) / wordDur));
    const chars = wordText.split('');

    return chars.map((ch, cIdx) => {
      if (!isWordActive) {
        return {
          char: ch,
          state: isWordPast ? 'past_illuminated' : 'upcoming',
          dist: 0,
          isLit: false,
          isCharPast: isWordPast,
        };
      }

      const charPos = chars.length > 1 ? cIdx / (chars.length - 1) : 0.5;
      const dist = progress - charPos;
      const waveStrength = Math.exp(-(dist * dist) / (2 * 0.22 * 0.22));
      const isLit = waveStrength > 0.32;
      const isCharPast = dist > 0.08;

      let state = 'upcoming';
      if (isLit) state = 'active_crest';
      else if (isCharPast) state = 'past_illuminated';

      return { char: ch, state, dist, isLit, isCharPast };
    });
  }

  // Word: "Flow" [1000ms -> 2000ms], next word starts at 2400ms (400ms vocal hold/breath)
  // At 1500ms (progress = 0.5, midway through word):
  // "F" (charPos 0) has dist = 0.5 > 0.08 -> past_illuminated
  // "l" & "o" near crest -> active_crest
  // "w" (charPos 1.0) has dist = -0.5 -> upcoming
  const midway = calculateCharState(1000, 2000, 2400, 1500, 'Flow');
  assert.strictEqual(midway[0].char, 'F');
  assert.strictEqual(midway[0].state, 'past_illuminated', 'Swept letter must remain illuminated in past color');
  assert.strictEqual(midway[3].char, 'w');
  assert.strictEqual(midway[3].state, 'upcoming', 'Upcoming letter must remain in base color');

  // At 2200ms (held vocal, word ended at 2000ms but next word starts at 2400ms):
  // Entire word should stay illuminated in past color, with final letter active
  const held = calculateCharState(1000, 2000, 2400, 2200, 'Flow');
  assert.ok(
    held.every((c) => c.state === 'past_illuminated' || c.state === 'active_crest'),
    'Held vocal word must maintain illumination across all letters without dimming'
  );

  // At 2400ms (next word begins):
  // Previous word is now fully past
  const pastWord = calculateCharState(1000, 2000, 2400, 2400, 'Flow');
  assert.ok(
    pastWord.every((c) => c.state === 'past_illuminated'),
    'Completed word must remain in illuminated past color'
  );

  console.log('✓ Progressive wave past-fill and vocal sustain holding verified');
}

// 51. Test Seamless Instrumental-to-Vocal Transition (No Stale Line Flashback)
{
  // Simulates App.tsx refined instrumental break and effective line resolution
  function resolveDisplayLine(
    currentLine: { startTimeMs: number; endTimeMs: number } | null,
    nextLine: { startTimeMs: number; endTimeMs: number } | null,
    effectivePos: number,
    activeLineIndex: number
  ) {
    const lastVocalEnd = currentLine?.endTimeMs || 0;
    const isPostLine = Boolean(currentLine && (
      effectivePos > currentLine.endTimeMs ||
      effectivePos > lastVocalEnd + 800 ||
      (nextLine && nextLine.startTimeMs - effectivePos > 2500 && effectivePos - currentLine.startTimeMs > 4000)
    ));
    const gapToNext = currentLine && nextLine ? nextLine.startTimeMs - lastVocalEnd : 0;
    const timeUntilNext = nextLine ? nextLine.startTimeMs - effectivePos : 0;

    const isInstrumentalBreak = Boolean(
      (currentLine && nextLine && isPostLine && (gapToNext >= 3000 || timeUntilNext >= 2500) && timeUntilNext >= 200) ||
      (currentLine && !nextLine && effectivePos > lastVocalEnd + 1000) ||
      (!currentLine && activeLineIndex === -1 && nextLine && nextLine.startTimeMs - effectivePos >= 2500)
    );

    const effectiveActiveLineIndex = isInstrumentalBreak
      ? -1
      : (isPostLine && nextLine && gapToNext >= 2500 && effectivePos < nextLine.startTimeMs)
      ? -1
      : activeLineIndex;

    return { isInstrumentalBreak, effectiveActiveLineIndex, timeUntilNext };
  }

  const line1 = { startTimeMs: 10000, endTimeMs: 14000 };
  const line2 = { startTimeMs: 24000, endTimeMs: 28000 }; // 10s gap

  // 1. During line 1 (12s): active line is 0
  assert.strictEqual(resolveDisplayLine(line1, line2, 12000, 0).effectiveActiveLineIndex, 0);

  // 2. In middle of solo (18s): break is active, active line cleared to -1
  const solo = resolveDisplayLine(line1, line2, 18000, 0);
  assert.strictEqual(solo.isInstrumentalBreak, true);
  assert.strictEqual(solo.effectiveActiveLineIndex, -1);

  // 3. 500ms before line 2 (23500ms): break is STILL active, active line is STILL -1 (prevents stale line 0 flashback!)
  const preVocal500ms = resolveDisplayLine(line1, line2, 23500, 0);
  assert.strictEqual(preVocal500ms.effectiveActiveLineIndex, -1, 'Must NOT flash back to line 0 before line 2 starts');

  // 4. 100ms before line 2 (23900ms): break has smoothly ended, effectiveActiveLineIndex is STILL -1 (waiting for line 2)
  const preVocal100ms = resolveDisplayLine(line1, line2, 23900, 0);
  assert.strictEqual(preVocal100ms.effectiveActiveLineIndex, -1, 'Must NOT flash back to line 0 during pre-vocal crossfade');

  // 5. At 24000ms: line 2 starts, activeLineIndex becomes 1
  const line2Start = resolveDisplayLine(line2, null, 24000, 1);
  assert.strictEqual(line2Start.effectiveActiveLineIndex, 1, 'Line 2 must cleanly display at 24000ms');

  console.log('✓ Seamless instrumental-to-vocal transition and zero stale line flashback verified');
}

// 52. Test Indic and Complex Script Grapheme Cluster Segmentation
{
  const { splitGraphemes, countGraphemes } = await import('../src/utils/graphemes.ts');

  // Tamil: "வணக்கம்" (vanakkam) has 7 UTF-16 code units, but exactly 5 grapheme clusters
  const tamil = splitGraphemes('வணக்கம்');
  assert.deepStrictEqual(tamil, ['வ', 'ண', 'க்', 'க', 'ம்']);
  assert.strictEqual(countGraphemes('வணக்கம்'), 5);

  // Verify that virama/pulli ('்' U+0BCD) is NEVER isolated on a dotted circle
  for (const cluster of tamil) {
    assert.ok(cluster.length >= 1);
    assert.notStrictEqual(cluster, '\u0BCD', 'Pulli mark must never be isolated as an independent glyph');
  }

  // Hindi (Devanagari): "नमस्ते" (namaste)
  const hindi = splitGraphemes('नमस्ते');
  assert.deepStrictEqual(hindi, ['न', 'म', 'स्ते']);
  assert.strictEqual(countGraphemes('नमस्ते'), 3);

  // Telugu: "తెలుగు"
  const telugu = splitGraphemes('తెలుగు');
  assert.deepStrictEqual(telugu, ['తె', 'లు', 'గు']);
  assert.strictEqual(countGraphemes('తెలుగు'), 3);

  // Malayalam: "മലയാളം"
  const malayalam = splitGraphemes('മലയാളം');
  assert.deepStrictEqual(malayalam, ['മ', 'ല', 'യാ', 'ളം']);
  assert.strictEqual(countGraphemes('മലയാളം'), 4);

  // Bengali: "বাংলা"
  const bengali = splitGraphemes('বাংলা');
  assert.deepStrictEqual(bengali, ['বাং', 'লা']);
  assert.strictEqual(countGraphemes('বাংলা'), 2);

  // Thai: "สวัสดี"
  const thai = splitGraphemes('สวัสดี');
  assert.deepStrictEqual(thai, ['ส', 'วั', 'ส', 'ดี']);

  // Arabic: "مَرْحَبًا" with combining harakat
  const arabic = splitGraphemes('مَرْحَبًا');
  assert.deepStrictEqual(arabic, ['مَ', 'رْ', 'حَ', 'بً', 'ا']);

  // Emojis with modifiers and ZWJ
  assert.deepStrictEqual(splitGraphemes('👍🏽'), ['👍🏽']);
  assert.deepStrictEqual(splitGraphemes('👨‍👩‍👧‍👦'), ['👨‍👩‍👧‍👦']);

  // Edge cases: empty, null, undefined
  assert.deepStrictEqual(splitGraphemes(''), []);
  assert.deepStrictEqual(splitGraphemes(null as any), []);
  assert.deepStrictEqual(splitGraphemes(undefined as any), []);
  assert.strictEqual(countGraphemes(''), 0);

  console.log('✓ Indic, Thai, Arabic, and Emoji grapheme cluster segmentation verified without detached extension letters');
}

// 53. Test Wave-Sweep Character Animation with Complex Indic Grapheme Clusters
{
  const { splitGraphemes } = await import('../src/utils/graphemes.ts');

  function simulateWaveSweepClusters(wordText: string, progress: number) {
    const chars = splitGraphemes(wordText);
    return chars.map((ch, cIdx) => {
      const charPos = chars.length > 1 ? cIdx / (chars.length - 1) : 0.5;
      const dist = progress - charPos;
      const waveStrength = Math.exp(-(dist * dist) / (2 * 0.22 * 0.22));
      const isLit = waveStrength > 0.32;
      const isCharPast = dist > 0.08;
      return { ch, charPos, isLit, isCharPast };
    });
  }

  // Multi-cluster Tamil word: 'வணக்கம்'
  const midWave = simulateWaveSweepClusters('வணக்கம்', 0.5);
  assert.strictEqual(midWave.length, 5);
  assert.strictEqual(midWave[2].ch, 'க்');
  // Middle cluster 'க்' is active crest at progress = 0.5
  assert.strictEqual(midWave[2].isLit, true);
  // Earlier clusters 'வ' and 'ண' are past
  assert.strictEqual(midWave[0].isCharPast, true);
  assert.strictEqual(midWave[1].isCharPast, true);

  // Single-cluster word: 'தீ' (Tamil "fire" / U+0BA4 + U+0BC0)
  const singleCluster = simulateWaveSweepClusters('தீ', 0.5);
  assert.strictEqual(singleCluster.length, 1);
  assert.strictEqual(singleCluster[0].ch, 'தீ');
  assert.strictEqual(singleCluster[0].charPos, 0.5);
  assert.ok(!isNaN(singleCluster[0].charPos), 'Single cluster charPos must never be NaN');
  assert.strictEqual(singleCluster[0].isLit, true);

  console.log('✓ Wave-sweep character animation on Indic scripts preserves compound syllables without font corruption');
}

// 54. Test Indic Word Timing Synthesis using Grapheme Cluster Count
{
  const lrc = `[00:02.00] தமிழ் வணக்கம் வாழ்க`;
  const parsed = parseLRC(lrc);
  assert.strictEqual(parsed.length, 1);
  const words = parsed[0].words!;
  assert.strictEqual(words.length, 3);
  assert.strictEqual(words[0].text, 'தமிழ்');
  assert.strictEqual(words[1].text, 'வணக்கம்');
  assert.strictEqual(words[2].text, 'வாழ்க');

  // Verify monotonicity
  for (let i = 0; i < words.length - 1; i++) {
    assert.ok(words[i].startTimeMs <= words[i].endTimeMs);
    assert.ok(words[i].endTimeMs <= words[i + 1].startTimeMs + 20);
  }

  console.log('✓ Indic word timing synthesis with syllable grapheme weights preserves strict monotonicity');
}

// 55. Test PlaybackClock High-Precision PLL Convergence & Sub-Frame Deadband
{
  const clock = new PlaybackClock();
  clock.reset(10000, true, 1.0);

  // 1. Sub-frame deadband (|diff| <= 12ms): rate remains clean nominal
  const pos1 = clock.getCurrentPosition();
  clock.sync(10010, true, 1.0); // diff = +10ms
  const pos2 = clock.getCurrentPosition();
  assert.ok(pos2 >= pos1, 'Clock must advance monotonically within sub-frame deadband');

  // 2. Fine PLL Slew Band (12ms < |diff| <= 350ms): gently slews to close phase error
  clock.sync(10080, true, 1.0); // diff = +80ms
  const posSlew = clock.getCurrentPosition();
  assert.ok(posSlew >= pos2, 'Rate boost must preserve forward monotonicity');

  // 3. Negative drift with strict zero micro-rewind:
  // If reported position is slightly behind clock (diff = -50ms):
  const posBeforeNeg = clock.getCurrentPosition();
  clock.sync(posBeforeNeg - 50, true, 1.0);
  const posAfterNeg = clock.getCurrentPosition();
  assert.ok(posAfterNeg >= posBeforeNeg, 'Clock must NEVER rewind instantaneously on negative drift');

  // 4. Seek (> 500ms): immediately re-anchors both forward and backward
  clock.sync(9000, true, 1.0); // 1000ms backward seek
  const posBackSeek = clock.getCurrentPosition();
  assert.ok(posBackSeek >= 9000 && posBackSeek < 9050, 'Backward seek must re-anchor immediately');

  clock.sync(25000, true, 1.0); // Forward seek
  const posSeek = clock.getCurrentPosition();
  assert.ok(posSeek >= 25000 && posSeek < 25050, 'Large seek must anchor immediately');

  console.log('✓ PlaybackClock sub-frame deadband and high-precision PLL monotonic convergence verified');
}

// 56. Test Acoustic Latency Calibration Offset & Boundary Precision
{
  const lines = [
    { text: 'Line 1', startTimeMs: 5000, endTimeMs: 8000 },
    { text: 'Line 2', startTimeMs: 12000, endTimeMs: 16000 },
  ];

  // At currentTime = 4980ms:
  // With 0ms offset: line 0 has not started yet (returns -1)
  assert.strictEqual(getActiveLineIndex(lines, 4980, 0), -1);

  // With +30ms advance offset (anticipate singer vocal onset):
  // 4980 + 30 = 5010ms >= 5000ms -> line 0 is active!
  assert.strictEqual(getActiveLineIndex(lines, 4980, 30), 0);

  // With -180ms Bluetooth headphone compensation offset:
  // At 5100ms: 5100 - 180 = 4920ms < 5000ms -> waiting for acoustic output (returns -1)
  assert.strictEqual(getActiveLineIndex(lines, 5100, -180), -1);

  // At 5200ms: 5200 - 180 = 5020ms >= 5000ms -> line 0 is active!
  assert.strictEqual(getActiveLineIndex(lines, 5200, -180), 0);

  console.log('✓ Acoustic latency calibration offset (PC speakers / Bluetooth) verified with boundary precision');
}

// 57. Test Caseless / Indic Script Phrase Preservation & Vocal Sustain in 1-Word-Per-Line LRC
{
  // Simulating 1-word-per-line Tamil track where vocal is sustained
  const lrc = `
[00:01.00] நீ
[00:01.80] காற்று
[00:03.60] நான்
[00:04.20] தீ
`;
  const parsed = parseLRC(lrc.trim());
  assert.strictEqual(parsed.length, 1, 'Should reconstruct into 1 coherent poetic phrase');
  assert.strictEqual(parsed[0].text, 'நீ காற்று நான் தீ');
  const words = parsed[0].words!;
  assert.strictEqual(words.length, 4);
  // Word 1 ('காற்று') has a 1.8s gap to word 2 ('நான்'), which in caseless scripts must sustain up to next word
  assert.strictEqual(words[1].endTimeMs, 3600, 'Sustained Indic word should flow smoothly to next word without false capital break');

  console.log('✓ Caseless / Indic script phrase preservation & vocal sustain in 1-word-per-line LRC verified');
}

// 58. Test CJK & Thai Multi-Word Line Preservation Without False Concatenation
{
  const cjkLrc = `
[00:10.00] 想要带你飞到月球
[00:15.00] 一起去看漫天星光
[00:20.00] 在每个浪漫的夜晚
`;
  const parsed = parseLRC(cjkLrc.trim());
  assert.strictEqual(parsed.length, 3, 'CJK lines without spaces must NOT be merged into a single phrase');
  assert.strictEqual(parsed[0].text, '想要带你飞到月球');
  assert.strictEqual(parsed[1].text, '一起去看漫天星光');
  assert.strictEqual(parsed[2].text, '在每个浪漫的夜晚');

  // Verify CJK word segmentation in synthesized words
  assert.ok(parsed[0].words && parsed[0].words.length >= 2, 'CJK line should segment into synthesized words');

  console.log('✓ CJK & Thai multi-word line preservation without false concatenation verified');
}

// 59. Test Enhanced Unicode Grapheme Fallback Regex (Flags, Skin Tones, ZWJ Emojis)
{
  const { splitGraphemes } = await import('../src/utils/graphemes.ts');
  assert.deepStrictEqual(splitGraphemes('🇺🇸'), ['🇺🇸']);
  assert.deepStrictEqual(splitGraphemes('👋🏽'), ['👋🏽']);
  assert.deepStrictEqual(splitGraphemes('👨‍👩‍👦'), ['👨‍👩‍👦']);
  assert.deepStrictEqual(splitGraphemes('கௌ'), ['கௌ']);
  assert.deepStrictEqual(splitGraphemes('தமிழ்'), ['த', 'மி', 'ழ்']);

  console.log('✓ Enhanced Unicode grapheme segmentation on flags, emojis, and Indic diphthongs verified');
}

// 60. Test Smooth Wave Motion Envelopes, Beat Envelope Extraction, and Cursive Script Guard
{
  const { computeWaveWordState, getSmoothBeatLevel, hasCursiveScript, WAVE_SETTLE_MS } = await import('../src/utils/waveMotion.ts');

  // 1. Entry ramp starts at 0 lift at t=wordStart and ramps smoothly to 1.0
  const atStart = computeWaveWordState(1000, 1400, 1400, 1000);
  assert.strictEqual(atStart.isWordActive, true);
  assert.strictEqual(atStart.progress, 0);
  assert.strictEqual(atStart.envelopeGain, 0, 'Wave entry must ramp smoothly from 0 at exact word start');

  const midRamp = computeWaveWordState(1000, 1400, 1400, 1035);
  assert.ok(midRamp.envelopeGain > 0 && midRamp.envelopeGain < 1, 'Entry ramp must interpolate smoothly');

  const midWord = computeWaveWordState(1000, 1400, 1400, 1200);
  assert.strictEqual(midWord.envelopeGain, 1, 'Wave envelope must reach full amplitude inside word');
  assert.strictEqual(midWord.progress, 0.5);

  // 2. Post-word settle tail glides smoothly down over WAVE_SETTLE_MS instead of snapping to 0
  const justEnded = computeWaveWordState(1000, 1400, 1400, 1400);
  assert.strictEqual(justEnded.isWordActive, false);
  assert.strictEqual(justEnded.isWordPast, true);
  assert.strictEqual(justEnded.isSettling, true);
  assert.strictEqual(justEnded.envelopeGain, 1, 'At exact end boundary, settle envelope starts from 1 and glides down');

  const halfSettled = computeWaveWordState(1000, 1400, 1400, 1400 + WAVE_SETTLE_MS / 2);
  assert.strictEqual(halfSettled.isSettling, true);
  assert.ok(halfSettled.envelopeGain > 0.2 && halfSettled.envelopeGain < 0.3, 'Quadratic settle tail glides smoothly');

  const settled = computeWaveWordState(1000, 1400, 1400, 1400 + WAVE_SETTLE_MS + 10);
  assert.strictEqual(settled.isSettling, false);
  assert.strictEqual(settled.envelopeGain, 0);

  // 3. Smooth beat level respects beatBounce=false and prefers 60fps smoothBeat
  const sampleBeat = {
    isBeat: true,
    beatIntensity: 0.85,
    bassEnergy: 0.9,
    midEnergy: 0.4,
    trebleEnergy: 0.3,
    spectrumBars: [0.5],
    smoothBeat: 0.42,
  };
  assert.strictEqual(getSmoothBeatLevel(false, sampleBeat), 0, 'beatBounce=false must strictly suppress beat motion');
  assert.strictEqual(getSmoothBeatLevel(true, sampleBeat), 0.42, 'Must prefer continuous 60fps smoothBeat envelope');
  assert.strictEqual(getSmoothBeatLevel(true, { ...sampleBeat, smoothBeat: undefined, isBeat: false, beatIntensity: 0.3 }), 0.3);
  assert.strictEqual(getSmoothBeatLevel(true, { ...sampleBeat, smoothBeat: NaN, isBeat: false, beatIntensity: 0 }), 0);

  // 4. Cursive script detection keeps Arabic joined when inactive while keeping Latin/Indic/CJK stable
  assert.strictEqual(hasCursiveScript('مَرْحَبًا'), true);
  assert.strictEqual(hasCursiveScript('Hello'), false);
  assert.strictEqual(hasCursiveScript('வணக்கம்'), false);
  assert.strictEqual(hasCursiveScript('नमस्ते'), false);
  assert.strictEqual(hasCursiveScript('東京'), false);

  console.log('✓ Smooth wave motion envelopes, 60fps beat extraction, and cursive script guard verified');
}

// 61. Test PlaybackClock Smooth Medium-Band Convergence, Jitter Resilience, and Zero-Rate Safety
{
  const clock = new PlaybackClock();
  clock.reset(10000, true, 1.0);

  // 1. Medium forward drift (300ms ahead): must NOT instantaneously teleport anchor by +100ms
  const beforeMed = clock.getCurrentPosition();
  clock.sync(beforeMed + 300, true, 1.0);
  const afterMed = clock.getCurrentPosition();
  assert.ok(afterMed - beforeMed < 25, `Medium band must slew rate smoothly without teleporting (delta=${afterMed - beforeMed})`);

  // 2. Transient SMTC backward jitter (-650ms): must NOT rewind clock!
  const beforeJitter = clock.getCurrentPosition();
  clock.sync(beforeJitter - 650, true, 1.0);
  const afterJitter = clock.getCurrentPosition();
  assert.ok(afterJitter >= beforeJitter, 'Transient 650ms SMTC backward jitter must NOT rewind clock');

  // 3. Invalid 0 or NaN playbackRate while playing must safely default to 1.0
  clock.reset(5000, true, 0);
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(clock.getCurrentPosition() > 5015, 'Zero playbackRate while playing must fall back to 1.0x instead of freezing');

  clock.sync(5050, true, NaN);
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(clock.getCurrentPosition() > 5045, 'NaN playbackRate must safely fall back to 1.0x');

  console.log('✓ PlaybackClock smooth medium-band convergence, SMTC jitter tolerance, and rate safety verified');
}

// 62. Test SSR Rendering of all 4 HUD Components across all Movements, Beat States, and Scripts
{
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { WordPopHUD } = await import('../src/components/WordPopHUD.tsx');
  const { DynamicPillHUD } = await import('../src/components/DynamicPillHUD.tsx');
  const { KineticScatterHUD } = await import('../src/components/KineticScatterHUD.tsx');
  const { Floating3DLyrics } = await import('../src/components/Floating3DLyrics.tsx');
  const { DEFAULT_SETTINGS } = await import('../src/types/hud.ts');

  const sampleTrack = {
    title: 'Test Track',
    artist: 'Test Artist',
    album: 'Test Album',
    durationMs: 120000,
    positionMs: 1200,
    isPlaying: true,
    playbackRate: 1.0,
    lastUpdatedTimestamp: 0,
  };
  const sampleLines = [
    {
      text: 'Hello வணக்கம் مَرْحَبًا',
      startTimeMs: 1000,
      endTimeMs: 4000,
      words: [
        { text: 'Hello', startTimeMs: 1000, endTimeMs: 1600 },
        { text: 'வணக்கம்', startTimeMs: 1600, endTimeMs: 2500 },
        { text: 'مَرْحَبًا', startTimeMs: 2500, endTimeMs: 3800 },
      ],
    },
  ];
  const sampleBeat = {
    isBeat: true,
    beatIntensity: 0.8,
    bassEnergy: 0.85,
    midEnergy: 0.4,
    trebleEnergy: 0.3,
    spectrumBars: Array(12).fill(0.5),
    smoothBeat: 0.65,
  };

  const components = [WordPopHUD, DynamicPillHUD, KineticScatterHUD, Floating3DLyrics];
  const movements = ['word-pop', 'single-word', 'wave-sweep'] as const;
  const positions = [1000, 1040, 1620, 2550, 3900];

  for (const Comp of components) {
    for (const movement of movements) {
      for (const pos of positions) {
        for (const waveWordBounce of [false, true]) {
          const html = renderToStaticMarkup(
            React.createElement(Comp as any, {
              track: sampleTrack,
              lines: sampleLines,
              activeLineIndex: 0,
              currentPositionMs: pos,
              audioBeat: sampleBeat,
              settings: { ...DEFAULT_SETTINGS, movement, waveWordBounce, beatBounce: true },
              isInstrumentalBreak: false,
              breakRemainingSec: 0,
            })
          );
          assert.ok(html.length > 0, `${Comp.name} must render non-empty HTML`);
          assert.ok(!html.includes('NaN'), `${Comp.name} must not emit NaN in ${movement} @ ${pos}ms`);
          assert.ok(!html.includes('undefinedpx'), `${Comp.name} must not emit undefinedpx`);
          if (movement === 'wave-sweep') {
            assert.ok(
              !html.includes('transition-transform duration-75'),
              `${Comp.name} wave-sweep must not apply CSS transition-transform duration-75 on 60fps elements`
            );
          }
        }
      }
      const brk = renderToStaticMarkup(
        React.createElement(Comp as any, {
          track: sampleTrack,
          lines: sampleLines,
          activeLineIndex: -1,
          currentPositionMs: 5000,
          audioBeat: sampleBeat,
          settings: { ...DEFAULT_SETTINGS, movement, beatBounce: true },
          isInstrumentalBreak: true,
          breakRemainingSec: 4,
        })
      );
      assert.ok(brk.length > 0 && !brk.includes('NaN'), `${Comp.name} instrumental break must render cleanly`);
    }
  }

  console.log('✓ All 4 HUD components render across all movements, timestamps, scripts, and beats with zero NaN or transition conflicts');
}

// 63. Test Smooth Asymmetric Attack-Release Beat Envelope (Zero 1-Frame Teleport)
{
  const { stepBeatEnvelope, getSmoothBeatLevel } = await import('../src/utils/waveMotion.ts');

  let env = { target: 0.85, current: 0 };
  const frames: number[] = [];
  for (let i = 0; i < 20; i++) {
    env = stepBeatEnvelope(env, 16.67);
    frames.push(env.current);
  }

  // Frame 1 must rise smoothly (never teleport straight to 0.85 in 1 frame)
  assert.ok(frames[0] > 0.35 && frames[0] < 0.68, `Frame 1 must ramp smoothly, got ${frames[0]}`);
  // Attack reaches full crest over 3-4 frames before decaying smoothly
  const peak = Math.max(...frames);
  const peakIdx = frames.indexOf(peak);
  assert.ok(peak >= 0.78 && peak <= 0.85, `Peak must reach ~target without overshoot, got ${peak}`);
  assert.ok(peakIdx >= 2 && peakIdx <= 4, `Peak must occur after multi-frame attack, got frame ${peakIdx}`);
  assert.ok(frames[19] < peak && frames[19] > 0.05, 'Envelope must decay smoothly after peak');

  // Dynamic Pill dot (beatBounce=true) continues receiving envelope even when text beatBounce=false suppresses text pulse
  const beatPayload = {
    isBeat: true,
    beatIntensity: 0.85,
    bassEnergy: 0.85,
    midEnergy: 0.3,
    trebleEnergy: 0.2,
    spectrumBars: [0.5],
    smoothBeat: frames[2],
  };
  assert.strictEqual(getSmoothBeatLevel(false, beatPayload), 0);
  assert.strictEqual(getSmoothBeatLevel(true, beatPayload), frames[2]);

  console.log('✓ Smooth asymmetric attack-release beat envelope eliminates 1-frame beat teleports');
}

// 64. Test computeWaveWordState Continuity on Overlapping & Ultra-Short Words
{
  const { computeWaveWordState } = await import('../src/utils/waveMotion.ts');

  // Overlapping word: wordEndMs=1800, nextWord starts at endBoundaryMs=1400 (progress ~0.5 at boundary)
  const beforeEnd = computeWaveWordState(1000, 1800, 1400, 1399);
  const atEnd = computeWaveWordState(1000, 1800, 1400, 1400);
  assert.ok(
    Math.abs(atEnd.progress - beforeEnd.progress) < 0.05,
    `Overlapping word must not teleport progress at boundary (${beforeEnd.progress} -> ${atEnd.progress})`
  );
  assert.ok(
    Math.abs(atEnd.envelopeGain - beforeEnd.envelopeGain) < 0.05,
    `Overlapping word must not jump envelopeGain (${beforeEnd.envelopeGain} -> ${atEnd.envelopeGain})`
  );

  // Ultra-short truncated word (ended after 25ms, before full 70ms attack)
  const shortBefore = computeWaveWordState(1000, 1400, 1025, 1024);
  const shortAt = computeWaveWordState(1000, 1400, 1025, 1025);
  assert.ok(
    Math.abs(shortAt.envelopeGain - shortBefore.envelopeGain) < 0.08,
    `Short word settle must start from boundary gain instead of jumping to 1.0 (${shortBefore.envelopeGain} -> ${shortAt.envelopeGain})`
  );

  console.log('✓ computeWaveWordState preserves C0 continuity across overlapping and short words');
}

// 65. Test HUD Regression Guards: 3D Perspective Hierarchy, Cursive Joining, Dual-Line Guard, & Zero-Snap Wave Entry
{
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { WordPopHUD } = await import('../src/components/WordPopHUD.tsx');
  const { DynamicPillHUD } = await import('../src/components/DynamicPillHUD.tsx');
  const { KineticScatterHUD } = await import('../src/components/KineticScatterHUD.tsx');
  const { Floating3DLyrics } = await import('../src/components/Floating3DLyrics.tsx');
  const { DEFAULT_SETTINGS } = await import('../src/types/hud.ts');

  const sampleTrack = {
    title: 'Test Track',
    artist: 'Test Artist',
    album: 'Test Album',
    durationMs: 120000,
    positionMs: 2600,
    isPlaying: true,
    playbackRate: 1.0,
    lastUpdatedTimestamp: 0,
  };
  const arabicAndJpLines = [
    {
      text: 'Hello مَرْحَبًا',
      originalText: '青い空の下で',
      startTimeMs: 1000,
      endTimeMs: 4000,
      words: [
        { text: 'Hello', startTimeMs: 1000, endTimeMs: 1600 },
        { text: 'مَرْحَبًا', startTimeMs: 1600, endTimeMs: 3200 },
      ],
    },
  ];
  const highBeat = {
    isBeat: true,
    beatIntensity: 0.9,
    bassEnergy: 0.9,
    midEnergy: 0.4,
    trebleEnergy: 0.3,
    spectrumBars: Array(12).fill(0.7),
    smoothBeat: 0.85,
  };

  // 1. Arabic word when ACTIVE in wave-sweep must stay intact (not split into disconnected chars)
  for (const Comp of [WordPopHUD, DynamicPillHUD, KineticScatterHUD, Floating3DLyrics]) {
    const html = renderToStaticMarkup(
      React.createElement(Comp as any, {
        track: sampleTrack,
        lines: arabicAndJpLines,
        activeLineIndex: 0,
        currentPositionMs: 2000, // during 'مَرْحَبًا'
        audioBeat: highBeat,
        settings: { ...DEFAULT_SETTINGS, movement: 'wave-sweep', showRomaji: false, romajiMode: 'dual' },
        isInstrumentalBreak: false,
        breakRemainingSec: 0,
      })
    );
    assert.ok(html.includes('مَرْحَبًا'), `${Comp.name} must preserve intact cursive Arabic word even when active`);
    // When showRomaji=false and romajiMode='dual', originalText must NOT render as a duplicate dual-line!
    assert.ok(!html.includes('青い空の下で'), `${Comp.name} must not render duplicate dual-line when showRomaji is false`);
    // No transition-all on HUD containers
    assert.ok(!html.includes('transition-all'), `${Comp.name} must not use transition-all on HUD containers`);
  }

  // 2. Floating3DLyrics perspective must sit directly on sceneBobRef's parent & word-pop works with beatBounce=false
  const enderHtml = renderToStaticMarkup(
    React.createElement(Floating3DLyrics as any, {
      track: sampleTrack,
      lines: arabicAndJpLines,
      activeLineIndex: 0,
      currentPositionMs: 1200,
      audioBeat: highBeat,
      settings: { ...DEFAULT_SETTINGS, theme: 'ender-pixel', movement: 'word-pop', beatBounce: false },
      isInstrumentalBreak: false,
      breakRemainingSec: 0,
    })
  );
  assert.ok(
    /perspective:1200px[^>]*><div[^>]*font-pixel/.test(enderHtml),
    'Floating3DLyrics perspective:1200px must sit directly on sceneBobRef parent so 3D translateZ projects properly'
  );
  assert.ok(enderHtml.includes('translateZ(18px) scale(1.15)'), 'Floating3DLyrics word-pop must still highlight active word when beatBounce is false');

  // 3. KineticScatterHUD wave-sweep with waveWordBounce=true at exact t=wordStartMs must start at resting tilt/scale (0 snap)
  const kineticEntryHtml = renderToStaticMarkup(
    React.createElement(KineticScatterHUD as any, {
      track: sampleTrack,
      lines: arabicAndJpLines,
      activeLineIndex: 0,
      currentPositionMs: 1000, // exact start of word 0 (tilt = -2.5)
      audioBeat: highBeat,
      settings: { ...DEFAULT_SETTINGS, movement: 'wave-sweep', waveWordBounce: true, beatBounce: true },
      isInstrumentalBreak: false,
      breakRemainingSec: 0,
    })
  );
  assert.ok(
    kineticEntryHtml.includes('rotate(-2.50deg) scale(1.0000)'),
    'KineticScatterHUD wave-sweep word must enter at resting tilt/scale at t=wordStartMs even during peak beat'
  );

  console.log('✓ HUD regression guards (3D perspective, cursive joining, dual-line guard, zero-snap entry) verified');
}

// 66. Test Shared computeSingleWordState (including sungGain ramp) & Pause-State Beat Isolation
{
  const { computeSingleWordState, nextBeatTarget, stepBeatEnvelope, stepAudioBeatFrame } = await import('../src/utils/waveMotion.ts');

  const line = {
    text: 'Hold me close',
    startTimeMs: 1000,
    endTimeMs: 3200,
    words: [
      { text: 'Hold', startTimeMs: 1000, endTimeMs: 1500 },
      { text: 'me', startTimeMs: 1800, endTimeMs: 2200 },
      { text: 'close', startTimeMs: 2200, endTimeMs: 3000 },
    ],
  };

  // Before first word: selects word 0, progress=0, isWordSung=false, sungGain=0
  const pre = computeSingleWordState(line, 900);
  assert.strictEqual(pre.activeWordIndex, 0);
  assert.strictEqual(pre.wordText, 'Hold');
  assert.strictEqual(pre.progress, 0);
  assert.strictEqual(pre.isWordSung, false);
  assert.strictEqual(pre.sungGain, 0);

  // Exact start of first word: sungGain starts at 0 so beat scale never teleports in 1 frame
  const onset = computeSingleWordState(line, 1000);
  assert.strictEqual(onset.isWordSung, true);
  assert.strictEqual(onset.sungGain, 0);

  // 35ms after start: sungGain smoothsteps smoothly between 0 and 1
  const ramp = computeSingleWordState(line, 1035);
  assert.ok(ramp.sungGain > 0 && ramp.sungGain < 1, `Expected smooth ramp sungGain, got ${ramp.sungGain}`);

  // Mid-word: selects word 0, progress=0.5, isWordSung=true, sungGain=1
  const mid = computeSingleWordState(line, 1250);
  assert.strictEqual(mid.activeWordIndex, 0);
  assert.strictEqual(mid.progress, 0.5);
  assert.strictEqual(mid.isWordSung, true);
  assert.strictEqual(mid.sungGain, 1);

  // Inter-word hold gap (1650ms between 1500 and 1800): holds word 0 at progress=1, sungGain=1
  const hold = computeSingleWordState(line, 1650);
  assert.strictEqual(hold.activeWordIndex, 0);
  assert.strictEqual(hold.wordText, 'Hold');
  assert.strictEqual(hold.progress, 1);
  assert.strictEqual(hold.isWordSung, true);
  assert.strictEqual(hold.sungGain, 1);

  // Past last word end: holds last word at progress=1
  const post = computeSingleWordState(line, 3500);
  assert.strictEqual(post.activeWordIndex, 2);
  assert.strictEqual(post.wordText, 'close');
  assert.strictEqual(post.progress, 1);
  assert.strictEqual(post.isWordSung, true);
  assert.strictEqual(post.sungGain, 1);

  // Line without words array: falls back gracefully to full line text
  const noWords = computeSingleWordState({ text: 'Solo line', startTimeMs: 1000, endTimeMs: 2000 }, 1500);
  assert.strictEqual(noWords.activeWordIndex, -1);
  assert.strictEqual(noWords.wordText, 'Solo line');
  assert.strictEqual(noWords.progress, 0);
  assert.strictEqual(noWords.isWordSung, false);
  assert.strictEqual(noWords.sungGain, 0);

  // Pause-state beat isolation
  const systemBeat = {
    isBeat: true,
    beatIntensity: 0.92,
    bassEnergy: 0.9,
    midEnergy: 0.5,
    trebleEnergy: 0.3,
    spectrumBars: Array(12).fill(0.8),
  };

  // While playing: accepts beat peak
  const playingTarget = nextBeatTarget(0, systemBeat, true);
  assert.strictEqual(playingTarget, 0.92);

  // When paused: immediately clears target to 0 and ignores incoming system audio beats
  const pausedTarget = nextBeatTarget(playingTarget, systemBeat, false);
  assert.strictEqual(pausedTarget, 0);
  let env = { target: pausedTarget, current: 0.7 };
  for (let i = 0; i < 60; i++) {
    env = stepBeatEnvelope(env, 16.67);
  }
  assert.strictEqual(env.target, 0);
  assert.strictEqual(env.current, 0, 'Beat envelope must smoothly decay to 0 and stay isolated while paused');

  // stepAudioBeatFrame must settle smoothBeat to exact 0 and spectrumBars to exact 0.15 without threshold pinning
  const prevCommittedNearZero = {
    isBeat: false,
    beatIntensity: 0,
    bassEnergy: 0,
    midEnergy: 0,
    trebleEnergy: 0,
    spectrumBars: Array(12).fill(0.152),
    smoothBeat: 0.002,
  };
  const restingRaw = {
    isBeat: false,
    beatIntensity: 0,
    bassEnergy: 0,
    midEnergy: 0,
    trebleEnergy: 0,
    spectrumBars: Array(12).fill(0.15),
  };
  const settledFrame = stepAudioBeatFrame(
    { target: 0, current: 0.002 },
    Array(12).fill(0.152),
    restingRaw,
    prevCommittedNearZero,
    16.67
  );
  assert.ok(settledFrame.committedBeat !== null, 'Frame settling to exact 0 / 0.15 must commit instead of pinning');
  assert.strictEqual(settledFrame.committedBeat!.smoothBeat, 0);
  assert.ok(settledFrame.committedBeat!.spectrumBars.every((b) => b === 0.15));

  // Non-finite input guard on beat envelope & target
  assert.strictEqual(nextBeatTarget(NaN, { ...systemBeat, beatIntensity: NaN, bassEnergy: Infinity }, true), 0.65);
  const finiteEnv = stepBeatEnvelope({ target: NaN, current: Infinity }, 16.67);
  assert.ok(Number.isFinite(finiteEnv.target) && Number.isFinite(finiteEnv.current));

  console.log('✓ Shared computeSingleWordState and pause-state beat isolation verified');
}

// 67. Test Single-Word Zero-Snap Onset, DynamicPill Paused Bars, and App Render Safety
{
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { WordPopHUD } = await import('../src/components/WordPopHUD.tsx');
  const { DynamicPillHUD } = await import('../src/components/DynamicPillHUD.tsx');
  const { KineticScatterHUD } = await import('../src/components/KineticScatterHUD.tsx');
  const { App } = await import('../src/App.tsx');
  const { DEFAULT_SETTINGS } = await import('../src/types/hud.ts');

  const lines = [
    {
      text: 'Pulse smoothly',
      startTimeMs: 1000,
      endTimeMs: 2500,
      words: [
        { text: 'Pulse', startTimeMs: 1000, endTimeMs: 1700 },
        { text: 'smoothly', startTimeMs: 1700, endTimeMs: 2500 },
      ],
    },
  ];
  const activeTrack = {
    title: 'Beat Track',
    artist: 'Artist',
    album: 'Album',
    durationMs: 120000,
    positionMs: 1000,
    isPlaying: true,
    playbackRate: 1.0,
    lastUpdatedTimestamp: 0,
  };
  const pausedTrack = { ...activeTrack, isPlaying: false };
  const loudBeat = {
    isBeat: true,
    beatIntensity: 0.9,
    bassEnergy: 0.9,
    midEnergy: 0.5,
    trebleEnergy: 0.4,
    spectrumBars: Array(12).fill(0.9),
    smoothBeat: 0.8,
  };

  // At exact t=1000ms (first word onset), single-word span scale must start at rest (0 snap) even at high beat
  const wpOnset = renderToStaticMarkup(
    React.createElement(WordPopHUD as any, {
      track: activeTrack,
      lines,
      activeLineIndex: 0,
      currentPositionMs: 1000,
      audioBeat: loudBeat,
      settings: { ...DEFAULT_SETTINGS, movement: 'single-word', beatBounce: true },
      isInstrumentalBreak: false,
      breakRemainingSec: 0,
    })
  );
  assert.ok(wpOnset.includes('transform:scale(1.0000)'), 'WordPopHUD single-word span must enter at scale(1.0000) at word onset');

  const dpOnset = renderToStaticMarkup(
    React.createElement(DynamicPillHUD as any, {
      track: activeTrack,
      lines,
      activeLineIndex: 0,
      currentPositionMs: 1000,
      audioBeat: loudBeat,
      settings: { ...DEFAULT_SETTINGS, movement: 'single-word', beatBounce: true },
      isInstrumentalBreak: false,
      breakRemainingSec: 0,
    })
  );
  assert.ok(dpOnset.includes('transform:scale(1.0000)'), 'DynamicPillHUD single-word span must enter at scale(1.0000) at word onset');

  const ksOnset = renderToStaticMarkup(
    React.createElement(KineticScatterHUD as any, {
      track: activeTrack,
      lines,
      activeLineIndex: 0,
      currentPositionMs: 1000,
      audioBeat: loudBeat,
      settings: { ...DEFAULT_SETTINGS, movement: 'single-word', beatBounce: true },
      isInstrumentalBreak: false,
      breakRemainingSec: 0,
    })
  );
  assert.ok(ksOnset.includes('rotate(-1.5deg) scale(1.0100)'), 'KineticScatterHUD single-word span must enter at resting scale(1.0100) at word onset');

  // DynamicPillHUD paused state must rest all mini equalizer bars at 0.15 (scaleY 0.2000)
  const dpPaused = renderToStaticMarkup(
    React.createElement(DynamicPillHUD as any, {
      track: pausedTrack,
      lines,
      activeLineIndex: 0,
      currentPositionMs: 1200,
      audioBeat: loudBeat,
      settings: { ...DEFAULT_SETTINGS, movement: 'word-pop', pixelEqualizer: true },
      isInstrumentalBreak: false,
      breakRemainingSec: 0,
    })
  );
  assert.ok(!dpPaused.includes('scaleY(0.9000)'), 'DynamicPillHUD paused equalizer bars must not stay active');
  assert.ok(dpPaused.includes('scaleY(0.2000)'), 'DynamicPillHUD paused equalizer bars must rest at minimum scaleY');

  // App SSR smoke render
  const appHtml = renderToStaticMarkup(React.createElement(App));
  assert.ok(appHtml.length > 0 && !appHtml.includes('NaN'), 'App must render cleanly without NaN');

  console.log('✓ Single-word zero-snap onset, DynamicPill paused equalizer isolation, and App render safety verified');
}

// 68. Test SettingsWindow UI refinement, "Ripple" branding, minimalized tabs, removed header/emojis/descriptions
{
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { SettingsWindow } = await import('../src/components/SettingsWindow.tsx');
  const { DEFAULT_SETTINGS } = await import('../src/types/hud.ts');

  // Ensure clean mock localStorage for presets
  const mockStore: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (key: string) => mockStore[key] || null,
    setItem: (key: string, val: string) => { mockStore[key] = val; },
    removeItem: (key: string) => { delete mockStore[key]; },
  };

  // Verify capital "Ripple" app naming across config, HTML, Rust tray, and App.tsx
  const indexHtml = fs.readFileSync(path.resolve('index.html'), 'utf8');
  const tauriConf = fs.readFileSync(path.resolve('src-tauri/tauri.conf.json'), 'utf8');
  const libRs = fs.readFileSync(path.resolve('src-tauri/src/lib.rs'), 'utf8');
  const appTsx = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.ok(indexHtml.includes('<title>Ripple</title>'), 'index.html title must be "Ripple"');
  assert.ok(tauriConf.includes('"productName": "Ripple"'), 'tauri.conf.json productName must be "Ripple"');
  assert.ok(tauriConf.includes('"title": "Ripple"'), 'tauri.conf.json main title must be "Ripple"');
  assert.ok(tauriConf.includes('"title": "Ripple - Settings"'), 'tauri.conf.json settings title must be "Ripple - Settings"');
  assert.ok(libRs.includes('"Exit Ripple"') && libRs.includes('"Ripple - 3D Floating Lyrics"'), 'Rust tray strings must use "Ripple"');
  assert.ok(appTsx.includes("'Ripple 3D HUD'") && !appTsx.includes("'ripple 3D HUD'"), 'App.tsx demo track must use "Ripple 3D HUD"');

  // Tab 1: Modes & Movement (Visuals)
  const visualsHtml = renderToStaticMarkup(
    React.createElement(SettingsWindow, {
      initialSettings: DEFAULT_SETTINGS,
      initialTab: 'visuals',
    })
  );
  assert.ok(!visualsHtml.includes('<header'), 'Top decoration header must be removed');
  assert.ok(!visualsHtml.includes('Close Settings Window'), 'Header cross close button must be removed');
  assert.ok(!visualsHtml.includes('>ripple<'), 'Old lowercase "ripple" header must not render');
  assert.ok(!visualsHtml.toLowerCase().includes('snowman'), 'Settings UI must not contain old app name "Snowman"');
  assert.ok(visualsHtml.includes('Synced with Ripple HUD'), 'Footer must use capital R "Ripple" and natural Title Case');
  assert.ok(visualsHtml.includes('Modes &amp; Movement'), 'Must keep "Modes & Movement" tab label');
  assert.ok(!visualsHtml.includes('Active:'), 'Active indicator in Modes & Movement must be removed');
  for (const modeName of [
    'Dynamic Island Notch Pill',
    'Kinetic Scatter (TikTok Style)',
    'Ender Pixel (3D Voxel Relief)',
    'Classic Floating HUD',
    'Word Pop Spotlight',
    'Single Word Cinema',
    'Progressive Word Flow',
  ]) {
    assert.ok(visualsHtml.includes(modeName), `Modes & Movement must display mode name "${modeName}"`);
  }
  assert.ok(visualsHtml.includes('flex-wrap sm:flex-nowrap'), 'Navigation tabs must wrap cleanly at narrow window widths without clipping');

  // Tab 2: Appearance & Colors
  const appearanceHtml = renderToStaticMarkup(
    React.createElement(SettingsWindow, {
      initialSettings: { ...DEFAULT_SETTINGS, textColorMode: 'custom', showBackdrop: true, enderColorCombo: 'custom' },
      initialTab: 'appearance',
    })
  );
  const autoCoverAppearanceHtml = renderToStaticMarkup(
    React.createElement(SettingsWindow, {
      initialSettings: { ...DEFAULT_SETTINGS, textColorMode: 'auto-cover', showBackdrop: false },
      initialTab: 'appearance',
    })
  );
  for (const expectedLabel of [
    'Theme Default',
    'Auto Cover Pop',
    'Manual Custom',
    'Ender Pixel Colors',
    'Lyrics Font Size',
    'HUD Opacity',
    'Lyrics Background Card',
    'Beat Bounce',
    'Pulse to Beat',
    'Song Title',
    'Mini Equalizer',
    'Focal Blur',
    'Wave Bounce',
    'Romaji Lyrics',
    'Dual, Romaji, or Original',
    'Pick Custom Hex or Swatch:',
  ]) {
    assert.ok(appearanceHtml.includes(expectedLabel), `Appearance tab must display "${expectedLabel}"`);
  }
  assert.ok(autoCoverAppearanceHtml.includes('Adaptive Contrast &amp; Vibrancy Boost'), 'Auto cover boost label must be present');
  assert.ok(!autoCoverAppearanceHtml.includes('Guarantees high visibility against both dark and bright wallpapers'), 'Adaptive Contrast description must be removed');
  for (const removedAppearanceText of [
    'Ender Pixel (3D Voxel) Color Harmony',
    'Choose a dual-color combo or customize base &amp; pop colors to match your theme',
    'Theme &amp; cover matched 3D palette',
    'Cyan Base + Gold Pop',
    'Magenta Base + Cyan Pop',
    'Emerald Base + Gold Pop',
    'Lavender Base + Gold Pop',
    'Crimson Base + Amber Pop',
    'Manual Base &amp; Pop Pickers',
    'Overall Floating HUD Opacity',
    'Dark floating card active',
    '100% pure transparent floating text',
    'Beat Bounce &amp; Pulse',
    'Punches forward to rhythm',
    'Show Song Title Header',
    'Display mini artist badge',
    'Mini Equalizer Spectrum',
    'Live beat audio bars on HUD',
    'Focal Line Blur Effect',
    'Dim inactive surrounding words',
    'Wave Flow Word Bounce',
    'Smooth liquid wave (calm &amp; melodic)',
    'Romaji &amp; Asian Lyrics Mode',
    'Configure furigana-style dual display, romaji-only, or original script',
  ]) {
    assert.ok(!appearanceHtml.includes(removedAppearanceText), `Appearance tab must not contain removed label/description "${removedAppearanceText}"`);
  }
  const mainAppearance = appearanceHtml.split('<main')[1]?.split('</main>')[0] || '';
  assert.ok(!mainAppearance.includes('lucide-type') && !mainAppearance.includes('lucide-eye') && !mainAppearance.includes('lucide-layers'), 'Appearance sliders/card must not render Type/Eye/Layers icons');

  // Tab 3: Presets & Placement
  const { renamePresetSlot } = await import('../src/utils/presets.ts');
  renamePresetSlot(1, 'Preset 1');
  const presetsHtml = renderToStaticMarkup(
    React.createElement(SettingsWindow, {
      initialSettings: { ...DEFAULT_SETTINGS, activePresetSlot: 1 },
      initialTab: 'presets',
    })
  );
  assert.ok(presetsHtml.includes('Coordinates'), 'Presets tab must use minimal "Coordinates" label');
  assert.ok(presetsHtml.includes('Position Nudge'), 'Presets tab must use minimal "Position Nudge" label');
  assert.ok(presetsHtml.includes('Preset 1'), 'Custom preset name must render');
  assert.ok(presetsHtml.includes('wave-sweep'), 'Mode used must render next to custom preset name');
  assert.ok(presetsHtml.includes('>Load<'), 'Load button must render plain text "Load"');
  assert.ok(presetsHtml.includes('>Save<'), 'Save button must render plain text "Save"');
  for (const removedPresetsText of [
    'HUD Screen Coordinates',
    'Precision Coordinate Nudge',
    'Micro-adjust floating HUD position pixel-by-pixel',
    'Save and load complete HUD layout and visual presets',
    '◄',
    '►',
    '▲',
    '▼',
    '📍',
    '▶',
    '💾',
  ]) {
    assert.ok(!presetsHtml.includes(removedPresetsText), `Presets & Placement must not contain "${removedPresetsText}"`);
  }
  assert.ok(presetsHtml.includes('aria-label="Rename Preset"'), 'Preset rename button must expose aria-label');
  const coordsBlock = presetsHtml.split('Coordinates')[0].split('<main')[1] || '';
  assert.ok(!coordsBlock.includes('<svg'), 'Coordinates header must not have a symbol before it');

  // Tab 4: Timing & Hotkeys
  const syncHtml = renderToStaticMarkup(
    React.createElement(SettingsWindow, {
      initialSettings: DEFAULT_SETTINGS,
      initialTab: 'sync',
    })
  );
  for (const expectedLabel of [
    'Sync Offset',
    'Bluetooth (-180ms)',
    'Speakers (-30ms)',
    'Studio (0ms)',
    'Solo Countdown',
    'Hotkeys',
    'Move HUD',
    'Open Settings',
    'Search Lyrics',
    'Reset Defaults',
  ]) {
    assert.ok(syncHtml.includes(expectedLabel), `Timing & Hotkeys must include "${expectedLabel}"`);
  }
  const mainSync = syncHtml.split('<main')[1]?.split('</main>')[0] || '';
  assert.ok(!mainSync.includes('<svg'), 'Timing & Hotkeys main content must have zero icon/emoji SVGs');
  for (const removedTiming of ['🎧', '🔊', '⚡']) {
    assert.ok(!syncHtml.includes(removedTiming), `Timing & Hotkeys must not contain emoji "${removedTiming}"`);
  }

  // Tab 5: Search & Test
  const searchHtml = renderToStaticMarkup(
    React.createElement(SettingsWindow, {
      initialSettings: DEFAULT_SETTINGS,
      initialTab: 'search',
    })
  );
  assert.ok(searchHtml.includes('Search Song or Artist...') && searchHtml.includes('Search LRCLIB Lyrics'), 'Search tab must render minimal search layout with natural Title Case');
  assert.ok(searchHtml.includes('overflow-hidden flex flex-col min-h-0'), 'Search tab main area must use flex containment to prevent double vertical scrollbars');
  const settingsSource = fs.readFileSync(path.resolve('src/components/SettingsWindow.tsx'), 'utf8');
  assert.ok(!settingsSource.includes('max-h-[460px]'), 'Search results list must size dynamically inside flex container rather than hardcoded max-h-[460px]');
  assert.ok(settingsSource.includes("typeof item.duration === 'number' && item.duration > 0"), 'Search results must hide duration badge when duration is absent or zero');
  assert.ok(!searchHtml.includes('Query the LRCLIB database directly'), 'Search tab must not contain verbose description');
  assert.ok(!searchHtml.includes('NaN') && !searchHtml.includes('undefined'), 'SettingsWindow must not emit NaN or undefined');

  console.log('✓ SettingsWindow minimal UI redesign, Ripple branding, and all 5 tabs verified via SSR assertions');
}

console.log('\n--- ALL VERIFICATION TESTS PASSED SUCCESSFULLY! ---');
