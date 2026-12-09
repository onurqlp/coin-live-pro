import copy,sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine'))
import turan_experiments as exp
import turan_evaluation as ev
import uzayx_adaptive as ad

def row(sid='T060',id='a',d=None):
    d=ev.ms(ev.FORWARD_START)+3600000 if d is None else d
    return dict(experiment_id=id,strategy_id=sid,strategy_version='v2',rules_hash='r'+sid,
        symbol='BTCUSDT',direction='LONG',exchange='OKX',contract_type='USDT-SWAP',
        experiment_policy=exp.POLICY,decision_ms=d,decision_at=exp.iso(d),source_available_at=exp.iso(d-1000),
        episode_id='ep',event_id='evt',signal_id='sig'+sid,evaluation_id='eval'+sid,snapshot_id='snap',
        cycle_id='cycle',source_scan_id='scan',reference_price=100,atr_pct=1,spread_bps=2,
        arms={'ORIGINAL':{'status':'CLOSED','modeled_net_usdt':-1,'exit_at':exp.iso(d+3600000)},
              'INVERSE':{'status':'CLOSED','modeled_net_usdt':2,'exit_at':exp.iso(d+3600000)},
              'WAIT':{'status':'NO_CONFIRMATION','modeled_net_usdt':0},
              'NO_TRADE':{'status':'BENCHMARK','modeled_net_usdt':0}})

def registry():
    return {s:dict(id=s,role='ENTRY_HYPOTHESIS',strategy_version='v2',strategy_config_hash='r'+s,equivalence_group='same') for s in ('T060','T154')}

class Go3Tests(unittest.TestCase):
    def test_common_four_arms_never_zero_fill_missing(self):
        a=row();b=row(id='b');b['arms']['WAIT']={'status':'SOURCE_GAP','modeled_net_usdt':None}
        result=ev.four_arm([a,b])
        self.assertEqual(result['matched_count'],1)
        self.assertEqual(result['modeled_totals_usdt'],{'ORIGINAL':-1,'INVERSE':2,'WAIT':0,'NO_TRADE':0})
        self.assertEqual(result['wait_no_confirmation_count'],1)
        self.assertEqual(result['arm_exclusions']['WAIT']['SOURCE_GAP'],1)
        self.assertIsNone(ev.four_arm([b])['modeled_totals_usdt']['NO_TRADE'])

    def test_replay_equivalence_and_conflict_are_not_new_evidence(self):
        a=row();b=row('T154','b')
        for x in (a,b):
            x.pop('event_id');x.update(exchange='BINANCE',source_hash='immutable-archive',split='HOLDOUT')
        q=exp.report_results([a,b],registry())
        self.assertEqual(q['independent_experiment_count'],1)
        self.assertEqual(q['duplicate_equivalent_records'],1)
        self.assertEqual(q['independent_cohorts'][0]['four_arm_common']['matched_count'],1)
        b['arms']['INVERSE']['modeled_net_usdt']=3
        q=exp.report_results([a,b],registry())
        self.assertEqual(q['conflicting_equivalent_events'],1)
        self.assertEqual(q['independent_cohorts'][0]['four_arm_common']['matched_count'],0)
        self.assertEqual(q['independent_cohorts'][0]['duplicate_equivalent_records'],1)

    def test_holdout_is_frozen_mature_and_no_promotion(self):
        a=row();b=row('T154','b');r=registry()
        now=a['decision_ms']+28*3600000
        frozen={k:{f:v[f] for f in ('strategy_version','strategy_config_hash')} for k,v in r.items()}
        self.assertEqual(ev.forward_holdout([a,b],r,a['decision_ms']+2*3600000,frozen)['common_sample']['matched_count'],0)
        q=ev.forward_holdout([a,b],r,now,frozen)
        self.assertEqual(q['common_sample']['matched_count'],1)
        self.assertEqual(q['raw_common_sample']['matched_count'],2)
        self.assertFalse(q['auto_promote'])
        r['T060']['strategy_config_hash']='new'
        self.assertEqual(ev.forward_holdout([a],r,now,frozen)['eligibility_exclusions']['NOT_CURRENT_EXACT_RULE'],1)

    def test_capacity_matches_exact_chain_and_never_assigns_unknown(self):
        a=row();b=row('T154','b')
        t={k:a[k] for k in ('strategy_id','strategy_version','signal_id','evaluation_id','snapshot_id','cycle_id','source_scan_id','exchange','contract_type','symbol')}
        t.update(strategy_config_hash=a['rules_hash'],strategy_event_id=a['event_id'],side=a['direction'],event_id='ticket',is_real_trade=False,status='CAPACITY_BLOCKED',valuation_status='RISK_GATE')
        q=ev.capacity_report([a,b],[t])
        self.assertEqual(q['status_counts'],{'CAPACITY_BLOCKED':1,'NO_EXACT_PRIMARY_TICKET':1})
        self.assertEqual(q['strata']['CAPACITY_BLOCKED']['matched_count'],1)
        self.assertIsNone(q['causal_bias_estimate'])
        self.assertEqual(ev.capacity_report([a],[t,dict(t,event_id='duplicate')])['status_counts'],{'AMBIGUOUS_TICKET':1})

    def test_forecast_strict_timestamps_and_exclusion_reasons(self):
        a={'key':'k','no_backfilled_prediction':True,'predicted_at_utc':'2026-12-10T00:00:00Z',
           'prediction':{'expected_paper_return_pct':1},'outcome':{'baseline_return_pct':2,'trade_closed_at_utc':'2026-12-10T01:00:00Z','settled_at_utc':'2026-12-10T02:00:00Z'}}
        b=copy.deepcopy(a);b['key']='bad';b['predicted_at_utc']='2026-12-10T03:00:00Z'
        q=ad.forecast_quality([a,b,{'outcome':None}])
        self.assertEqual(q['paired_count'],2)
        self.assertEqual(q['strict_prospective']['paired_count'],1)
        self.assertEqual(q['exclusion_reasons']['PENDING_OUTCOME'],1)

if __name__=='__main__':unittest.main()
