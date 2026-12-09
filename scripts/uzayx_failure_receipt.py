"""Bounded failure evidence only; never writes the publication or a source ledger."""
import gzip
import hashlib
import json
import os
from pathlib import Path

def capture(root=Path.cwd()):
    root=Path(root);out=root/'go2b-failure';out.mkdir(exist_ok=True)
    doc={'run_id':os.getenv('GITHUB_RUN_ID'),'run_attempt':os.getenv('GITHUB_RUN_ATTEMPT'),
         'source_sha':os.getenv('GITHUB_SHA'),'publication_valid':False,'no_real_orders':True}
    path=root/'archive/v4-spark-paper-ledger.json'
    try:
        raw=path.read_bytes()
        book=json.loads(raw)
        if book.get('no_real_orders') is not True or any(t.get('is_real_trade') is not False for t in book['tickets']):
            raise ValueError('UNSAFE_LEDGER')
        doc.update(ledger_sha256=hashlib.sha256(raw).hexdigest(),ticket_count=len(book['tickets']),
                   ledger_scan_id=book.get('last_scan_id'),
                   nonopen_floating=[{'event_id':t.get('event_id'),'status':t.get('status'),'unrealized':t.get('unrealized_net_usdt')}
                      for t in book['tickets'] if t.get('status')!='OPEN' and isinstance(t.get('unrealized_net_usdt'),(int,float)) and abs(t['unrealized_net_usdt'])>1e-5][:100])
        if len(raw)<=25*1024*1024:
            (out/'spark-ledger.json.gz').write_bytes(gzip.compress(raw,mtime=0))
            doc['ledger_saved']=True
        else:doc['ledger_saved']=False
    except (OSError,ValueError,KeyError,TypeError) as exc:
        doc['ledger_unavailable']=type(exc).__name__
    (out/'receipt.json').write_text(json.dumps(doc,indent=2),encoding='utf8')
    return doc

if __name__=='__main__':capture()
