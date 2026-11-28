"""Synthesised split-flap clacks, so the Pi needs no sample files."""

import random

import numpy as np
import pygame

RATE = 44100


def _clack(rng):
    n = int(RATE * rng.uniform(0.018, 0.032))
    t = np.arange(n) / RATE
    noise = rng.standard_normal(n)
    # Crude high-pass: plastic flap snap is mostly upper-mid frequencies.
    snap = noise - np.concatenate(([0], noise[:-1])) * 0.85
    snap *= np.exp(-t * rng.uniform(180, 260))
    thump = np.sin(2 * np.pi * rng.uniform(140, 220) * t) * np.exp(-t * 120) * 0.6
    wave = snap * 0.5 + thump
    wave /= np.max(np.abs(wave))
    return wave


class FlapSound:
    def __init__(self, voices=24, variants=10, volume=0.6):
        self.enabled = False
        try:
            pygame.mixer.pre_init(RATE, -16, 2, 256)
            pygame.mixer.init()
            pygame.mixer.set_num_channels(voices)
        except pygame.error:
            return
        rng = np.random.default_rng(7)
        self.sounds = []
        for _ in range(variants):
            mono = (_clack(rng) * 32767 * volume).astype(np.int16)
            self.sounds.append(pygame.sndarray.make_sound(np.column_stack([mono, mono])))
        self.enabled = True

    def play(self, flips):
        """flips: list of column fractions (0 = left, 1 = right) for flaps that dropped this frame."""
        if not self.enabled or not flips:
            return
        # A real board is a wash of overlapping clicks; cap voices per frame, scale loudness with activity.
        for pan in random.sample(flips, min(len(flips), 3)):
            ch = pygame.mixer.find_channel()
            if ch is None:
                return
            gain = min(1.0, 0.35 + len(flips) / 40)
            ch.set_volume(gain * (1 - pan * 0.7), gain * (0.3 + pan * 0.7))
            ch.play(random.choice(self.sounds))
