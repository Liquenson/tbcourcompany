"""Create a deterministic, alpha-preserving watermark overlay for media tools."""
import argparse
from pathlib import Path

from PIL import Image

from watermark import load_policy, overlay, resolve_font


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--width', type=int)
    parser.add_argument('--height', type=int)
    parser.add_argument('--background')
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    policy = load_policy()
    resolve_font(policy)
    background = Image.open(args.background).convert('RGB') if args.background else None
    width = background.width if background else args.width
    height = background.height if background else args.height
    if not width or not height:
        parser.error('specify --background or both --width and --height')
    layer = overlay(width, height, policy['text'], background=background)
    output = Path(args.output)
    if output.is_symlink() or output.exists():
        raise SystemExit('refusing existing or symbolic-link output')
    with output.open('xb') as handle:
        layer.save(handle, format='PNG', optimize=True)


if __name__ == '__main__':
    main()
