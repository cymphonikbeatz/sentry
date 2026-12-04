#!/usr/bin/env python3
"""
scripts/sample_circe_tokens.py

Reproducible pixel sampling and contrast verification script for Circe UI design tokens.
Verifies both the sampled image pixels and the exact official Figma design handoff tokens.
"""

from PIL import Image
import os

FRAMES_DIR = os.path.join(os.path.dirname(__file__), '../docs/design/circe-ui-v1/frames')
FRAME_10 = os.path.join(FRAMES_DIR, '10 · Circe — System & style guide.png')
FRAME_09 = os.path.join(FRAMES_DIR, '09 · Paper theme.png')

def get_pixel_hex(im, x, y):
    p = im.getpixel((x, y))[:3]
    return '#{:02X}'.format(p[0]) + '{:02X}'.format(p[1]) + '{:02X}'.format(p[2]), p

def srgb_to_linear(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

def relative_luminance(rgb):
    r, g, b = [srgb_to_linear(v) for v in rgb]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b

def contrast_ratio(rgb1, rgb2):
    l1 = relative_luminance(rgb1)
    l2 = relative_luminance(rgb2)
    lighter = max(l1, l2)
    darker = min(l1, l2)
    return (lighter + 0.05) / (darker + 0.05)

def hex_to_rgb(hex_str):
    hex_str = hex_str.lstrip('#')
    return tuple(int(hex_str[i:i+2], 16) for i in (0, 2, 4))

def run_sampling():
    im10 = Image.open(FRAME_10)
    im9 = Image.open(FRAME_09)

    print("=== Frame 10: System & Style Guide Swatches (y = 480) ===")
    coords_frame10 = {
        "canvas (dark)": (300, 480),
        "panel (dark)": (700, 480),
        "raised (dark)": (1150, 480),
        "control (dark)": (1600, 480),
        "text primary (dark)": (2000, 480),
        "text muted (dark)": (2450, 480),
        "accent coral": (2900, 480),
    }
    for name, (x, y) in coords_frame10.items():
        hex_val, _ = get_pixel_hex(im10, x, y)
        print(f"  {name:20s}: {hex_val} at ({x}, {y})")

    print("\n=== Frame 09: Paper Theme Swatches & Surfaces ===")
    coords_frame09 = {
        "canvas (paper)": (50, 200),
        "panel (paper)": (2680, 400),
        "raised / topbar (paper)": (1440, 40),
        "floating bottom bar": (1440, 1700),
        "control row (paper)": (2400, 720),
        "accent button (paper)": (2760, 40),
    }
    for name, (x, y) in coords_frame09.items():
        hex_val, _ = get_pixel_hex(im9, x, y)
        print(f"  {name:25s}: {hex_val} at ({x}, {y})")

def run_contrast():
    print("\n=== Contrast Verification (Official Circe · Theme Tokens) ===")
    
    # Graphite Theme
    g_canvas = hex_to_rgb('#1C1B19')
    g_panel = hex_to_rgb('#282724')
    g_raised = hex_to_rgb('#34322E')
    g_control = hex_to_rgb('#403D37')
    g_text = hex_to_rgb('#F4F0E8')
    g_muted = hex_to_rgb('#B4AFA5')
    g_quiet = hex_to_rgb('#8F8A80')
    g_accent = hex_to_rgb('#FF6A3D')
    g_on_accent = hex_to_rgb('#211B17')

    print("\n--- GRAPHITE (Dark) ---")
    pairs_graphite = [
        ("Text on Panel", g_text, g_panel, 4.5),
        ("Text on Raised", g_text, g_raised, 4.5),
        ("Text on Control", g_text, g_control, 4.5),
        ("Muted on Panel", g_muted, g_panel, 4.5),
        ("Muted on Raised", g_muted, g_raised, 4.5),
        ("Muted on Control", g_muted, g_control, 4.5),
        ("Quiet on Panel", g_quiet, g_panel, 4.5),
        ("Accent on Panel (UI)", g_accent, g_panel, 3.0),
        ("onAccent (#211B17) on Accent Button", g_on_accent, g_accent, 4.5),
        ("White (#FFFFFF) on Accent Button", hex_to_rgb('#FFFFFF'), g_accent, 4.5),
    ]
    for label, fg, bg, req in pairs_graphite:
        cr = contrast_ratio(fg, bg)
        status = "PASS" if cr >= req else f"FAIL (< {req}:1)"
        print(f"  {label:38s}: {cr:5.2f}:1 -> {status}")

    # Paper Theme
    p_canvas = hex_to_rgb('#E7E4DE')
    p_panel = hex_to_rgb('#F9F7F2')
    p_raised = hex_to_rgb('#EFEBE4')
    p_control = hex_to_rgb('#E4DFD6')
    p_text = hex_to_rgb('#24221E')
    p_muted = hex_to_rgb('#6C675E')
    p_quiet = hex_to_rgb('#746E64')
    p_accent = hex_to_rgb('#FF6A3D')
    p_on_accent = hex_to_rgb('#211B17')

    print("\n--- PAPER (Light) ---")
    pairs_paper = [
        ("Text on Panel", p_text, p_panel, 4.5),
        ("Text on Raised", p_text, p_raised, 4.5),
        ("Text on Control", p_text, p_control, 4.5),
        ("Muted on Panel", p_muted, p_panel, 4.5),
        ("Muted on Raised", p_muted, p_raised, 4.5),
        ("Muted on Control", p_muted, p_control, 4.5),
        ("Quiet on Panel", p_quiet, p_panel, 4.5),
        ("Accent on Panel (UI)", p_accent, p_panel, 3.0),
        ("onAccent (#211B17) on Accent Button", p_on_accent, p_accent, 4.5),
    ]
    for label, fg, bg, req in pairs_paper:
        cr = contrast_ratio(fg, bg)
        status = "PASS" if cr >= req else f"FAIL (< {req}:1)"
        print(f"  {label:38s}: {cr:5.2f}:1 -> {status}")

if __name__ == '__main__':
    run_sampling()
    run_contrast()
