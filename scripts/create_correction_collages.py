import os
from PIL import Image, ImageDraw, ImageFont

ARTIFACT_DIR = '/Users/macbookpro/.gemini/antigravity-ide/brain/332d0c3f-ca13-4d0a-bf7d-f765510a4112'

effects = [
    ('ascii', 'ASCII Art'),
    ('binary_code', 'Binary Code'),
    ('hex_dump', 'Hex Dump'),
    ('braille', 'Braille'),
    ('emoji', 'Emoji Mosaic'),
    ('morse_code', 'Morse Code'),
    ('matrix_rain', 'Matrix Rain'),
    ('typewriter', 'Typewriter'),
]

# Create comparison collage for each effect:
# Left: Zoomed-out full image reconstruction (drawBackground=false)
# Right: Zoomed-in glyph detail crop (3.5x zoom)

for eff_id, eff_name in effects:
    out_path = os.path.join(ARTIFACT_DIR, f'phase5_corrected_{eff_id}_zoomout.png')
    in_path = os.path.join(ARTIFACT_DIR, f'phase5_corrected_{eff_id}_zoomin.png')
    
    if not (os.path.exists(out_path) and os.path.exists(in_path)):
        print(f"Skipping {eff_id}: files not found")
        continue

    img_out = Image.open(out_path)
    img_in = Image.open(in_path)

    # Crop the canvas view area from the full window screenshots
    # The canvas in Sentry sits between sidebar (left 260px) and layers/settings (right ~600px), topbar (44px)
    # Or we can include the full UI or crop the central canvas
    # Let's inspect image dimensions:
    W, H = img_out.size

    # Combine side-by-side with banner headers
    banner_h = 60
    collage_w = W * 2 + 20
    collage_h = H + banner_h

    collage = Image.new('RGB', (collage_w, collage_h), (11, 16, 23)) # dark theme #0b1017
    draw = ImageDraw.Draw(collage)

    # Draw banners
    title_left = f"{eff_name} • Zoomed-Out Full Reconstruction (drawBackground=OFF, preserveColors=ON)"
    title_right = f"{eff_name} • Zoomed-In Glyph-Level Detail (3.5x Zoom Crop)"

    # Paste images
    collage.paste(img_out, (0, banner_h))
    collage.paste(img_in, (W + 20, banner_h))

    # Text headers
    try:
        font = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 20)
    except:
        font = ImageFont.load_default()

    draw.text((24, 18), title_left, fill=(240, 246, 252), font=font)
    draw.text((W + 44, 18), title_right, fill=(56, 189, 248), font=font)

    collage_filename = f'phase5_corrected_{eff_id}_collage.png'
    collage_save_path = os.path.join(ARTIFACT_DIR, collage_filename)
    collage.save(collage_save_path, 'PNG', optimize=True)
    print(f"Generated collage: {collage_filename} ({collage_w}x{collage_h})")

# Also create the 10-cell horizontal gradient strip collage:
# ASCII, Braille, Emoji, Typewriter 100%, Typewriter 50%
grad_files = [
    ('gradient_10cell_ascii.png', 'Bug 3a Verification: ASCII 10-Cell Gradient Strip (Visibly Distinct Ramp Shapes)'),
    ('gradient_10cell_braille.png', 'Bug 3b Verification: Braille 10-Cell Gradient Strip (Varying 2x4 Dot Bitmasks)'),
    ('gradient_10cell_emoji.png', 'Bug 3c Verification: Emoji 10-Cell Gradient Strip (Strictly Monotonic Mapping)'),
    ('gradient_10cell_typewriter_100pct.png', 'Bug 3d Verification: Typewriter at progress=1.0 (Full ASCII Coverage)'),
    ('gradient_10cell_typewriter_50pct.png', 'Bug 3d Verification: Typewriter at progress=0.5 (Progressive Reveal + Cursor)'),
]

# Stack gradient strips vertically
grad_imgs = []
for fname, title in grad_files:
    fpath = os.path.join(ARTIFACT_DIR, fname)
    if os.path.exists(fpath):
        grad_imgs.append((Image.open(fpath), title))

if grad_imgs:
    gw, gh = grad_imgs[0][0].size
    combined_h = len(grad_imgs) * (gh + 40)
    grad_collage = Image.new('RGB', (gw, combined_h), (11, 16, 23))
    gdraw = ImageDraw.Draw(grad_collage)

    try:
        gfont = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 18)
    except:
        gfont = ImageFont.load_default()

    curr_y = 0
    for gimg, title in grad_imgs:
        gdraw.text((20, curr_y + 10), title, fill=(250, 204, 21), font=gfont)
        grad_collage.paste(gimg, (0, curr_y + 40))
        curr_y += gh + 40

    grad_collage_path = os.path.join(ARTIFACT_DIR, 'phase5_bug_fixes_verification_collage.png')
    grad_collage.save(grad_collage_path, 'PNG', optimize=True)
    print(f"Generated bug fixes verification collage: phase5_bug_fixes_verification_collage.png")

print("All collages successfully created.")
