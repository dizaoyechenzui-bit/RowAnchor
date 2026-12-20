"""Generate independent browser sessions and answers by construction, before running the product."""
import csv, io, random, json, secrets, hashlib, sys
from pathlib import Path

def make(seed):
    rng = random.Random(seed)
    cases = []
    for kind in ['key','guard','note','reorder','empty','missing','clear']:
        for rep in range(5):
            loc, num, batch, note = rng.choice([
                ['片区','站点','班车','交接说明'], ['库区','货架','入库单','抽检记录'],
                ['场馆','机位','素材号','调色意见'], ['校区','座号','准考号','考务,备注']])
            header = [loc,num,batch,'版本',note,'跟进人']
            h = rng.sample(header,6)
            roles = dict(zip(header,['keys','keys','checks','checks','notes','notes']))
            token = str(rng.randrange(10000,99999))
            ident = ['江南'+token,'00'+str(rep), 'T'+token,'V'+str(rep)]
            content = ['交接,"复查"\r\n第'+token+'组','周'+token]
            old = ident+content
            blank = ident+['','']
            target = blank.copy()
            def table(cols, rows):
                return [[*cols]] + [[row[header.index(k)] for k in cols] for row in rows]
            def encode(t):
                s=io.StringIO(newline='')
                csv.writer(s).writerows(t)
                return '\ufeff'+s.getvalue()
            def source(rows,cols=None):
                return encode(table(cols or h,rows))
            def dest(rows):
                return encode(table(dh,rows))
            dh = rng.sample(header,6)
            c = dict(kind=kind,roles=[roles[k] for k in h],old=source([old]),fresh=dest([target]))
            if kind in ('key','guard','note'):
                idx={'key':0,'guard':2,'note':4}[kind]
                if idx!=4: target[idx]='另一记录'
                c.update(fresh=dest([target]),replacement=source([old],[k for k in h if k!=header[idx]]),
                         missing=header[idx],expect='stop',original=table(dh,[target]))
            elif kind=='reorder':
                c.update(replacement=source([old],h[1:]+h[:1]),expect=table(dh,[old]),counts=[2,0,0])
            elif kind=='empty':
                n=rng.randint(7,48)
                rows=[blank[:1]+[str(i+500)]+blank[2:] for i in range(n)]
                rng.shuffle(rows)
                target[5]='其他人'
                c.update(old=source(rows+[old]),fresh=dest([target]),expect=table(dh,[old[:5]+['其他人']]),
                         counts=[1,2*n,1],extra=2*n,audit=2*n+2)
            elif kind=='missing':
                dh.remove(note)
                # The existing owner column has a simultaneous edit. Recovery must not override it.
                base=old[:5]+['原负责人']
                target[5]='新负责人'
                c.update(base=source([base]),fresh=dest([target]),append=True,expect=table(dh+[note],[target]),
                         counts=[0,0,2],restored=table(dh+[note],[old[:5]+['新负责人']]),final=[1,0,1])
            else:
                c.update(base=source([old]),old=source([blank]),fresh=dest([old]),
                         expect=table(dh,[blank]),counts=[2,0,0])
            cases.append(c)
    rng.shuffle(cases)
    return cases

if __name__=='__main__':
    path=Path(sys.argv[1])
    seed=int(sys.argv[2]) if len(sys.argv)>2 else secrets.randbits(64)
    with path.open('x',encoding='utf8') as f:
        json.dump(dict(seed=seed,cases=make(seed)),f,separators=(',',':'))
    print(hashlib.sha256(path.read_bytes()).hexdigest())
