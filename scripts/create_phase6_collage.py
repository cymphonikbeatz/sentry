import os
from PIL import Image, ImageDraw, ImageFont

ARTIFACT_DIR = '/Users/macbookpro/.gemini/antigravity-ide/brain/332d0c3f-ca13-4d0a-bf7d-f765510a4112'

effects = [
    ('dithering', '1. Ordered Dithering (4x4 Bayer, 1-bit)'),
    ('halftone', '2. Halftone Print (Variable Radius, 45°)'),
    ('dots', '3. Dots Pattern (Fixed Radius, Variable Opacity)'),
    ('pixelate', '4. Pixelate (Flat Average-Color Blocks)'),
    ('threshold', '5. Threshold (Hard B/W Cutoff)'),
    ('stippling', '6. Stippling (Ink Clusters + Hash Noise)'),
    ('heatmap', '7. Heatmap (Thermal FLIR Camera Ramp)'),
    ('risograph', '8. Risograph (2-Ink Shift + Paper Grain)'),
    ('pointillism', '9. Pointillism (Impressionist Paint Dabs)'),
]

# We want a 3x3 grid
cols = 3
rows = 3
cell_w = 480
cell_h = 420
pad = 12
header_h = 36

grid_w = cols * cell_w + (cols + 1) * pad
grid_h = rows * (cell_h + header_h) + (rows + 1) * pad + 60 # extra 60px for main title

collage = Image.new('RGB', (grid_w, grid_h), (11, 16, 23)) # Sentry dark bg #0b1017
draw = ImageDraw.Draw(collage)

try:
    font_main = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 22)
    font_card = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 14)
except:
    font_main = ImageFont.load_default()
    font_card = ImageFont.load_default()

# Main Title Banner
draw.text((pad + 10, 18), "Sentry Phase 6 • PIXEL Category Effects Showcase (1911 Prokudin-Gorsky Portrait)", fill=(245, 158, 11), font=font_main)

# In each 1440x900 screenshot:
# Canvas is approximately (240, 190, 800, 780)
# Let's inspect a crop from (240, 190) to (800, 780), aspect ratio ~ 560x590
crop_box = (240, 190, 800, 780)

for idx, (eff_id, eff_name) in enumerate(effects):
    img_path = os.path.join(ARTIFACT_DIR, f'phase6_{eff_id}.png')
    if not os.path.exists(img_path):
        print(f"Missing {img_path}")
        continue

    img = Image.open(img_path)
    cropped = img.crop(crop_box)
    resized = cropped.resize((cell_w, cell_h), Image.Resampling.LANCZOS)

    c = idx % cols
    r = idx // cols

    x = pad + c * (cell_w + pad)
    y = 60 + pad + r * (cell_h + header_h + pad)

    # Card background & header banner
    draw.rectangle([x, y, x + cell_w, y + header_h], fill=(19, 26, 38))
    draw.text((x + 12, y + 10), eff_name, fill=(56, 189, 248), font=font_card)

    # Paste cropped thumbnail
    collage.paste(resized, (x, y + header_h))

    # Border
    draw.rectangle([x, y, x + cell_w, y + header_h + cell_h], outline=(40, 52, 70), width=1)

out_file = os.path.join(ARTIFACT_DIR, 'phase6_pixel_effects_grid.png')
collage.save(out_file, quality=95)
print(f"Saved master collage to {out_file}")
