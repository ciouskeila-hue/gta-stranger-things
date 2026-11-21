#!/usr/bin/env python3
"""Synthesize 3A procedural sound effects and 80s Stranger Things theme for Godot."""

import os
import wave
import struct
import numpy as np
from pathlib import Path

SR = 44100  # Sample rate

def write_wav(path: Path, samples: np.ndarray, loop: bool = False):
    """Write mono or stereo 16-bit PCM WAV."""
    path.parent.mkdir(parents=True, exist_ok=True)
    # Normalize with headroom
    peak = np.max(np.abs(samples))
    if peak > 0:
        samples = samples / peak * 0.95
    # Clip to -1.0 .. 1.0
    samples = np.clip(samples, -1.0, 1.0)
    int_samples = (samples * 32767.0).astype(np.int16)
    
    with wave.open(str(path), 'wb') as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(SR)
        wav.writeframes(int_samples.tobytes())
    print(f"Generated {path.name} ({len(samples)/SR:.2f}s)")

def make_revolver():
    dur = 0.65
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    # 1. Transient click
    trans = np.random.uniform(-1, 1, len(t)) * np.exp(-t * 220)
    # 2. Explosive blast (filtered noise)
    noise = np.random.uniform(-1, 1, len(t))
    blast = noise * np.exp(-t * 18)
    # 3. Low-end punch
    f_env = 160.0 * np.exp(-t * 15) + 40.0
    phase = 2 * np.pi * np.cumsum(f_env) / SR
    punch = np.sin(phase) * np.exp(-t * 10) * 1.5
    # 4. Tail
    tail = np.random.uniform(-1, 1, len(t)) * np.exp(-t * 4.5) * 0.25
    return trans * 0.8 + blast * 0.9 + punch + tail

def make_shotgun():
    dur = 1.1
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    # Heavy low punch
    f_env = 110.0 * np.exp(-t * 8) + 28.0
    phase = 2 * np.pi * np.cumsum(f_env) / SR
    thump = np.sin(phase) * np.exp(-t * 6) * 2.2
    # Massive blast
    blast = np.random.uniform(-1, 1, len(t)) * np.exp(-t * 9) * 1.6
    # Tail reverb
    reverb = np.random.uniform(-1, 1, len(t)) * np.exp(-t * 3.2) * 0.4
    # Mechanical shell clink after 0.5s
    pump_t = t - 0.5
    pump = np.where(pump_t > 0, np.sin(2 * np.pi * 1400 * pump_t) * np.exp(-pump_t * 60) * 0.3, 0)
    return thump + blast + reverb + pump

def make_rifle():
    dur = 0.9
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    # High-velocity sonic crack
    crack = np.random.uniform(-1, 1, len(t)) * np.exp(-t * 45) * 1.8
    # Body punch
    punch = np.sin(2 * np.pi * (180 * np.exp(-t * 20) + 50) * t) * np.exp(-t * 8) * 1.3
    # Rolling echo
    echo = np.random.uniform(-1, 1, len(t)) * np.exp(-t * 3.8) * 0.35
    return crack + punch + echo

def make_empty_click():
    dur = 0.08
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    click = np.sin(2 * np.pi * 2800 * t) * np.exp(-t * 90)
    body = np.sin(2 * np.pi * 950 * t) * np.exp(-t * 70)
    return click * 0.7 + body * 0.4

def make_reload():
    dur = 0.8
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    # Click 1: open / release
    c1 = np.sin(2 * np.pi * 1800 * t) * np.exp(-t * 50)
    # Slide: brass scrape
    t2 = t - 0.25
    c2 = np.where(t2 > 0, np.random.uniform(-1, 1, len(t)) * np.exp(-t2 * 25) * 0.4, 0)
    # Click 2: snap shut
    t3 = t - 0.55
    c3 = np.where(t3 > 0, (np.sin(2 * np.pi * 2200 * t3) + 0.5 * np.sin(2 * np.pi * 800 * t3)) * np.exp(-t3 * 40), 0)
    return c1 * 0.6 + c2 + c3 * 0.8

def make_footstep(concrete=True, var=1):
    dur = 0.22
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    if concrete:
        f_heel = 220.0 + var * 15.0
        heel = np.sin(2 * np.pi * f_heel * t) * np.exp(-t * 40) * 0.8
        click = np.random.uniform(-1, 1, len(t)) * np.exp(-t * 60) * 0.5
        return heel + click
    else:
        # Grass / dirt: softer, lower frequency, rustle
        f_soft = 120.0 + var * 10.0
        thud = np.sin(2 * np.pi * f_soft * t) * np.exp(-t * 28) * 0.6
        rustle = np.random.uniform(-1, 1, len(t)) * np.exp(-t * 22) * 0.35
        return thud + rustle

def make_engine_loop():
    dur = 2.0  # 2 second seamless loop
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    # V8 cylinder firing frequency at ~750 RPM = 50 Hz fundamental
    f0 = 50.0
    sig = (
        0.5 * np.sin(2 * np.pi * f0 * t) +
        0.35 * np.sin(2 * np.pi * (f0 * 2) * t) +
        0.25 * np.sin(2 * np.pi * (f0 * 3) * t) +
        0.18 * np.sin(2 * np.pi * (f0 * 4) * t) +
        0.12 * np.sin(2 * np.pi * (f0 * 6) * t)
    )
    # Add subtle cylinder rumble texture
    noise = np.random.uniform(-0.15, 0.15, len(t))
    sig = sig + noise
    # Crossfade ends for seamless loop
    fade = int(SR * 0.05)
    sig[:fade] *= np.linspace(0, 1, fade)
    sig[-fade:] *= np.linspace(1, 0, fade)
    return sig

def make_car_screech():
    dur = 0.7
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freq = 1100 + 400 * np.sin(2 * np.pi * 35 * t)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    friction = np.sin(phase) * (np.random.uniform(0.7, 1.3, len(t)))
    env = np.sin(np.pi * t / dur) ** 0.6
    return friction * env * 0.75

def make_monster_roar():
    dur = 1.3
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    # FM synthesis for guttural demonic growl
    f_carrier = 320.0 * np.exp(-t * 2.5) + 65.0
    f_mod = 45.0
    mod = np.sin(2 * np.pi * f_mod * t) * 8.0
    carrier_phase = 2 * np.pi * np.cumsum(f_carrier) / SR
    growl = np.sin(carrier_phase + mod)
    # Add aggressive raspy distortion
    growl = np.tanh(growl * 2.2)
    # Envelope
    env = np.minimum(t * 12.0, 1.0) * np.exp(-t * 1.8)
    return growl * env

def make_stranger_synth():
    """80s Stranger Things Arpeggio Theme: C3-E3-G3-B3-C4-B3-G3-E3 loop."""
    bpm = 84.0
    beat_dur = 60.0 / bpm
    sixteenth = beat_dur / 4.0  # ~0.1785s per note
    notes = [
        130.81,  # C3
        164.81,  # E3
        196.00,  # G3
        246.94,  # B3
        261.63,  # C4
        246.94,  # B3
        196.00,  # G3
        164.81,  # E3
    ]
    # 2 bars = 16 notes = 8 notes repeated twice
    total_notes = notes * 2
    total_dur = len(total_notes) * sixteenth
    t_full = np.linspace(0, total_dur, int(SR * total_dur), endpoint=False)
    output = np.zeros_like(t_full)
    
    # Generate each note
    for i, freq in enumerate(total_notes):
        idx_start = int(i * sixteenth * SR)
        idx_end = int((i + 1) * sixteenth * SR)
        n_samples = idx_end - idx_start
        t_note = np.linspace(0, sixteenth, n_samples, endpoint=False)
        # Classic 80s analog Sawtooth + Sub-oscillator
        saw = 2.0 * (t_note * freq - np.floor(t_note * freq + 0.5))
        sub = np.sin(2 * np.pi * (freq / 2.0) * t_note)
        # Filter pluck envelope
        filt_env = np.exp(-t_note * 8.0)
        note_sig = (saw * 0.6 + sub * 0.4) * (0.3 + 0.7 * filt_env)
        output[idx_start:idx_end] += note_sig
    
    # Add atmospheric low sub-drone (C2 = 65.41 Hz)
    drone = np.sin(2 * np.pi * 65.41 * t_full) * 0.28
    output = output * 0.65 + drone
    return output

def main():
    out_dir = Path("godot/assets/audio")
    out_dir.mkdir(parents=True, exist_ok=True)
    
    write_wav(out_dir / "gun_revolver.wav", make_revolver())
    write_wav(out_dir / "gun_shotgun.wav", make_shotgun())
    write_wav(out_dir / "gun_rifle.wav", make_rifle())
    write_wav(out_dir / "gun_empty.wav", make_empty_click())
    write_wav(out_dir / "gun_reload.wav", make_reload())
    
    write_wav(out_dir / "footstep_pavement_1.wav", make_footstep(concrete=True, var=0))
    write_wav(out_dir / "footstep_pavement_2.wav", make_footstep(concrete=True, var=1))
    write_wav(out_dir / "footstep_grass_1.wav", make_footstep(concrete=False, var=0))
    write_wav(out_dir / "footstep_grass_2.wav", make_footstep(concrete=False, var=1))
    
    write_wav(out_dir / "car_engine_loop.wav", make_engine_loop(), loop=True)
    write_wav(out_dir / "car_screech.wav", make_car_screech())
    write_wav(out_dir / "creature_roar.wav", make_monster_roar())
    write_wav(out_dir / "stranger_theme_synth.wav", make_stranger_synth(), loop=True)
    print("\n[SUCCESS] All 3A sound effects generated in godot/assets/audio!")

if __name__ == "__main__":
    main()
