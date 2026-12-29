use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use rustfft::{num_complex::Complex, FftPlanner};
use serde::{Deserialize, Serialize};
use std::sync::{
    atomic::{AtomicBool, AtomicU64, Ordering},
    Arc, Mutex,
};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioBeatData {
    #[serde(rename = "isBeat")]
    pub is_beat: bool,
    #[serde(rename = "beatIntensity")]
    pub beat_intensity: f32,
    #[serde(rename = "bassEnergy")]
    pub bass_energy: f32,
    #[serde(rename = "midEnergy")]
    pub mid_energy: f32,
    #[serde(rename = "trebleEnergy")]
    pub treble_energy: f32,
    #[serde(rename = "spectrumBars")]
    pub spectrum_bars: Vec<f32>,
}

pub fn push_sliding_samples(buf: &mut Vec<f32>, mono_samples: &[f32], max_cap: usize) {
    if mono_samples.is_empty() || max_cap == 0 {
        return;
    }
    if buf.len() + mono_samples.len() > max_cap {
        let keep = max_cap.saturating_sub(mono_samples.len());
        if keep > 0 && buf.len() > keep {
            let start = buf.len() - keep;
            buf.copy_within(start.., 0);
            buf.truncate(keep);
        } else if keep == 0 {
            buf.clear();
        }
    }
    let slice = if mono_samples.len() > max_cap {
        &mono_samples[mono_samples.len() - max_cap..]
    } else {
        mono_samples
    };
    buf.extend_from_slice(slice);
}

pub fn step_beat_detector(
    has_real_audio: bool,
    bass: f32,
    rolling_bass_avg: &mut f32,
    prev_beat_intensity: &mut f32,
    ticks_since_last_beat: &mut u32,
) -> bool {
    let safe_bass = if bass.is_finite() { bass } else { 0.0 };
    if !rolling_bass_avg.is_finite() {
        *rolling_bass_avg = 0.06;
    }
    if !prev_beat_intensity.is_finite() {
        *prev_beat_intensity = 0.0;
    }

    let is_beat = has_real_audio
        && *ticks_since_last_beat >= 4
        && safe_bass > (*rolling_bass_avg * 1.35)
        && safe_bass > 0.07;

    if is_beat {
        *ticks_since_last_beat = 0;
        *prev_beat_intensity = safe_bass;
    } else {
        *ticks_since_last_beat = ticks_since_last_beat.saturating_add(1);
        *prev_beat_intensity *= 0.78;
        if *prev_beat_intensity < 0.02 {
            *prev_beat_intensity = 0.0;
        }
    }

    *rolling_bass_avg = *rolling_bass_avg * 0.9 + safe_bass * 0.1;
    is_beat
}

pub fn extract_fft_bands_and_bars(
    buffer: &[Complex<f32>],
    fft_size: usize,
) -> (f32, f32, f32, Vec<f32>) {
    let mut bass = 0.0f32;
    let mut mid = 0.0f32;
    let mut treble = 0.0f32;
    let mut bars = vec![0.0f32; 12];
    let half = fft_size / 2;
    if half == 0 || fft_size == 0 {
        return (0.0, 0.0, 0.0, bars);
    }

    // Skip DC bin i == 0 completely so DAC DC offset never pollutes mid energy or bars[0].
    for (i, c) in buffer.iter().enumerate().take(half).skip(1) {
        let mag = (c.re.powi(2) + c.im.powi(2)).sqrt() / (fft_size as f32);
        if !mag.is_finite() {
            continue;
        }
        match i {
            1..=7 => bass += mag,
            8..=31 => mid += mag,
            32..=95 => treble += mag,
            _ => {}
        }

        let bar_idx = (i * 12) / half;
        if let Some(bar) = bars.get_mut(bar_idx) {
            *bar = bar.max((mag * 3.5).clamp(0.0, 1.0));
        }
    }

    bass = if bass.is_finite() { (bass * 1.5).clamp(0.0, 1.0) } else { 0.0 };
    mid = if mid.is_finite() { (mid * 1.2).clamp(0.0, 1.0) } else { 0.0 };
    treble = if treble.is_finite() { (treble * 0.9).clamp(0.0, 1.0) } else { 0.0 };

    (bass, mid, treble, bars)
}

pub struct AudioEngine {
    running: Arc<AtomicBool>,
}

impl Default for AudioEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl AudioEngine {
    pub fn new() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn start(&self, app_handle: AppHandle) {
        if self.running.swap(true, Ordering::SeqCst) {
            return;
        }

        let is_running = self.running.clone();
        let sample_buffer = Arc::new(Mutex::new(Vec::<f32>::with_capacity(2048)));
        let sample_buffer_capture = sample_buffer.clone();
        let packet_seq = Arc::new(AtomicU64::new(0));
        let packet_seq_capture = packet_seq.clone();

        // Spawn WASAPI loopback audio capture thread with automatic reconnection resilience
        thread::spawn(move || {
            while is_running.load(Ordering::Relaxed) {
                let host = cpal::default_host();
                if let Some(device) = host.default_output_device()
                    && let Ok(config) = device.default_output_config()
                {
                    let err_fn = |err| eprintln!("WASAPI audio stream error: {}", err);
                    let sample_buffer_inner = sample_buffer_capture.clone();
                    let seq_inner = packet_seq_capture.clone();
                    let channels = config.channels() as usize;

                    let stream = match config.sample_format() {
                        cpal::SampleFormat::F32 => {
                            let buf_clone = sample_buffer_inner.clone();
                            let seq_clone = seq_inner.clone();
                            device.build_input_stream(
                                &config.into(),
                                move |data: &[f32], _: &_| {
                                    if channels == 0 || data.is_empty() {
                                        return;
                                    }
                                    let mono_samples: Vec<f32> = data
                                        .chunks_exact(channels)
                                        .map(|chunk| {
                                            chunk
                                                .iter()
                                                .map(|&s| if s.is_finite() { s } else { 0.0 })
                                                .sum::<f32>()
                                                / channels as f32
                                        })
                                        .collect();
                                    if mono_samples.is_empty() {
                                        return;
                                    }
                                    if let Ok(mut buf) = buf_clone.lock() {
                                        push_sliding_samples(&mut buf, &mono_samples, 2048);
                                        seq_clone.fetch_add(1, Ordering::Relaxed);
                                    }
                                },
                                err_fn,
                                None,
                            )
                        }
                        cpal::SampleFormat::I16 => {
                            let buf_clone = sample_buffer_inner.clone();
                            let seq_clone = seq_inner.clone();
                            device.build_input_stream(
                                &config.into(),
                                move |data: &[i16], _: &_| {
                                    if channels == 0 || data.is_empty() {
                                        return;
                                    }
                                    let mono_samples: Vec<f32> = data
                                        .chunks_exact(channels)
                                        .map(|chunk| {
                                            chunk.iter().map(|&s| s as f32 / 32768.0).sum::<f32>()
                                                / channels as f32
                                        })
                                        .collect();
                                    if mono_samples.is_empty() {
                                        return;
                                    }
                                    if let Ok(mut buf) = buf_clone.lock() {
                                        push_sliding_samples(&mut buf, &mono_samples, 2048);
                                        seq_clone.fetch_add(1, Ordering::Relaxed);
                                    }
                                },
                                err_fn,
                                None,
                            )
                        }
                        _ => Err(cpal::BuildStreamError::DeviceNotAvailable),
                    };

                    if let Ok(stream) = stream {
                        let _ = stream.play();
                        while is_running.load(Ordering::Relaxed) {
                            thread::sleep(Duration::from_millis(100));
                        }
                        break;
                    }
                }
                thread::sleep(Duration::from_millis(1000));
            }
        });

        // Spawn FFT & Beat Analysis thread (30 Hz)
        let is_running_fft = self.running.clone();
        let packet_seq_fft = packet_seq;
        thread::spawn(move || {
            const FFT_SIZE: usize = 512;
            let mut planner = FftPlanner::new();
            let fft = planner.plan_fft_forward(FFT_SIZE);

            let mut rolling_bass_avg = 0.06f32;
            let mut prev_beat_intensity = 0.0f32;
            let mut ticks_since_last_beat = 10u32;
            let mut last_seq = 0u64;
            let mut stale_ticks = 0u32;
            let mut buffer = vec![Complex { re: 0.0f32, im: 0.0f32 }; FFT_SIZE];
            let mut raw_samples = vec![0.0f32; FFT_SIZE];

            while is_running_fft.load(Ordering::Relaxed) {
                let cur_seq = packet_seq_fft.load(Ordering::Relaxed);
                if cur_seq != last_seq {
                    last_seq = cur_seq;
                    stale_ticks = 0;
                } else {
                    stale_ticks = stale_ticks.saturating_add(1);
                }

                // Keep a sliding window of the latest FFT_SIZE samples so WASAPI packet
                // boundaries never cause single-frame ambient dropouts mid-playback.
                let has_real_audio = if let Ok(mut buf) = sample_buffer.lock() {
                    if stale_ticks < 6 && buf.len() >= FFT_SIZE {
                        let start = buf.len() - FFT_SIZE;
                        raw_samples.copy_from_slice(&buf[start..]);
                        if buf.len() > FFT_SIZE {
                            buf.copy_within(start.., 0);
                            buf.truncate(FFT_SIZE);
                        }
                        true
                    } else {
                        if stale_ticks >= 6 {
                            buf.clear();
                        }
                        false
                    }
                } else {
                    false
                };

                for (i, item) in buffer.iter_mut().enumerate() {
                    let window = 0.5 * (1.0 - (2.0 * std::f32::consts::PI * i as f32 / (FFT_SIZE as f32 - 1.0)).cos());
                    if has_real_audio {
                        item.re = raw_samples[i] * window;
                    } else {
                        // Ambient subtle wave if paused
                        let t = (i as f32) / (FFT_SIZE as f32);
                        item.re = (t * std::f32::consts::TAU * 3.0).sin() * 0.05 * window;
                    }
                    item.im = 0.0;
                }

                fft.process(&mut buffer);

                // Energy band extraction (skipping DC bin 0)
                let (bass, mid, treble, bars) = extract_fft_bands_and_bars(&buffer, FFT_SIZE);

                let is_beat = step_beat_detector(
                    has_real_audio,
                    bass,
                    &mut rolling_bass_avg,
                    &mut prev_beat_intensity,
                    &mut ticks_since_last_beat,
                );

                let beat_payload = AudioBeatData {
                    is_beat,
                    beat_intensity: prev_beat_intensity,
                    bass_energy: bass,
                    mid_energy: mid,
                    treble_energy: treble,
                    spectrum_bars: bars,
                };

                let _ = app_handle.emit_to("main", "audio-beat", beat_payload);
                thread::sleep(Duration::from_millis(33)); // ~30 FPS beat update
            }
        });
    }

    pub fn stop(&self) {
        self.running.store(false, Ordering::SeqCst);
    }
}
