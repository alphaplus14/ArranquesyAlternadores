"""
S-151: genera, a partir del logo ORIGINAL (src/assets/logo-la8va.jpg, no se toca), las dos versiones que usa la app:
  - src/assets/logo-la8va.png   fondo transparente, colores originales (tema claro)
  - src/assets/logo-oscuro.png  fondo transparente y los tonos OSCUROS (texto «ARRANQUES Y ALTERNADORES», contornos y
                                sombras azul marino) recoloreados a un blanco suave; rojo, amarillo y blancos internos
                                se conservan. Las llantas (negro neutro) pasan a un gris claro para que no se pierdan.
  - logo-comparacion.png (junto al script, ver --comparacion) para revisar el resultado.
No se ejecuta en el build: solo cuando cambie el logo original.  Uso (desde frontend/):
    python scripts/generar-logo-oscuro.py [--comparacion]
Requiere Pillow (pip install pillow).
"""
import sys
from pathlib import Path
from PIL import Image, ImageFilter

RAIZ = Path(__file__).resolve().parent.parent
ORIGINAL = RAIZ / 'src/assets/logo-la8va.jpg'
CLARO = RAIZ / 'src/assets/logo-la8va.png'
OSCURO = RAIZ / 'src/assets/logo-oscuro.png'
BLANCO_SUAVE = (244, 246, 251)   # --fondo-logo / texto claro del tema oscuro
GRIS_LLANTA = (176, 184, 202)
FONDO_CABECERA_OSCURA = (22, 30, 49)  # --fondo-tarjeta del tema oscuro
# El «La» es blanco con contorno azul marino SOBRE el amarillo del «8»: ese recuadro conserva sus colores originales
# (si el contorno pasara a blanco, el «La» se leería blanco sobre amarillo). (x0, y0, x1, y1) en píxeles del original.
CAJA_LA = (442, 174, 552, 261)
Y_TEXTO = 396  # desde esta fila (de 490) solo hay texto: allí TODO el blanco (huecos entre letras y contraformas) es fondo


def lum(p):
    return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]


def paso(x, a, b):
    """Transición suave 0→1 entre a y b (smoothstep)."""
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def fondo_exterior(im):
    """Máscara 255 = fondo claro conectado con el borde. Se cierran las rendijas del trazo antes de rellenar desde
    los bordes, para no vaciar los blancos internos del dibujo (carrocería, aros de las ruedas, el «La»)."""
    w, h = im.size
    px = im.load()
    claro = Image.new('L', (w, h), 0)
    cp = claro.load()
    for y in range(h):
        for x in range(w):
            if min(px[x, y]) >= 214:
                cp[x, y] = 255
    # no-claro dilatado (cierra rendijas de ≈ 7 px) → el relleno no se cuela dentro del auto
    trazo = claro.point(lambda v: 255 - v).filter(ImageFilter.MaxFilter(15))
    libre = trazo.point(lambda v: 255 - v)
    lp = libre.load()
    visto = Image.new('L', (w, h), 0)
    vp = visto.load()
    pila = [(x, y) for x in range(w) for y in (0, h - 1)] + [(x, y) for y in range(h) for x in (0, w - 1)]
    pila = [p for p in pila if lp[p[0], p[1]]]
    for x, y in pila:
        vp[x, y] = 255
    while pila:
        x, y = pila.pop()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and lp[nx, ny] and not vp[nx, ny]:
                vp[nx, ny] = 255
                pila.append((nx, ny))
    # recupera la franja de 7 px que el dilatado quitó alrededor del trazo, solo donde el original es claro
    ext = visto.filter(ImageFilter.MaxFilter(15))
    ep, cp = ext.load(), claro.load()
    for y in range(h):
        for x in range(w):
            if not cp[x, y]:
                ep[x, y] = 0
    return ext


def alfa(ext):
    """Opacidad: 0 en el fondo exterior; el borde se suaviza 1 px y se erosiona 1 px (sin halo claro)."""
    a = ext.point(lambda v: 255 - v)
    return a.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.7))


def recolorear(im, a):
    out = Image.new('RGBA', im.size)
    px, ap, op = im.load(), a.load(), out.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            nuevo = (r, g, b)
            rojo = r - max(g, b) > 60          # rojo del auto y de las estrellas: se conserva
            amarillo = r > 150 and g > 120 and b < 120   # «8» amarillo: se conserva
            en_la = CAJA_LA[0] <= x <= CAJA_LA[2] and CAJA_LA[1] <= y <= CAJA_LA[3]
            if not rojo and not amarillo and not en_la:
                if b - r >= 8:
                    # azul marino y sus mezclas con blanco (antialiasing): todo el rango pasa a blanco suave, sin
                    # dejar un reborde azulado alrededor de las letras (el canal rojo mide cuánto «azul» queda)
                    t = 1 - paso(r, 150, 235)
                    destino = BLANCO_SUAVE
                else:
                    # negro/gris neutro (llantas): gris claro, para que no desaparezcan sobre el fondo oscuro
                    t = 1 - paso(lum((r, g, b)), 60, 190)
                    destino = GRIS_LLANTA
                nuevo = tuple(round(c * (1 - t) + d * t) for c, d in zip((r, g, b), destino))
            opaco = ap[x, y]
            if y >= Y_TEXTO:
                # texto: la opacidad sale de cuánto «tinta» hay (lo que no es blanco), así los huecos entre letras y las
                # contraformas (A, R, Q, D…) quedan transparentes y el antialiasing es el correcto (sin reborde)
                opaco = min(opaco, round(255 * (1 - paso(min(r, g, b), 150, 245))))
            op[x, y] = (*nuevo, opaco)
    return out


def comparacion(claro, oscuro, destino):
    w, h = claro.size
    lienzo = Image.new('RGB', (w * 2 + 90, h * 2 + 90), (200, 200, 200))
    def sobre(img, fondo, caja):
        f = Image.new('RGBA', img.size, fondo + (255,))
        f.alpha_composite(img)
        lienzo.paste(f.convert('RGB'), caja)
    sobre(claro, (255, 255, 255), (30, 30))
    sobre(oscuro, FONDO_CABECERA_OSCURA, (w + 60, 30))
    # tamaño real en la cabecera (≈ 3.25 rem · 15 px = 49 px de alto)
    real = (round(w * 49 / h), 49)
    sobre(claro.resize(real, Image.LANCZOS), (255, 255, 255), (30, h + 60))
    sobre(oscuro.resize(real, Image.LANCZOS), FONDO_CABECERA_OSCURA, (w + 60, h + 60))
    lienzo.save(destino)


def main():
    im = Image.open(ORIGINAL).convert('RGB')
    a = alfa(fondo_exterior(im))
    claro = Image.merge('RGBA', (*im.split(), a))
    oscuro = recolorear(im, a)
    claro.save(CLARO, optimize=True)
    oscuro.save(OSCURO, optimize=True)
    print('Generados:', CLARO.name, OSCURO.name, im.size)
    if '--comparacion' in sys.argv:
        destino = RAIZ / 'logo-comparacion.png'
        comparacion(claro, oscuro, destino)
        print('Comparación:', destino)


if __name__ == '__main__':
    main()
