/**
 * High-precision monotonic clock with anti-glitch drift compensation.
 * Guarantees smooth, forward-only playback without oscillation or line jitter.
 */
export class PlaybackClock {
  private anchorPositionMs: number = 0;
  private anchorTimeMs: number = performance.now();
  private playbackRate: number = 1.0;
  private isPlaying: boolean = false;

  /**
   * Unconditionally resets the clock anchor to an exact position.
   * Essential on track changes or manual seeks to eliminate stale position hold.
   */
  public reset(positionMs: number, isPlaying: boolean, playbackRate: number = 1.0) {
    this.anchorPositionMs = positionMs;
    this.anchorTimeMs = performance.now();
    this.isPlaying = isPlaying;
    this.playbackRate = Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1.0;
  }

  public sync(reportedPositionMs: number, isPlaying: boolean, playbackRate: number = 1.0, forceReset: boolean = false) {
    const safeRate = Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1.0;

    if (forceReset) {
      this.reset(reportedPositionMs, isPlaying, safeRate);
      return;
    }

    const now = performance.now();
    const currentEst = this.getCurrentPosition();
    const diff = reportedPositionMs - currentEst;

    // Instant resync on play/pause transition to avoid stale extrapolation or lag
    if (this.isPlaying !== isPlaying) {
      this.isPlaying = isPlaying;
      this.playbackRate = safeRate;
      this.anchorPositionMs = reportedPositionMs;
      this.anchorTimeMs = now;
      return;
    }

    this.isPlaying = isPlaying;

    // If playback stopped or paused, freeze at reported position
    if (!isPlaying) {
      this.anchorPositionMs = reportedPositionMs;
      this.anchorTimeMs = now;
      this.playbackRate = safeRate;
      return;
    }

    // Direct manual seek or track boundary jump (> 850ms): re-anchor immediately.
    // Tolerates transient SMTC timeline jitter up to 850ms without rewinding or snapping words.
    if (Math.abs(diff) > 850) {
      this.anchorPositionMs = reportedPositionMs;
      this.anchorTimeMs = now;
      this.playbackRate = safeRate;
      return;
    }

    // Lock deadband: within +/-24ms, maintain nominal playback rate without oscillatory hunting
    // from single-frame (16.6ms) and WinRT IPC latency jitter.
    if (Math.abs(diff) <= 24) {
      this.anchorPositionMs = currentEst;
      this.anchorTimeMs = now;
      this.playbackRate = safeRate;
      return;
    }

    // Continuous PLL Slew Band (24ms < |diff| <= 850ms):
    // Smooth monotonic proportional rate slewing closing phase error cleanly without anchor jumps or rate discontinuities.
    this.anchorPositionMs = currentEst;
    this.anchorTimeMs = now;
    const adjustment = Math.max(-0.14, Math.min(0.14, diff / 2500));
    this.playbackRate = safeRate * (1.0 + adjustment);
  }

  public getCurrentPosition(): number {
    if (!this.isPlaying) {
      return Math.max(0, this.anchorPositionMs);
    }
    const elapsed = performance.now() - this.anchorTimeMs;
    return Math.max(0, this.anchorPositionMs + (elapsed * this.playbackRate));
  }
}
