"""Draws an EAN-13 barcode as a tiny looping video for Chrome's fake camera.

    python3 tests/fixtures/make-barcode-video.py 8901030865275 tests/fixtures/barcode-soap.mjpeg
"""
import subprocess
import sys

from PIL import Image, ImageDraw

L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"]
G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"]
R = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"]
PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"]

code, target = sys.argv[1], sys.argv[2]
digits = [int(c) for c in code]
assert len(digits) == 13 and (10 - sum(d * (3 if i % 2 else 1) for i, d in enumerate(digits[:12])) % 10) % 10 == digits[12]
left = "".join((L if p == "L" else G)[d] for p, d in zip(PARITY[digits[0]], digits[1:7]))
bars = "101" + left + "01010" + "".join(R[d] for d in digits[7:]) + "101"

image = Image.new("RGB", (640, 480), (196, 188, 176))
draw = ImageDraw.Draw(image)
unit, x0 = 4, (640 - 95 * 4) // 2
draw.rectangle([x0 - 44, 130, x0 + 95 * unit + 44, 350], fill="white")
for i, bit in enumerate(bars):
    if bit == "1":
        draw.rectangle([x0 + i * unit, 150, x0 + (i + 1) * unit - 1, 330], fill="black")
image.save("/tmp/barcode.png")
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-loop", "1", "-i", "/tmp/barcode.png", "-frames:v", "4", "-r", "10",
                "-q:v", "4", "-pix_fmt", "yuvj420p", "-f", "mjpeg", target], check=True)
