import pdfplumber, json, re, sys
PDF = sys.argv[1]
rows = []
with pdfplumber.open(PDF) as pdf:
    for pno, page in enumerate(pdf.pages):
        words = page.extract_words(keep_blank_chars=False, use_text_flow=False, x_tolerance=1.5)
        hdr = [w for w in words if w['text'] in ('Data','Nome','Documento','Telefone','Email','Endereço','Status')]
        cols = {}
        for w in hdr:
            cols.setdefault(w['text'], w['x0'])
        if len(cols) < 7:
            print('page', pno, 'cols?', cols, file=sys.stderr); continue
        hdr_y = max(w['top'] for w in hdr if w['text'] in cols)
        order = ['Data','Nome','Documento','Telefone','Email','Endereço','Status']
        xs = [cols[k] - 3 for k in order] + [10_000]
        body = [w for w in words if w['top'] > hdr_y + 4 and not w['text'].startswith('Página') and not (w['text'] in ('de','10') and w['top'] > page.height - 40)]
        # row starts: words in Data column matching date
        starts = sorted([w['top'] for w in body if w['x0'] < xs[1] and re.match(r'\d{2}/\d{2}/\d{4}$', w['text'])])
        # continuação da última linha da página anterior (linha cortada na virada de página)
        if rows and starts:
            cont = [w for w in body if w['top'] < starts[0] - 3]
            if cont:
                for ci, k in enumerate(order):
                    extra = re.sub(r'\(cid:\d+\)|`', '', ' '.join(w['text'] for w in sorted(cont, key=lambda w:(round(w['top']), w['x0'])) if xs[ci] <= w['x0'] < xs[ci+1]))
                    if extra and k != 'Status': rows[-1][k] = (rows[-1][k] + ' ' + extra).strip()
        for i, top in enumerate(starts):
            nxt = starts[i+1] if i+1 < len(starts) else 10_000
            cell = {k: [] for k in order}
            for w in body:
                if top - 3 <= w['top'] < nxt - 3:
                    for ci, k in enumerate(order):
                        if xs[ci] <= w['x0'] < xs[ci+1]:
                            cell[k].append(w); break
            def join(ws):
                ws = sorted(ws, key=lambda w: (round(w['top']), w['x0']))
                txt = ' '.join(w['text'] for w in ws).strip()
                return re.sub(r'\s+', ' ', re.sub(r'\(cid:\d+\)|`', '', txt)).strip()
            r = {k: join(v) for k, v in cell.items()}
            r['page'] = pno + 1
            r['Status'] = re.sub(r'\s*\d+$', '', r['Status'])
            rows.append(r)
json.dump(rows, open('rows.json','w'), ensure_ascii=False, indent=1)
print(len(rows))
