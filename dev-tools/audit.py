import re,os
root=r"C:\invdemo"
html=open(root+r"\smart_invest_landing.html",encoding="utf-8",errors="replace").read()
links=set(re.findall(r"(?:href|navigateTo)..([\\w\\-\\.]+\\.html)",html))
[print(("[OK]" if os.path.exists(os.path.join(root,l)) else "[404]"),l) for l in sorted(links)]
