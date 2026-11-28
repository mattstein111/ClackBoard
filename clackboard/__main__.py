"""ClackBoard: python -m clackboard [--demo] [--windowed] [--screenshot out.png --at MS]"""

import argparse
import itertools
import os
import sys

import pygame

from .board import Board
from .chars import layout
from .sound import FlapSound

DEMO = [
    "HELLO PAUL",
    "{red}{orange}{yellow}{green}{blue}{violet}\nCLACKBOARD\n{violet}{blue}{green}{yellow}{orange}{red}",
    "COLLINGWOOD 4°C\nLIGHT SNOW",
    "THE BEST WAY TO PREDICT THE FUTURE IS TO INVENT IT",
]


def main():
    ap = argparse.ArgumentParser(prog="clackboard")
    ap.add_argument("--size", default="1920x1080")
    ap.add_argument("--windowed", action="store_true")
    ap.add_argument("--demo", action="store_true", help="cycle sample messages")
    ap.add_argument("--message", help="show this message at start")
    ap.add_argument("--hold", type=int, default=8000, help="demo ms per message once settled")
    ap.add_argument("--screenshot", help="render headless and save frames here (use {t} for time)")
    ap.add_argument("--at", default="6000", help="comma-separated ms timestamps for --screenshot")
    ap.add_argument("--mute", action="store_true")
    args = ap.parse_args()

    if args.screenshot:
        os.environ["SDL_VIDEODRIVER"] = "dummy"
        os.environ["SDL_AUDIODRIVER"] = "dummy"
    pygame.init()
    size = tuple(int(v) for v in args.size.split("x"))
    flags = 0 if (args.windowed or args.screenshot) else pygame.FULLSCREEN
    screen = pygame.display.set_mode(size, flags)
    pygame.display.set_caption("ClackBoard")
    pygame.mouse.set_visible(False)

    board = Board(size)
    sound = None if (args.mute or args.screenshot) else FlapSound()

    bridge = None
    host = os.environ.get("CLACKBOARD_MQTT_HOST")
    if host and not args.screenshot:
        from .mqtt import Bridge
        bridge = Bridge(host, int(os.environ.get("CLACKBOARD_MQTT_PORT", 1883)),
                        os.environ.get("CLACKBOARD_MQTT_USER"), os.environ.get("CLACKBOARD_MQTT_PASS"),
                        os.environ.get("CLACKBOARD_MQTT_PREFIX", "clackboard"))

    demo = itertools.cycle(DEMO) if args.demo else None
    first = args.message or (next(demo) if demo else None)
    shots = sorted(int(v) for v in args.at.split(",")) if args.screenshot else []

    clock = pygame.time.Clock()
    now = 0 if args.screenshot else pygame.time.get_ticks()
    if first:
        board.set(layout(first), now + 500)
    settled_at = None
    running = True
    while running:
        if args.screenshot:
            now += 1000 // 60
        else:
            now = pygame.time.get_ticks()
        for ev in pygame.event.get():
            if ev.type == pygame.QUIT or (ev.type == pygame.KEYDOWN and ev.key in (pygame.K_ESCAPE, pygame.K_q)):
                running = False
        if bridge:
            while not bridge.inbox.empty():
                codes, text = bridge.inbox.get()
                board.set(codes, now)
                bridge.publish_state(text, codes)
        if demo and not board.busy():
            settled_at = settled_at or now
            if now - settled_at > args.hold:
                board.set(layout(next(demo)), now)
                settled_at = None

        landed = board.update(now)
        if sound:
            sound.play(landed)
        if board.draw(screen) or args.screenshot:
            pygame.display.flip()

        while shots and now >= shots[0]:
            path = args.screenshot.replace("{t}", f"{shots[0]:05d}")
            pygame.image.save(screen, path)
            print(path)
            shots.pop(0)
        if args.screenshot and not shots:
            running = False
        if not args.screenshot:
            clock.tick(60 if board.busy() else 20)

    if bridge:
        bridge.close()
    pygame.quit()
    return 0


if __name__ == "__main__":
    sys.exit(main())
