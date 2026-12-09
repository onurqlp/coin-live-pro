"""GO3 descriptive evaluation; no mutation of the cashbook, rules or source ledger."""
import datetime as dt
import math
import json
from pathlib import Path
from collections import Counter, defaultdict
from statistics import mean, stdev

ARMS=('ORIGINAL','INVERSE','WAIT','NO_TRADE')
H=3600000
# Predeclared before any post-cutoff observations; no winner selection.
FORWARD_START='2026-12-10T00:00:00+00:00'
FORWARD_END='2027-01-07T00:00:00+00:00'
MATURITY_MS=27*H
POLICY='GO3_FIXED_FOUR_ARM_HOLDOUT_V1'

def ms(s):
    try:
        t=dt.datetime.fromisoformat(s.replace('Z','+00:00'))
        return int(t.timestamp()*1000) if t.tzinfo else None
    except (ValueError,TypeError,AttributeError,OverflowError):return None

def finite(x):
    return isinstance(x,(int,float)) and not isinstance(x,bool) and math.isfinite(x)

def arm_reason(arm,kind):
    if not isinstance(arm,dict):return 'MISSING_ARM'
    state=arm.get('status')
    val=arm.get('modeled_net_usdt')
    if kind=='NO_TRADE':
        return None if state=='BENCHMARK' and finite(val) and val==0 else 'INVALID_BENCHMARK'
    if kind=='WAIT' and state=='NO_CONFIRMATION':
        return None if finite(val) and val==0 else 'INVALID_NO_CONFIRMATION'
    if state=='CLOSED':
        return None if finite(val) else 'INVALID_CLOSED_VALUE'
    return str(state or 'MISSING_STATUS')+(':'+str(arm['block_reason']) if arm.get('block_reason') else '')

def four_arm(items,now=None):
    """Same-event common sample; missing source is never zero or a loss."""
    rows=[];excluded=Counter();arm_excluded={k:Counter() for k in ARMS}
    for i in items:
        if now is not None and (not isinstance(i.get('decision_ms'),int) or i['decision_ms']+MATURITY_MS>now):
            excluded['NOT_MATURE_27H']+=1;continue
        reasons=[]
        for k in ARMS:
            reason=arm_reason((i.get('arms') or {}).get(k),k)
            if reason:
                arm_excluded[k][reason]+=1;reasons.append(k+':'+reason)
        if reasons:
            excluded[' | '.join(reasons)]+=1;continue
        rows.append(i)
    n=len(rows);groups=defaultdict(list)
    # Coin/day and UTC day clusters are descriptive dependence controls, not IID.
    for i in rows:groups[i['decision_ms']//86400000].append(i)
    totals={k:round(sum(i['arms'][k]['modeled_net_usdt'] for i in rows),6) if n else None for k in ARMS}
    deltas={}
    for k in ARMS[1:]:
        vals=[mean(i['arms'][k]['modeled_net_usdt']-i['arms']['ORIGINAL']['modeled_net_usdt'] for i in day) for day in groups.values()]
        deltas[k]={'mean_delta_per_event_usdt':round((totals[k]-totals['ORIGINAL'])/n,6) if n else None,
                   'equal_day_mean_delta_usdt':round(mean(vals),6) if vals else None,
                   'day_lower_delta_heuristic_usdt':round(mean(vals)-3.5*stdev(vals)/len(vals)**.5,6) if len(vals)>1 else None}
    return {'eligible_records':len(items),'matched_count':n,'excluded_count':len(items)-n,
            'coverage_pct':round(100*n/len(items),4) if items else None,
            'exclusion_reasons':dict(excluded),'arm_exclusions':{k:dict(v) for k,v in arm_excluded.items()},
            'modeled_totals_usdt':totals,'modeled_means_usdt':{k:round(v/n,6) if n else None for k,v in totals.items()},
            'wait_no_confirmation_count':sum(i['arms']['WAIT']['status']=='NO_CONFIRMATION' for i in rows),
            'coin_day_clusters':len({(i.get('symbol'),i['decision_ms']//86400000) for i in rows}),
            'utc_day_clusters':len(groups),'comparisons':deltas,
            'complete_net_usdt':None,'portfolio_return':False,'statistical_significance_verified':False,'auto_promote':False}

def forward_holdout(items,registry,now,frozen=None):
    if frozen is None:frozen=json.loads(Path(__file__).with_name("turan_go3_holdout.json").read_text(encoding="utf8"))["rules"]
    start,end=ms(FORWARD_START),ms(FORWARD_END)
    eligible=[];exclusions=Counter()
    for i in items:
        d=i.get('decision_ms'); rule=registry.get(i.get('strategy_id'),{})
        if not isinstance(d,int) or not start<=d<end:exclusions['OUTSIDE_FIXED_WINDOW']+=1;continue
        fixed=frozen.get(i.get('strategy_id'),{})
        if not fixed or i.get('strategy_version')!=fixed.get('strategy_version') or i.get('rules_hash')!=fixed.get('strategy_config_hash') or fixed.get('strategy_version')!=rule.get('strategy_version') or fixed.get('strategy_config_hash')!=rule.get('strategy_config_hash'):
            exclusions['NOT_CURRENT_EXACT_RULE']+=1;continue
        if i.get('exchange')!='OKX' or i.get('contract_type')!='USDT-SWAP' or i.get('experiment_policy')!='T-vNext-CHALLENGER-equal-conditions-v1':
            exclusions['WRONG_EXECUTION_DOMAIN']+=1;continue
        if ms(i.get('decision_at'))!=d or ms(i.get('source_available_at')) is None or ms(i.get('source_available_at'))>d:
            exclusions['INVALID_BIRTH_TIME']+=1;continue
        if d>now:exclusions['FUTURE_DECISION']+=1;continue
        # Any terminal timestamp must be strictly after decision and <= as-of.
        if any(a.get('status')=='CLOSED' and (ms(a.get('exit_at')) is None or not d<ms(a['exit_at'])<=now)
               for a in i['arms'].values()):
            exclusions['UNVERIFIED_EXIT_TIME']+=1;continue
        eligible.append(i)
    grouped=defaultdict(list)
    for i in eligible:grouped[i['strategy_id']].append(i)
    rows=[]
    for sid in sorted(frozen):
        if registry.get(sid,{}).get('role')!='ENTRY_HYPOTHESIS':continue
        q=four_arm(grouped[sid],now)
        # Descriptive monitoring only, even after the fixed window matures.
        q.update(strategy_id=sid,strategy_version=frozen[sid]['strategy_version'],
                 rules_hash=frozen[sid]['strategy_config_hash'],
                 state='RULE_CHANGED_REVIEW_ONLY' if any(frozen[sid][k]!=registry[sid].get(k) for k in frozen[sid]) else 'NOT_STARTED' if now<start else 'COLLECTING' if now<end+MATURITY_MS else 'REVIEW_ONLY')
        rows.append(q)
    # Apply the same conservative equivalence contract to the pooled holdout.
    from turan_experiments import _independent_experiment_identity
    dedup={};conflicts=set()
    for i in eligible:
        cohort,event,_=_independent_experiment_identity(i,registry)
        key=(cohort,event)
        old=dedup.get(key)
        if old is not None:
            signature=lambda x:tuple((k,x['arms'].get(k,{}).get('status'),x['arms'].get(k,{}).get('modeled_net_usdt')) for k in ARMS)
            if signature(old)!=signature(i):conflicts.add(key)
        if old is None or str(i.get('experiment_id'))<str(old.get('experiment_id')):dedup[key]=i
    unique=[i for k,i in dedup.items() if k not in conflicts]
    return {'policy':POLICY,'window_start_utc':FORWARD_START,'window_end_exclusive_utc':FORWARD_END,
            'maturity_hours':27,'as_of_ms':now,'selection':'ALL_53_FROZEN_ENTRY_RULES_NO_WINNER_SELECTION','frozen_rule_count':len(frozen),
            'state':'NOT_STARTED' if now<start else 'COLLECTING' if now<end+MATURITY_MS else 'REVIEW_ONLY',
            'eligibility_exclusions':dict(exclusions),'common_sample':four_arm(unique,now),'raw_common_sample':four_arm(eligible,now),
            'deduplicated_record_count':len(dedup),'conflicting_equivalent_events':len(conflicts),
            'by_strategy':rows,'deployment_and_forward_collection_not_yet_proven':True,
            'auto_promote':False,'profit_verified':False}

def capacity_report(items,tickets):
    """Exact frozen signal-to-primary-ticket join; unmatched never means blocked."""
    fields=('strategy_id','strategy_version','signal_id','evaluation_id','snapshot_id','cycle_id','source_scan_id','exchange','contract_type')
    def key(row,rule_key,event_key,side_key):
        a=tuple(row.get(k) for k in fields)+(row.get(rule_key),row.get(event_key),row.get('symbol'),row.get(side_key))
        return a if all(isinstance(v,str) and v for v in a) else None
    index=defaultdict(list)
    for t in tickets:
        if t.get('is_real_trade') is not False:continue
        k=key(t,'strategy_config_hash','strategy_event_id','side')
        if k:index[k].append(t)
    groups=defaultdict(list);counts=Counter();by=defaultdict(Counter);blocked=Counter();used=set()
    for i in items:
        k=key(i,'rules_hash','event_id','direction')
        matches=index.get(k,[]) if k else []
        if len(matches)>1:state='AMBIGUOUS_TICKET'
        elif len(matches)!=1:state='NO_EXACT_PRIMARY_TICKET'
        else:
            t=matches[0];tid=t.get('event_id')
            if not tid or tid in used:state='AMBIGUOUS_TICKET'
            else:
                used.add(tid);status=t.get('status')
                state='FILLED' if status in ('OPEN','CLOSED') else 'CAPACITY_BLOCKED' if status=='CAPACITY_BLOCKED' else 'OTHER_UNFILLED'
                if state=='CAPACITY_BLOCKED':blocked[str(t.get('valuation_status') or 'UNKNOWN')]+=1
        counts[state]+=1;by[i.get('strategy_id')][state]+=1;groups[state].append(i)
    # Compare counterfactual research arms inside each observed selection stratum,
    # not the cash PnL, and not as causal proof of capacity bias.
    return {'schema':'turan.capacity.audit.v1','experiment_count':len(items),'status_counts':dict(counts),
            'capacity_block_reasons':dict(blocked),'by_strategy':[{'strategy_id':sid,'counts':dict(c)} for sid,c in sorted(by.items())],
            'strata':{s:four_arm(groups[s]) for s in ('FILLED','CAPACITY_BLOCKED','OTHER_UNFILLED')},
            'paper_ticket_count':len(tickets),'matched_primary_tickets':len(used),
            'join':'EXACT_FROZEN_SIGNAL_EVALUATION_SNAPSHOT_CYCLE_SCAN_RULE_EVENT_VENUE_SYMBOL_DIRECTION',
            'causal_bias_estimate':None,'no_cash_pnl_mixing':True,'auto_promote':False}
