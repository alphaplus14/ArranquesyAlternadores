#!/usr/bin/env python3
"""Genera la variante del logo para tema oscuro (estilo sticker: contorno claro).

Uso:
    python generar_logo_oscuro.py LOGO_ORIGINAL.png logo-oscuro.png [--ancho 776] [--contorno 10]

Qué hace (sin redibujar el logo):
1. Quita el fondo blanco conectado a los bordes (el blanco interior del dibujo se conserva)
   y suaviza el borde estimando el alfa en una banda de 3 px.
2. Agrega un contorno claro (#F4F6FB) alrededor de la silueta, con borde suave.
3. Reduce al ancho pedido (LANCZOS). Mantiene el mismo lienzo y proporción del original.
Requiere: Pillow, numpy, scipy.
"""
import argparse
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

CONTORNO = (244, 246, 251)
BLANCO_FONDO = np.array([253, 253, 253], np.float32)


def quitar_fondo(im: Image.Image) -> np.ndarray:
    a = np.array(im.convert("RGB")).astype(np.float32)
    casi_blanco = a.min(axis=2) > 228
    etiquetas, _ = ndi.label(casi_blanco)
    borde = set(np.unique(np.concatenate(
        [etiquetas[0], etiquetas[-1], etiquetas[:, 0], etiquetas[:, -1]]))) - {0}
    fondo = np.isin(etiquetas, list(borde))
    dist = ndi.distance_transform_edt(~fondo)
    banda = (dist <= 3) & (~fondo)
    solido = (~fondo) & (~banda)
    idx = ndi.distance_transform_edt(~solido, return_distances=False, return_indices=True)
    F = a[idx[0], idx[1]]
    d = BLANCO_FONDO - F
    alfa = np.clip(((BLANCO_FONDO - a) * d).sum(axis=2) / ((d * d).sum(axis=2) + 1e-6), 0, 1)
    alfa[fondo] = 0
    alfa[solido] = 1
    rgb = a.copy()
    rgb[banda] = F[banda]
    return np.dstack([rgb, alfa * 255]).astype(np.uint8)


def agregar_contorno(rgba: np.ndarray, px: int) -> Image.Image:
    alfa = rgba[..., 3] > 20
    crecido = ndi.binary_dilation(alfa, structure=np.ones((3, 3)), iterations=px)
    anillo = ndi.gaussian_filter((crecido & ~alfa).astype(np.float32), 1.2)
    capa = np.zeros(rgba.shape, np.uint8)
    capa[..., :3] = CONTORNO
    capa[..., 3] = (np.clip(anillo * 1.6, 0, 1) * 255).astype(np.uint8)
    base = Image.fromarray(capa, "RGBA")
    base.alpha_composite(Image.fromarray(rgba, "RGBA"))
    return base


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("entrada")
    p.add_argument("salida")
    p.add_argument("--ancho", type=int, default=776)
    p.add_argument("--contorno", type=int, default=10)
    args = p.parse_args()
    img = agregar_contorno(quitar_fondo(Image.open(args.entrada)), args.contorno)
    alto = round(img.height * args.ancho / img.width)
    img.resize((args.ancho, alto), Image.LANCZOS).save(args.salida, optimize=True)
    print("ok", args.salida, args.ancho, alto)
