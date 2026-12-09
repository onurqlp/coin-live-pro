"""GO2A: filled exposure must survive an unverified candle gap."""
import copy
import sys
import unittest
from pathlib import Path
from test_v4_spark_paper import paper, docs, bar, NOW
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import uzayx_pnl_report as pnl
from test_uzayx_pnl_report import fixture

class CashGapRegression(unittest.TestCase):
    def opened(self, partial=False):
        e,m=docs(); l,_=paper.advance({},e,m,NOW,{})
        first=(NOW//paper.BAR+1)*paper.BAR
        t=l['tickets'][0]
        high=t['tp1']+.01 if partial else 100.3
        l,p=paper.advance(l,{**e,'scan_id':'fill','candidates':[]},m,
            first+paper.BAR+5000,{'BTCUSDT':[bar(first,100,high,99.8,100.2)]})
        self.assertEqual(l['tickets'][0]['status'],'OPEN')
        self.assertNotEqual(l['tickets'][0]['unrealized_net_usdt'],0)
        self.assertEqual(len(l['tickets'][0]['exits']),int(partial))
        return e,m,l,p,first

    def reconcile(self,l,p):
        _,_,manifest,bank=fixture()
        manifest.update(scan_id=p['scan_id'],finished_at_utc=p['updated_at'])
        return pnl.build(l,p,manifest,bank)

    def step(self,e,m,l,first,bars,scan='gap',now=None):
        return paper.advance(copy.deepcopy(l),{**e,'scan_id':scan,'candidates':[]},m,
            now or first+3*paper.BAR+5000,{'BTCUSDT':bars})

    def test_gap_preserves_filled_position_cash_and_reconciliation(self):
        for partial in (False,True):
            with self.subTest(partial=partial):
                e,m,l,p,first=self.opened(partial)
                before=copy.deepcopy(l['tickets'][0])
                out,pub=self.step(e,m,l,first,[bar(first+2*paper.BAR)])
                t=out['tickets'][0]
                # Reproduce the production guard, not merely a status mismatch.
                report=self.reconcile(out,pub)
                self.assertEqual(t['status'],'OPEN')
                self.assertEqual(t['valuation_status'],'STALE_MARK_NO_BACKFILL')
                for k in ('remaining_qty','remaining_notional_usdt','realized_net_usdt',
                    'unrealized_net_usdt','fees_estimated_usdt','exits','last_processed_ms','mark_price'):
                    self.assertEqual(t[k],before[k],k)
                self.assertEqual(pub['summary']['open_reference_exposure_usdt'],
                                 p['summary']['open_reference_exposure_usdt'])
                self.assertEqual(report['open_count'],1)
                self.assertAlmostEqual(report['equity_usdt'],p['summary']['virtual_equity_usdt'],4)
                self.assertEqual(len(pub['open_positions']),1)
                self.assertEqual(t['data_gap_expected_bar_ms'],first+paper.BAR)
                self.assertEqual(pub['summary']['stale_open_count'],1)
                self.assertEqual(report['stale_open_count'],1)
                self.assertFalse(report['open_marks_complete'])

    def test_gap_repeated_and_recovered_without_duplicate_exit(self):
        e,m,l,p,first=self.opened(True)
        future=bar(first+2*paper.BAR,100.1,100.3,99.8,100.2)
        gap,pub=self.step(e,m,l,first,[future])
        repeat,pub2=self.step(e,m,gap,first,[future],scan='gap-repeat')
        self.assertEqual(gap['tickets'],repeat['tickets'])
        self.assertEqual(pub['summary'],pub2['summary'])
        # Later bars cannot be processed until the missing closed bar is supplied.
        missing=bar(first+paper.BAR,100.1,100.3,99.8,100.2)
        recovered,public=self.step(e,m,repeat,first,[missing,future],scan='recovered')
        t=recovered['tickets'][0]
        self.assertEqual(t['status'],'OPEN')
        self.assertEqual(t['valuation_status'],'VERIFIED_FUTURE_5M')
        self.assertEqual(t['last_processed_ms'],first+2*paper.BAR)
        self.assertNotIn('data_gap_expected_bar_ms',t)
        self.assertEqual(len(t['exits']),1)
        self.assertEqual(public['summary']['stale_open_count'],0)
        self.assertTrue(self.reconcile(recovered,public)['open_marks_complete'])

    def test_invalid_expected_candle_is_stale_not_a_fill(self):
        e,m,l,p,first=self.opened()
        invalid=bar(first+paper.BAR);invalid['c']=None
        out,pub=self.step(e,m,l,first,[invalid,bar(first+2*paper.BAR)])
        t=out['tickets'][0]
        self.assertEqual(t['status'],'OPEN')
        self.assertEqual(t['last_processed_ms'],first)
        self.assertEqual(t['data_gap_expected_bar_ms'],first+paper.BAR)
        self.assertEqual(t['exits'],[])
        self.reconcile(out,pub)

    def test_stale_without_any_new_bars_and_contiguous_stop(self):
        e,m,l,p,first=self.opened()
        gap,pub=self.step(e,m,l,first,[],now=first+8*paper.BAR)
        self.assertEqual(gap['tickets'][0]['valuation_status'],'STALE_MARK_NO_BACKFILL')
        self.assertEqual(pub['summary']['stale_open_count'],1)
        stop=bar(first+paper.BAR,100,100.2,98,99)
        out,pub=self.step(e,m,gap,first,[stop],scan='stop',now=first+8*paper.BAR)
        self.assertEqual(out['tickets'][0]['status'],'CLOSED')
        self.assertEqual(out['tickets'][0]['unrealized_net_usdt'],0)
        self.assertEqual(pub['summary']['stale_open_count'],0)
        self.reconcile(out,pub)

    def test_opposite_exit_waits_for_missing_bar_then_closes_once(self):
        e,m,l,p,first=self.opened(True)
        l['tickets'][0]['opposition_close_after_ms']=first+2*paper.BAR
        future=bar(first+2*paper.BAR,100.1,100.3,99.8,100.2)
        gap,pub=self.step(e,m,l,first,[future])
        self.assertEqual(gap['tickets'][0]['status'],'OPEN')
        self.assertEqual(pub['opposite_pending_count'],1)
        self.assertEqual(len(gap['tickets'][0]['exits']),1)
        missing=bar(first+paper.BAR,100.1,100.3,99.8,100.2)
        out,pub=self.step(e,m,gap,first,[missing,future],scan='opposite')
        t=out['tickets'][0]
        self.assertEqual(t['status'],'CLOSED')
        self.assertEqual(t['outcome'],'OPPOSITE_SIGNAL_EXIT')
        self.assertEqual(len(t['exits']),2)
        self.assertEqual(t['unrealized_net_usdt'],0)
        replay,_=self.step(e,m,out,first,[missing,future],scan='opposite-repeat')
        self.assertEqual(out['tickets'],replay['tickets'])
        self.reconcile(out,pub)

    def test_mark_quality_cannot_be_reported_as_complete_when_stale(self):
        e,m,l,p,first=self.opened()
        out,pub=self.step(e,m,l,first,[bar(first+2*paper.BAR)])
        pub['summary']['open_marks_complete']=True
        with self.assertRaisesRegex(ValueError,'PNL_OPEN_MARK_QUALITY_MISMATCH'):
            self.reconcile(out,pub)

    def test_nonopen_floating_guard_still_refuses_corrupt_ticket(self):
        a,b,c,d=fixture();a['tickets'][1]['status']='DATA_GAP'
        with self.assertRaisesRegex(ValueError,'PNL_NONOPEN_FLOATING'):
            pnl.build(a,b,c,d)

if __name__=='__main__':unittest.main()
