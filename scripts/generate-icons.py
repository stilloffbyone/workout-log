"""Draw the home-screen icons. Commit the PNGs; this regenerates them."""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1] / "public" / "icons"
BG = (17, 20, 15, 255)
LIME = (223, 242, 90, 255)


def render(size: int, maskable: bool) -> Image.Image:
    scale = 4
    canvas = size * scale
    image = Image.new("RGBA", (canvas, canvas), BG)
    draw = ImageDraw.Draw(image)
    inset = int(canvas * (0.28 if maskable else 0.18))
    box = (inset, inset, canvas - 1 - inset, canvas - 1 - inset)
    stroke = int(canvas * (0.075 if maskable else 0.085))
    draw.ellipse(box, outline=LIME, width=stroke)
    hub = int(canvas * (0.075 if maskable else 0.09))
    center = (canvas - 1) / 2
    draw.ellipse((center - hub, center - hub, center + hub, center + hub), fill=LIME)
    return image.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    ROOT.mkdir(parents=True, exist_ok=True)
    for size, maskable, name in (
        (192, False, "icon-192.png"),
        (512, False, "icon-512.png"),
        (192, True, "icon-maskable-192.png"),
        (512, True, "icon-maskable-512.png"),
    ):
        render(size, maskable).save(ROOT / name)


if __name__ == "__main__":
    main()
