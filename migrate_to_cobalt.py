#!/usr/bin/env python3
"""Applique la charte Cobalt à toutes les pages .html d'un dossier.
Usage : python3 migrate_to_cobalt.py <dossier> [--dry-run]
Pour chaque page :
 1. remplace les anciennes couleurs en dur (or, crème, teal, bleu) par celles de la charte ;
 2. corrige les textes sombres posés sur un fond « or » (illisibles une fois l'or devenu bleu) ;
 3. relie theme-cobalt.css en dernier dans le <head> (couche de compatibilité des variables) ;
 4. sauvegarde l'original en .bak et signale ce qu'il faut revoir à la main."""
import re, sys, shutil, pathlib, collections
HEX={ # ancienne palette or/crème
 '#FFFFFE':'#FFFFFF','#B8862A':'#2455F4','#96690F':'#2455F4','#F0C460':'#2455F4','#FBF3DE':'#E3EAFF',
 '#1A1A16':'#0B1020','#2E2E28':'#0B1020','#2A2820':'#0B1020','#0E0E0C':'#0B1020','#1A1203':'#0B1020',
 '#5A5A4E':'#566075','#6A6A60':'#566075','#4A4A40':'#566075',
 '#F4F2EB':'#FAFAFC','#EDE9DF':'#F1F3F8','#EDE9DE':'#F1F3F8','#EAE7DE':'#F1F3F8','#F7F5EE':'#F1F3F8',
 '#E8E2D4':'#E2E6EE','#E5DFCF':'#E2E6EE','#1E4D6B':'#2455F4','#1A6B3C':'#0E8F63',
 # variante teal/ocre (première refonte)
 '#0F4C4A':'#2455F4','#0B3A38':'#1E3FBF','#C98A1B':'#B97309','#9A6400':'#7A4A00','#13201F':'#0B1020',
 '#1D2E2C':'#0B1020','#3A4B47':'#566075','#55645F':'#566075','#F2F4F1':'#FAFAFC','#E6EBE7':'#F1F3F8',
 '#E3ECE8':'#E3EAFF','#DDE5E0':'#E2E6EE','#DCE5E0':'#E2E6EE','#F6F8F5':'#F1F3F8','#1F7A4D':'#0E8F63','#E2A93B':'#B97309'}
RGBA={'rgba(184,134,42':'rgba(36,85,244','rgba(150,105,15':'rgba(36,85,244','rgba(30,77,107':'rgba(36,85,244',
 'rgba(15,76,74':'rgba(36,85,244','rgba(201,138,27':'rgba(185,115,9','rgba(26,107,60':'rgba(14,143,99',
 'rgba(31,122,77':'rgba(14,143,99','rgba(255,253,245':'rgba(250,250,252','rgba(251,243,222':'rgba(227,234,255',
 'rgba(14,14,12':'rgba(11,16,32','rgba(19,32,31':'rgba(11,16,32','rgba(90,90,78':'rgba(86,96,117'}
OK_HEX={v.upper() for v in HEX.values()}|{'#FFFFFF','#000000','#FFF','#000','#4ADE80','#F87171'}
TOKENS={'font-title','font-body','font-mono','bg','bg2','surface','text','muted','line','line2','hover','grid','accent','accent-dark',
 'on-accent','tint','c-free','c-ai','c-premium','c-alerte','c-cgi','c-admin','b-free-bg','b-free','b-ai-bg','b-ai','b-prem-bg','b-prem',
 'sh','sh-hover','sh-lg','r','ease','gold','gold-light','gold-dark','gold-pale','ink','ink-mid','ink-soft','smoke','white','success',
 'border','teal','teal-dark','teal-ink','font-display'}
DARK=r'(?:var\(--ink\)|var\(--text\)|#0B1020|#1A1A16|#0E0E0C|#13201F|#1A1203)'
GOLDBG=r'background(?:-color)?\s*:\s*var\(--(?:gold|gold-light|teal)\)'
def fix_contrast(css):
    """texte sombre sur fond accent -> texte blanc"""
    def blk(m):
        b=m.group(2)
        if re.search(GOLDBG,b) or re.search(r'background(?:-color)?\s*:\s*#2455F4',b):
            b=re.sub(r'(?<![-\w])color\s*:\s*'+DARK,'color:var(--on-accent)',b)
        return m.group(1)+b+m.group(3)
    css=re.sub(r'([^{}]*\{)([^{}]*)(\})',blk,css)
    # attributs style="" en ligne
    def inl(m):
        v=m.group(1)
        if re.search(GOLDBG,v) or re.search(r'background(?:-color)?\s*:\s*#2455F4',v):
            v=re.sub(r'(?<![-\w])color\s*:\s*'+DARK,'color:var(--on-accent)',v)
        return 'style="'+v+'"'
    return re.sub(r'style="([^"]*)"',inl,css)
def migrate(t):
    for k,v in HEX.items(): t=re.sub(re.escape(k),v,t,flags=re.I)
    for k,v in RGBA.items(): t=t.replace(k,v)
    t=fix_contrast(t)
    if 'theme-cobalt.css' not in t:
        link='<link rel="stylesheet" href="theme-cobalt.css">\n'
        t=t.replace('</head>',link+'</head>',1) if '</head>' in t else link+t
    return t
def main():
    if len(sys.argv)<2: sys.exit(__doc__)
    root=pathlib.Path(sys.argv[1]); dry='--dry-run' in sys.argv
    if not root.is_dir(): sys.exit('Dossier introuvable : '+str(root))
    here=pathlib.Path(__file__).parent
    if not dry and not (root/'theme-cobalt.css').exists(): shutil.copy(here/'theme-cobalt.css',root/'theme-cobalt.css')
    unk=collections.defaultdict(collections.Counter); nov=collections.defaultdict(set); n=0
    for f in sorted(root.rglob('*.html')):
        if f.name.endswith('.bak'): continue
        o=f.read_text(encoding='utf-8',errors='replace')
        if '<style' not in o and 'style=' not in o: continue   # page sans style (ex. redirection)
        t=migrate(o)
        for h in re.findall(r'#[0-9A-Fa-f]{6}\b|#[0-9A-Fa-f]{3}\b',t):
            if h.upper() not in OK_HEX: unk[f.name][h.upper()]+=1
        defined=set(re.findall(r'--([\w-]+)\s*:',t))
        for v in set(re.findall(r'var\(--([\w-]+)',t))-defined:
            if v not in TOKENS: nov[f.name].add(v)
        if t!=o:
            n+=1; print('migré :',f.name)
            if not dry:
                shutil.copy(f,f.with_name(f.name+'.bak')); f.write_text(t,encoding='utf-8')
    print(f'\n{n} page(s) {"à migrer" if dry else "migrée(s)"}.')
    if unk:
        print('\nCouleurs en dur hors charte (souvent volontaires : graphiques, alertes, catégories) :')
        for name,c in unk.items(): print('  '+name+': '+', '.join(f'{h}×{k}' for h,k in c.most_common(8)))
    if nov:
        print('\nVariables CSS utilisées mais définies nulle part (à vérifier) :')
        for name,v in nov.items(): print('  '+name+': '+', '.join('--'+x for x in sorted(v)))
main()
