"""Generates the static storefront HTML shells from one template.
Run: python3 tools/build-pages.py   (edit page bodies in tools/pages/*.html)"""
import pathlib, re
ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'tools' / 'pages'
OUT = ROOT / 'public'
HEAD = '''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta name="theme-color" content="#fbf8f5">
<link rel="icon" href="/img/favicon.png" type="image/png">
<link rel="apple-touch-icon" href="/img/logo-512.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Jost:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="/css/store.css">
{robots}</head>
<body>
<div id="site-header"></div>
<main id="main">
{body}
</main>
<div id="site-footer"></div>
<script type="module" src="/js/{script}"></script>
</body>
</html>
'''
for f in sorted(SRC.glob('*.html')):
    text = f.read_text()
    meta = dict(re.findall(r'^<!--\s*(\w+):\s*(.*?)\s*-->$', text, re.M))
    body = re.sub(r'^<!--\s*\w+:.*?-->\n', '', text, flags=re.M).strip()
    html = HEAD.format(title=meta.get('title', 'Tuutoo Clothing'), desc=meta.get('desc', 'Women’s clothing from Colombo, Sri Lanka. Custom sizes with our 3D fitting room.'),
                       script=meta.get('script', 'page.js'), body=body,
                       robots=('<meta name="robots" content="noindex">\n' if meta.get('noindex') else '') + (meta['head'] + '\n' if meta.get('head') else ''))
    (OUT / f.name).write_text(html)
    print('built', f.name)
