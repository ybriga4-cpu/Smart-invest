#!/usr/bin/env python3
"""Convertit une page HTML Smart-Invest·agency au thème sombre (charte « Architecture en 3 axes »).

Principe : chaque couleur trouvée (CSS, style inline, JS) est transformée selon le
rôle déduit de la propriété qui la précède (fond, texte, bordure, auto).
Les variables CSS de couleur reçoivent trois variantes (-xbg, -xfg, -xbd) et chaque
usage var(--x) est réécrit vers la variante adaptée à son contexte.
Usage : darkify.py <fichier.html> <chemin_relatif_vers_theme-dark.css>
"""
import re, sys, colorsys

# ---------------------------------------------------------------- palette cible
SURFACE = '#16231F'; BG = '#0E1716'; BG2 = '#121D1B'; DEEP = '#08100F'
INK = '#EAF0EC'; INK_MID = '#D3DDD8'; INK_SOFT = '#B7C6BF'; MUTED = '#9DB0A8'
LINE = '#2A3B36'; LINE_STRONG = '#3E544D'
TEAL = '#4FB3A9'; TEAL_DEEP = '#0F4C4A'; TEAL_BTN = '#1D6A64'; OCHRE = '#E2A93B'; FREE = '#5CCB92'

# Couleurs de marque historiques -> correspondances explicites par contexte
SPECIAL = {
    # or foncé (primaire historique)
    '96690F': {'bg': TEAL_BTN, 'fg': TEAL, 'bd': TEAL, 'auto': TEAL},
    '8C5A10': {'bg': TEAL_BTN, 'fg': TEAL, 'bd': TEAL, 'auto': TEAL},
    # or clair (accent historique)
    'B8862A': {'bg': TEAL_BTN, 'fg': OCHRE, 'bd': OCHRE, 'auto': OCHRE},
    'B8922A': {'bg': TEAL_BTN, 'fg': OCHRE, 'bd': OCHRE, 'auto': OCHRE},
    'C9A84C': {'bg': TEAL_BTN, 'fg': OCHRE, 'bd': OCHRE, 'auto': OCHRE},
    'F0C460': {'bg': TEAL_BTN, 'fg': OCHRE, 'bd': OCHRE, 'auto': OCHRE},
    'C98A1B': {'bg': TEAL_BTN, 'fg': OCHRE, 'bd': OCHRE, 'auto': OCHRE},
    # or pâle (fonds de mise en avant)
    'FBF3DE': {'bg': '#1D332E', 'fg': OCHRE, 'bd': '#2F4A43', 'auto': '#1D332E'},
    'FDF0DC': {'bg': '#2A2615', 'fg': OCHRE, 'bd': '#4A3E1E', 'auto': '#2A2615'},
    # bleu accent historique -> teal
    '1E4D6B': {'bg': TEAL_DEEP, 'fg': TEAL, 'bd': TEAL, 'auto': TEAL},
    # vert « gratuit »
    '1A6B3C': {'bg': '#1F7A4D', 'fg': FREE, 'bd': FREE, 'auto': FREE},
    # encres historiques
    '0E0E0C': {'bg': DEEP, 'fg': INK, 'bd': LINE_STRONG, 'auto': INK},
    '1A1A16': {'bg': DEEP, 'fg': INK, 'bd': LINE_STRONG, 'auto': INK},
    '1C1C1C': {'bg': DEEP, 'fg': INK, 'bd': LINE_STRONG, 'auto': INK},
    'FFFFFE': {'bg': SURFACE, 'fg': '#FFFFFF', 'bd': LINE, 'auto': SURFACE},
    'FFFFFF': {'bg': SURFACE, 'fg': '#FFFFFF', 'bd': LINE, 'auto': SURFACE},
    'F4F2EB': {'bg': BG, 'fg': INK, 'bd': LINE, 'auto': BG},
}

def hx(r, g, b):
    return '#%02X%02X%02X' % tuple(max(0, min(255, round(v * 255))) for v in (r, g, b))

def parse_hex(h):
    h = h.lstrip('#')
    if len(h) == 3: h = ''.join(c * 2 for c in h)
    a = 1.0
    if len(h) == 8: a = int(h[6:8], 16) / 255; h = h[:6]
    return int(h[0:2], 16) / 255, int(h[2:4], 16) / 255, int(h[4:6], 16) / 255, a, h.upper()

def hls_hex(h, l, s):
    r, g, b = colorsys.hls_to_rgb(h, l, s); return hx(r, g, b)

NEUTRAL_H = 162 / 360

def map_rgb(r, g, b, ctx, key=None):
    if key and key in SPECIAL:
        return SPECIAL[key]['fg' if ctx == 'fg' else ctx if ctx in ('bg', 'bd') else 'auto']
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    chroma = max(r, g, b) - min(r, g, b)
    neutral = chroma < 0.045 or (chroma < 0.09 and l > 0.85) or l > 0.985 or l < 0.04
    if ctx == 'auto':
        if neutral:
            ctx = 'bg' if l >= 0.6 else ('fg' if l < 0.45 else 'mid')
            if ctx == 'mid': return MUTED
        else:
            ctx = 'bg' if l > 0.82 else 'fg'
    if ctx == 'bg':
        if l >= 0.985: return SURFACE
        if l >= 0.80:
            if neutral: return hls_hex(NEUTRAL_H, max(0.065, 0.075 + (0.95 - l) * 0.35), 0.25)
            return hls_hex(h, 0.16, min(s, 0.42))
        if l >= 0.45:
            if neutral: return '#24332F'
            return hls_hex(h, 0.30, min(s, 0.55))
        if l >= 0.2:
            if neutral: return '#24332F'
            # couleur saturée moyenne (boutons, bandeaux) : assombrie pour porter un texte clair
            return hls_hex(h, min(l, 0.32), min(s, 0.7)) if l > 0.32 else None
        return hls_hex(NEUTRAL_H, 0.045 + l * 0.3, 0.3) if neutral else None
    if ctx == 'bd':
        if neutral: return LINE if l >= 0.3 else LINE_STRONG
        return hls_hex(h, 0.55, min(max(s, 0.4), 0.7))
    # ctx == 'fg'
    if neutral:
        if l < 0.2: return INK
        if l < 0.32: return INK_MID
        if l < 0.45: return INK_SOFT
        if l < 0.72: return MUTED
        return None  # texte clair : conservé
    if l < 0.6:
        tl = 0.62 if 0.1 < h < 0.2 else 0.68
        return hls_hex(h, tl, min(max(s, 0.45), 0.75))
    return None

def map_color_token(tok, ctx):
    """tok : '#xxx', '#xxxxxx', '#xxxxxxxx', 'rgb(...)', 'rgba(...)', 'white', 'black'."""
    t = tok.strip()
    low = t.lower()
    if low in ('white', 'black'):
        t = '#FFFFFF' if low == 'white' else '#000000'
    if t.startswith('#'):
        r, g, b, a, key = parse_hex(t)
        if a < 1:
            return map_rgba(r, g, b, a, ctx)
        res = map_rgb(r, g, b, ctx, key)
        return res if res else tok
    m = re.match(r'rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+%?)\s*)?\)', t)
    if not m: return tok
    r, g, b = (float(m.group(i)) / 255 for i in (1, 2, 3))
    a = m.group(4)
    if a is None:
        res = map_rgb(r, g, b, ctx)
        return res if res else tok
    a = float(a[:-1]) / 100 if a.endswith('%') else float(a)
    return map_rgba(r, g, b, a, ctx)

def fmt_a(a):
    return ('%.2f' % a).rstrip('0').rstrip('.') if a < 1 else '1'

def map_rgba(r, g, b, a, ctx):
    R, G, B = (round(v * 255) for v in (r, g, b))
    if ctx == 'shadow':
        return 'rgba(%d,%d,%d,%s)' % (R, G, B, fmt_a(a))
    if (R, G, B) == (0, 0, 0):
        if ctx in ('bg', 'bd', 'auto') and a <= 0.2:
            return 'rgba(255,255,255,%s)' % fmt_a(min(a * 0.9, 0.14) if ctx == 'bd' else a * 0.9)
        if ctx == 'fg':
            return 'rgba(234,240,236,%s)' % fmt_a(max(a, 0.55))
        return 'rgba(0,0,0,%s)' % fmt_a(a)
    if min(R, G, B) >= 240:  # blanc / quasi blanc translucide
        if ctx in ('bg', 'auto') and a >= 0.5:
            return 'rgba(22,35,31,%s)' % fmt_a(a)
        return 'rgba(%d,%d,%d,%s)' % (R, G, B, fmt_a(a))
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    if a < 0.4:  # teinte translucide : couleur éclaircie, opacité renforcée
        mapped = map_rgb(r, g, b, 'fg', '%02X%02X%02X' % (R, G, B))
        if (max(r, g, b) - min(r, g, b)) < 0.06 and l < 0.5:
            mapped = '#FFFFFF'
        mr, mg, mb, _, _ = parse_hex(mapped or hx(r, g, b))
        return 'rgba(%d,%d,%d,%s)' % (round(mr * 255), round(mg * 255), round(mb * 255), fmt_a(min(a * 1.3, 0.5)))
    mapped = map_rgb(r, g, b, ctx, '%02X%02X%02X' % (R, G, B))
    if not mapped: return 'rgba(%d,%d,%d,%s)' % (R, G, B, fmt_a(a))
    mr, mg, mb, _, _ = parse_hex(mapped)
    return 'rgba(%d,%d,%d,%s)' % (round(mr * 255), round(mg * 255), round(mb * 255), fmt_a(a))

# ---------------------------------------------------------------- contexte
PROP_RE = re.compile(r'([A-Za-z_][\w.-]*)\s*["\']?\s*(?::|=(?!=))\s*[^:=]*$')

def ctx_of(prefix):
    # isole la déclaration courante
    _p = prefix.replace('${', '$(')
    cut = max(_p.rfind(c) for c in ';{}\n"`')
    seg = prefix[cut + 1:] if cut >= 0 else prefix
    if prefix[cut:cut + 1] == '"' and re.search(r'(style|fill|stroke|color|bgcolor|content)\s*=\s*$', prefix[:cut]):
        attr = re.search(r'([\w-]+)\s*=\s*$', prefix[:cut]).group(1).lower()
        if attr == 'fill':
            tag = re.findall(r'<([a-zA-Z]+)', prefix[:cut])
            tag = tag[-1].lower() if tag else ''
            if tag in ('rect', 'ellipse'): return 'bg', 'fill'
            if tag in ('text', 'tspan'): return 'fg', 'fill'
        if attr != 'style':
            seg = attr + ':' + seg
    m = None
    for m in re.finditer(r'(?<![#\w$.-])([A-Za-z_-][\w.-]*)\s*["\']?\s*(?::|=(?!=))', seg):
        pass
    if not m:
        return 'auto', None
    name = m.group(1)
    n = name.lower().split('.')[-1]
    if n.startswith('--'):
        return 'var', name
    if 'shadow' in n: return 'shadow', name
    if 'background' in n or n in ('bg', 'bgcolor') or n.endswith('bg') or 'backgroundcolor' in n: return 'bg', name
    if 'border' in n or 'outline' in n or n in ('column-rule', 'gridcolor', 'tickcolor') or 'divider' in n: return 'bd', name
    if n in ('fill', 'stroke', 'fillstyle', 'strokestyle', 'stop-color', 'content', 'theme-color', 'pointbackgroundcolor'): return 'auto', name
    if n == 'color' or n.endswith('color') or n in ('caret-color', 'text-decoration-color', 'accent-color'): return 'fg', name
    return 'auto', name

COLOR_RE = re.compile(
    r'(?<![&\w$-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![\w-])'
    r'|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(?:,\s*[\d.]+%?\s*)?\)'
    r'|(?<=[:\s,(])(?:white|black)(?![\w-])', re.I)

def convert_colors(s):
    out = []; last = 0
    for m in COLOR_RE.finditer(s):
        tok = m.group(0)
        pre = s[max(0, m.start() - 220):m.start()]
        if re.search(r'(href|src|id|for|data-target|action)\s*=\s*["\'][^"\']*$', pre[-80:]):
            continue
        if re.search(r'(getElementById|querySelector(All)?|location\.hash|\.hash)\s*\(?\s*["\'][^"\']*$', pre[-60:]):
            continue
        ctx, name = ctx_of(pre)
        if tok.lower() in ('white', 'black') and ctx == 'auto':
            continue  # mots courants hors CSS
        if len(tok) == 4 and tok.startswith('#') and ctx == 'auto' and not re.search(r'[:=]\s*["\']?$', pre[-4:]):
            continue
        if ctx == 'var':
            if re.search(r'--[\w-]+\s*:\s*$', pre):
                new = tok  # définition simple : déjà traitée par convert_vars
            else:
                ln = name.lower()
                vctx = 'shadow' if 'shadow' in ln else ('bg' if any(k in ln for k in ('bg', 'grad', 'surface', 'paper', 'card', 'panel', 'back')) else 'auto')
                new = map_color_token(tok, vctx)
        else:
            new = map_color_token(tok, ctx)
        out.append(s[last:m.start()]); out.append(new); last = m.end()
    out.append(s[last:])
    return ''.join(out)

VAR_DEF_RE = re.compile(r'(--[\w-]+)\s*:\s*(#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})|rgba?\([^)]*\)|white|black)\s*(;|})', re.I)

def convert_vars(s):
    color_vars = set()
    def repl_def(m):
        name, val, end = m.group(1), m.group(2), m.group(3)
        color_vars.add(name)
        base = map_color_token(val, 'auto')
        return ('%s:%s;%s-xbg:%s;%s-xfg:%s;%s-xbd:%s%s' % (
            name, base, name, map_color_token(val, 'bg'), name, map_color_token(val, 'fg'),
            name, map_color_token(val, 'bd'), end))
    s = VAR_DEF_RE.sub(repl_def, s)
    if not color_vars:
        return s, 0
    # réécriture des usages var(--x) selon leur contexte
    out = []; last = 0; n = 0
    for m in re.finditer(r'var\(\s*(--[\w-]+)', s):
        name = m.group(1)
        if name not in color_vars:
            continue
        ctx, _ = ctx_of(s[max(0, m.start() - 220):m.start()])
        suf = {'bg': '-xbg', 'fg': '-xfg', 'bd': '-xbd'}.get(ctx)
        if not suf:
            continue
        out.append(s[last:m.start(1)]); out.append(name + suf); last = m.end(1); n += 1
    out.append(s[last:])
    return ''.join(out), n

# ---------------------------------------------------------------- polices
FONT_MAP = [
    (r"'?\"?(Syne|Playfair Display|DM Serif Display|Libre Baskerville|Instrument Serif|Fraunces|Cormorant Garamond)'?\"?", "'Bricolage Grotesque'"),
    (r"'?\"?(Space Grotesk|DM Sans|Outfit|Source Sans 3|Source Sans Pro|Inter|Poppins|Montserrat|Manrope)'?\"?", "'IBM Plex Sans'"),
    (r"'?\"?(DM Mono|IBM Plex Mono|Space Mono|Fira Code)'?\"?", "'JetBrains Mono'"),
]
FONT_LINK = ('<link rel="preconnect" href="https://fonts.googleapis.com">\n'
             '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n'
             '<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@500;600;700;800'
             '&family=IBM+Plex+Sans:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">')

def convert_fonts(s):
    s = re.sub(r'<link[^>]+fonts\.googleapis\.com/css[^>]*>\s*', '', s)
    s = re.sub(r'<link[^>]+rel="preconnect"[^>]+fonts\.(googleapis|gstatic)\.com[^>]*>\s*', '', s)
    s = re.sub(r'@import\s+url\([^)]*fonts\.googleapis[^)]*\)\s*;?', '', s)
    for pat, rep in FONT_MAP:
        s = re.sub(r"(font(?:-family)?\s*:[^;{}\"]*?)" + pat, lambda m: m.group(1) + rep, s)
        s = re.sub(r"(--[\w-]+\s*:[^;{}\"]*?)" + pat, lambda m: m.group(1) + rep, s)
        s = re.sub(r"(fontFamily\s*=\s*['\"][^'\"]*?)" + pat.replace("'?\\\"?", ''), lambda m: m.group(1) + rep.strip("'"), s)
    return s

# ---------------------------------------------------------------- main
def darkify(src, css_href):
    s = src
    s, nvars = convert_vars(s)
    s = convert_colors(s)
    s = convert_fonts(s)
    s = re.sub(r'(<meta\s+name="theme-color"\s+content=")[^"]*"', r'\1#0E1716"', s)
    head_inject = FONT_LINK + '\n<link rel="stylesheet" href="%s" data-theme="smart-invest-dark">\n' % css_href
    if 'data-theme="smart-invest-dark"' not in s:
        # feuille partagée insérée après les styles de la page (fin du <head>)
        s = re.sub(r'</head>', head_inject + '</head>', s, count=1, flags=re.I)
    # Chart.js : couleurs par défaut lisibles sur fond sombre
    chart_fix = ('<script>if(window.Chart&&Chart.defaults){Chart.defaults.color="#9DB0A8";'
                 'Chart.defaults.borderColor="rgba(255,255,255,.08)";}</script>')
    s = re.sub(r'(<script[^>]+src="[^"]*chart(?:\.umd)?(?:\.min)?\.js[^"]*"[^>]*>\s*</script>)',
               lambda m: m.group(1) + chart_fix, s, flags=re.I)
    return s, nvars

if __name__ == '__main__':
    path, href = sys.argv[1], sys.argv[2]
    src = open(path, encoding='utf-8', errors='surrogateescape').read()
    out, n = darkify(src, href)
    open(path, 'w', encoding='utf-8', errors='surrogateescape').write(out)
    print('%s : %d usages de variables réécrits' % (path, n))
