"""Genera icons/*.png (marca de cuadricula de collage). Se ejecuta a mano; no forma parte de la app.
Uso: python3 scripts/make-icons.py"""
from PIL import Image, ImageDraw
import os

GRAFITO, HUESO, ACENTO = '#1E1F22', '#EFEBE4', '#C8643C'
SS = 4  # supersampling

def draw(size, mark_frac, radius_frac):
    s = size * SS
    img = Image.new('RGB', (s, s), GRAFITO)
    d = ImageDraw.Draw(img)
    m = s * mark_frac               # lado de la marca
    x0 = y0 = (s - m) / 2
    gap = m * 0.06
    r = m * radius_frac
    colw = (m - gap) * 0.54         # columna izquierda, mas ancha
    # celda izquierda alta, celda derecha superior, celda derecha inferior (acento)
    d.rounded_rectangle([x0, y0, x0 + colw, y0 + m], r, fill=HUESO)
    rx = x0 + colw + gap
    rh = (m - gap) * 0.46
    d.rounded_rectangle([rx, y0, x0 + m, y0 + rh], r, fill=HUESO)
    d.rounded_rectangle([rx, y0 + rh + gap, x0 + m, y0 + m], r, fill=ACENTO)
    return img.resize((size, size), Image.LANCZOS)

out = os.path.join(os.path.dirname(__file__), '..', 'icons')
os.makedirs(out, exist_ok=True)
draw(192, 0.56, 0.08).save(os.path.join(out, 'icon-192.png'))
draw(512, 0.56, 0.08).save(os.path.join(out, 'icon-512.png'))
# maskable: zona segura = circulo central del 80%; la marca (diagonal incluida) cabe holgada
draw(512, 0.46, 0.08).save(os.path.join(out, 'icon-maskable-512.png'))
