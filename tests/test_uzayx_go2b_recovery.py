import copy
import datetime as dt
import gzip
import json
import pathlib
import sys
import tempfile
import unittest
from unittest.mock import patch
from test_v4_spark_paper import paper, docs, bar, NOW
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from watchdog import recovery_decision
from uzayx_failure_receipt import capture
import uzayx_cash_close as close

class Go2BRecovery(unittest.TestCase):
    def opened(self):
        e,m=docs();l,_=paper.advance({},e,m,NOW,{})
        first=(NOW//paper.BAR+1)*paper.BAR
        l,p=paper.advance(l,{**e,'scan_id':'fill','candidates':[]},m,first+paper.BAR+5000,
                          {'BTCUSDT':[bar(first,100,100.3,99.8,100.2)]})
        return e,m,l,first

    def test_recovery_only_contiguous_confirmed_prefix(self):
        e,m,l,first=self.opened()
        expected=first+paper.BAR; later=expected+2*paper.BAR
        now=later+paper.BAR+5000
        candles={'BTCUSDT':[bar(later)]}
        calls=[]
        def fetch(inst,start,n):
            calls.append((inst,start,n))
            return [bar(expected),bar(later)]
        paper.recover_open_gaps(l['tickets'],candles,now,fetch=fetch)
        self.assertEqual(calls,[('BTC-USDT-SWAP',expected,now)])
        out,pub=paper.advance(l,{**e,'scan_id':'recover','candidates':[]},m,now,candles)
        t=out['tickets'][0]
        self.assertEqual(t['last_processed_ms'],expected)
        self.assertEqual(t['status'],'OPEN')
        self.assertEqual(t['valuation_status'],'STALE_MARK_NO_BACKFILL')
        self.assertEqual(t['data_gap_expected_bar_ms'],expected+paper.BAR)
        paper.recover_open_gaps(out['tickets'],candles,now,fetch=lambda *_:[bar(expected+paper.BAR)])
        final,pub=paper.advance(out,{**e,'scan_id':'recover2','candidates':[]},m,now,candles)
        self.assertEqual(final['tickets'][0]['last_processed_ms'],later)
        self.assertEqual(pub['summary']['stale_open_count'],0)

    def test_pending_not_backfilled_budget_and_failure(self):
        e,m,l,first=self.opened()
        t=l['tickets'][0]
        rows=[dict(t,symbol='X%02dUSDT'%i) for i in range(12)]
        rows.append(dict(t,symbol='PENDINGUSDT',status='WAITING_FUTURE_BAR'))
        calls=[]
        def fetch(inst,*args):calls.append(inst);raise OSError('unavailable')
        candles={}
        paper.recover_open_gaps(rows,candles,first+10*paper.BAR,fetch=fetch,budget=3)
        self.assertEqual(len(calls),3)
        self.assertNotIn('PENDING-USDT-SWAP',calls)
        self.assertEqual(candles,{})

    def test_same_symbol_pending_does_not_fill_from_history(self):
        e,m,l,first=self.opened()
        waiting,_=paper.advance({},e,m,NOW,{})
        pending=waiting['tickets'][0]
        pending['event_id']='pending-second'
        pending['entry_at_ms']=first
        l['tickets'].append(pending)
        expected=first+paper.BAR
        candles={'BTCUSDT':[bar(expected+paper.BAR)]}
        now=expected+2*paper.BAR+5000
        paper.recover_open_gaps(l['tickets'],candles,now,fetch=lambda *_:[bar(expected)])
        out,pub=paper.advance(l,{**e,'scan_id':'recovered-only','candidates':[]},m,now,candles)
        p=next(t for t in out['tickets'] if t['event_id']=='pending-second')
        self.assertIsNone(p['fill_price'])
        self.assertEqual(p['status'],'DATA_GAP')

    def test_history_adapter_confirmed_only_and_bounded(self):
        from io import BytesIO
        from urllib.parse import parse_qs,urlparse
        start=(NOW//paper.BAR)*paper.BAR
        def row(ts,confirm='1',hi='101'):return [str(ts),'100',hi,'99','100','5','0','0',confirm]
        body={'code':'0','data':[row(start),row(start+paper.BAR,'0'),row(start+2*paper.BAR,hi='98'),row(start+3*paper.BAR)]}
        with patch.object(paper.mtf.urllib.request,'urlopen',return_value=BytesIO(json.dumps(body).encode())) as get:
            out=paper.mtf.history_5m_page('BTC-USDT-SWAP',start,start+3*paper.BAR+5000)
        self.assertEqual([x['t'] for x in out],[start])
        q=parse_qs(urlparse(get.call_args.args[0].full_url).query)
        self.assertEqual(q['limit'],['100'])
        self.assertEqual(q['after'],[str(start+3*paper.BAR+5000)])
        self.assertEqual(get.call_args.kwargs['timeout'],4)

    def test_watchdog_same_revision_breaker(self):
        now=dt.datetime(2026,12,9,tzinfo=dt.timezone.utc)
        diagnosis={'unhealthy':True,'data_unhealthy':True,'age_minutes':300,'consecutive_failed_runs':3}
        runs=[{'status':'completed','conclusion':'failure','head_sha':'a'*40,'created_at':'2026-12-08T22:00:00Z'}]*3
        self.assertEqual(recovery_decision(diagnosis,runs,now)['reason'],'REPEATED_FAILURE_SAME_SHA_SCHEDULE_ONLY')
        runs[0]=dict(runs[0],head_sha='b'*40)
        self.assertTrue(recovery_decision(diagnosis,runs,now)['dispatch'])

    def test_residual_close_fails_not_false_success(self):
        from test_uzayx_strategy_cash import StrategyCashTests
        x=StrategyCashTests();books,now=x.books()
        books['spark']['tickets'][0]['fill_price']=None
        with self.assertRaisesRegex(ValueError,'CLOSE_ALL_RESIDUAL_EXPOSURE'):
            close.close_books(books,x.market(now),now,'case')

    def test_failure_receipt_is_separate_and_preserves_raw(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp);p=root/'archive/v4-spark-paper-ledger.json'
            p.parent.mkdir()
            raw=json.dumps({'no_real_orders':True,'last_scan_id':'s','tickets':[{'event_id':'t','status':'DATA_GAP','is_real_trade':False,'unrealized_net_usdt':3}]}).encode()
            p.write_bytes(raw)
            receipt=capture(root)
            self.assertEqual(receipt['nonopen_floating'][0]['event_id'],'t')
            self.assertEqual(gzip.decompress((root/'go2b-failure/spark-ledger.json.gz').read_bytes()),raw)
            self.assertEqual(p.read_bytes(),raw)
            self.assertFalse(receipt['publication_valid'])

if __name__=='__main__':unittest.main()
