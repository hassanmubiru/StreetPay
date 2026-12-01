import { effect } from '@streetui/reactivity';
import { ui } from '@streetui/core';
import { BrowserDOMRenderer } from '@streetui/renderer-dom';
import { createApp } from '@streetui/runtime';
import { AEVUM_EXPLORER_URL } from '@streetpay/shared';
import {
  currentView, walletState, policies, suppliers, paymentRequests,
  transactions, currentBusiness, connectWallet, switchToAevum, type AppView,
} from './state/app.state.js';
import { api } from './api/client.js';

// ─── micro state ─────────────────────────────────────────────────────────────
let _msg = ''; let _msgCls = 'toast t-ok'; let _busy = false;

function toast(m: string, t: 'ok'|'err'|'info' = 'ok') {
  _msg = m; _msgCls = `toast t-${t}`; rerender();
  setTimeout(() => { _msg = ''; rerender(); }, 3500);
}
async function run<T>(fn: () => Promise<T>): Promise<T|undefined> {
  _busy = true; rerender();
  try { return await fn(); }
  catch (e) { toast(String(e),'err'); return undefined; }
  finally { _busy = false; rerender(); }
}

// ─── utils ────────────────────────────────────────────────────────────────────
const cut = (s: string, a=6, b=4) => s?.length>a+b+3 ? `${s.slice(0,a)}…${s.slice(-b)}` : (s||'—');

function bStatus(s: string) {
  const u = s?.toUpperCase()??'';
  const c = u==='CONFIRMED'||u==='ACTIVE' ? 'b-g'
          : u==='SUBMITTED'||u==='PENDING' ? 'b-b'
          : u==='PENDING_FUNDING'           ? 'b-a'
          : (u==='FAILED'||u==='REVOKED'||u==='EXPIRED') ? 'b-r'
          : 'b-m';
  return ui.span({className:`b ${c}`}, s);
}
function bDec(d: string) {
  return ui.span({className:`b ${d==='APPROVED'?'b-g':'b-r'}`}, d);
}

// ─── sidebar ──────────────────────────────────────────────────────────────────
const VIEWS: Array<{v:AppView; label:string; icon:string}> = [
  {v:'dashboard',    label:'Overview',      icon:'▤'},
  {v:'wallet',       label:'Wallet',        icon:'◈'},
  {v:'policies',     label:'Policies',      icon:'◫'},
  {v:'suppliers',    label:'Suppliers',     icon:'◭'},
  {v:'payments',     label:'Payments',      icon:'↗'},
  {v:'transactions', label:'Transactions',  icon:'◳'},
  {v:'activity',     label:'Agent',         icon:'⚡'},
];

function Sidebar() {
  const cur = currentView.value;
  const biz = currentBusiness.value;
  const ws  = walletState.value;
  return ui.div({className:'s'},
    ui.div({className:'s-logo'},
      ui.span({className:'s-mark'}, 'S'),
      'StreetPay',
    ),
    ui.nav({className:'s-nav'},
      ...VIEWS.map(({v,label,icon}) =>
        ui.button({
          className: v===cur ? 's-item on' : 's-item',
          onClick: () => { currentView.set(v); void loadView(v); },
        },
          ui.span({className:'s-icon'}, icon), label,
        )
      ),
    ),
    ui.div({className:'s-foot'},
      ui.div({className:'s-foot-name'}, biz?.name ?? 'No business'),
      ui.div({className:'s-chain'},
        ui.span({className:'s-chain-dot'}),
        ws.isCorrectNetwork ? 'Aevum · 44005' : 'Disconnected',
      ),
    ),
  );
}

// ─── Overview (Dashboard) ─────────────────────────────────────────────────────
function Overview() {
  const conf = paymentRequests.value.filter(r=>r.status==='CONFIRMED');
  const paid = conf.reduce((s,r)=>s+parseFloat(r.amount||'0'), 0).toFixed(2);
  const ap   = policies.value.filter(p=>p.status==='ACTIVE').length;
  const as_  = suppliers.value.filter(s=>s.authorized).length;
  const txs  = transactions.value;

  return ui.div({},
    // Page header
    ui.div({className:'ph'},
      ui.div({},
        ui.div({className:'ph-t'}, 'Overview'),
        ui.div({className:'ph-s'}, 'Aevum Testnet · tUSD8'),
      ),
    ),

    // Metrics
    ui.div({className:'strip'},
      Cell('Paid out',    paid, 'tUSD8', `${conf.length} confirmed`),
      Cell('Policies',    String(ap), '',     `${policies.value.length} total`),
      Cell('Suppliers',   String(as_), '',    'authorized'),
      Cell('Requests',    String(paymentRequests.value.length), '', `${conf.length} confirmed`),
    ),

    // Recent txns
    ui.div({className:'sec'},
      ui.div({className:'sec-h'}, 'Recent transactions'),
      ui.div({className:'box'},
        txs.length===0
          ? ui.div({className:'empty'}, 'No transactions yet. Fund a policy and submit a payment request.')
          : ui.div({className:'ox'},
              ui.table({className:'tbl'},
                ui.thead({},
                  ui.tr({},
                    ui.th({},'Tx hash'), ui.th({},'Status'), ui.th({},'Block'), ui.th({},''),
                  )
                ),
                ui.tbody({},
                  ...txs.slice(0,8).map(tx=>
                    ui.tr({},
                      ui.td({className:'tc-mono'}, cut(tx.txHash,10,8)),
                      ui.td({}, bStatus(tx.status)),
                      ui.td({className:'tc-mono'}, String(tx.blockNumber??'—')),
                      ui.td({},
                        ui.a({href:`${AEVUM_EXPLORER_URL}/tx/${tx.txHash}`,target:'_blank',rel:'noopener noreferrer',
                          style:'font-size:11px;color:var(--dim);'}, '↗ explorer'),
                      ),
                    )
                  )
                )
              )
            ),
      ),
    ),
  );
}

function Cell(k: string, v: string, u: string, s: string) {
  return ui.div({className:'strip-cell'},
    ui.div({className:'strip-k'}, k),
    ui.div({className:'strip-v'},
      v,
      u ? ui.span({className:'strip-u'}, u) : ui.span({}),
    ),
    ui.div({className:'strip-s'}, s),
  );
}

// ─── Wallet ───────────────────────────────────────────────────────────────────
function WalletView() {
  const ws  = walletState.value;
  const biz = currentBusiness.value;
  let nameVal = '';

  return ui.div({},
    ui.div({className:'ph'},
      ui.div({},
        ui.div({className:'ph-t'}, 'Wallet'),
        ui.div({className:'ph-s'}, 'Chain 44005 · tUSD8'),
      ),
      !ws.connected
        ? ui.button({className:'btn btn-p', onClick:()=>void connectWallet()}, 'Connect wallet')
        : ui.span({}),
    ),

    ws.error && !ws.isCorrectNetwork
      ? ui.div({className:'alert al-y'},
          '⚠',
          ui.span({}, 'Wrong network — switch to Aevum Testnet (chain 44005)'),
          ui.button({className:'btn btn-sm btn-o', style:'margin-left:auto;', onClick:()=>void switchToAevum()}, 'Switch'),
        )
      : ui.span({}),

    ws.connected
      ? ui.div({className:'sec'},
          ui.div({className:'sec-h'}, 'Connected'),
          ui.div({className:'box'},
            ui.div({style:'padding:14px 16px;display:flex;align-items:center;justify-content:space-between;'},
              ui.div({style:'font-size:12px;font-weight:500;color:var(--soft);'}, ws.isCorrectNetwork ? 'Aevum Testnet' : `Chain ${ws.chainId}`),
              ws.isCorrectNetwork
                ? ui.span({className:'b b-g'}, 'Connected')
                : ui.span({className:'b b-r'}, 'Wrong network'),
            ),
            ui.div({className:'w-addr'}, ws.address),
            ui.div({className:'w-bal'},
              ui.div({className:'w-bal-cell'},
                ui.div({className:'w-k'}, 'tUSD8'),
                ui.div({className:'w-v'}, ws.tusd8Balance),
              ),
              ui.div({className:'w-bal-cell'},
                ui.div({className:'w-k'}, 'tQDAY gas'),
                ui.div({className:'w-v'}, ws.gasBalance),
              ),
            ),
          ),
        )
      : ui.div({className:'sec'},
          ui.div({className:'box'}, ui.div({className:'empty'}, 'Connect an EVM wallet to manage payments.')),
        ),

    ui.div({className:'sec'},
      ui.div({className:'sec-h'}, 'Business'),
      ui.div({className:'box'},
        biz
          ? ui.div({style:'padding:14px 16px;'},
              ui.div({style:'font-size:13px;font-weight:600;color:var(--text);'}, biz.name),
              ui.div({className:'tc-mono', style:'margin-top:4px;'}, biz.id),
            )
          : ui.div({style:'padding:16px;'},
              ui.div({className:'f-group'},
                ui.label({className:'f-label'}, 'Business name'),
                ui.input({type:'text', placeholder:'Acme Corp', className:'f-input',
                  onInput:(e)=>{nameVal=(e.target as HTMLInputElement).value;}}),
              ),
              ui.button({
                className:'btn btn-p',
                onClick:async()=>{
                  const w=walletState.value;
                  if(!w.connected){toast('Connect wallet first','info');return;}
                  const b=await run(()=>api.createBusiness({walletAddress:w.address,name:nameVal}));
                  if(b){currentBusiness.set(b);toast('Business registered');}
                },
              }, 'Register'),
            ),
      ),
    ),
  );
}

// ─── Policies ─────────────────────────────────────────────────────────────────
function PoliciesView() {
  return ui.div({},
    ui.div({className:'ph'},
      ui.div({},
        ui.div({className:'ph-t'}, 'Policies'),
        ui.div({className:'ph-s'}, 'On-chain agent spending limits'),
      ),
      ui.button({className:'btn btn-p', onClick:newPolicy}, '+ New'),
    ),

    ui.div({className:'box'},
      policies.value.length===0
        ? ui.div({className:'empty'}, 'No policies. Create one to authorize an agent to execute payments within defined limits.')
        : ui.div({},
            ...policies.value.map(p=>{
              const funded=parseFloat((p as unknown as Record<string,string>)['fundedAmount']||'0');
              const budget=parseFloat(p.totalBudget||'1');
              const pct=Math.min(100,Math.round(funded/budget*100));
              const cpid=String((p as unknown as Record<string,string>)['contractPolicyId']??'—');
              return ui.div({className:'pc'},
                ui.div({className:'pc-top'},
                  ui.div({},
                    ui.div({className:'pc-name'}, p.name??'Unnamed'),
                    ui.div({className:'pc-cid'}, `contract id: ${cpid}`),
                  ),
                  bStatus(p.status),
                ),
                ui.div({className:'pc-meta'},
                  ui.div({},
                    ui.div({className:'pc-k'}, 'Max / tx'),
                    ui.div({className:'pc-v'}, `${p.maxPaymentAmount} tUSD8`),
                  ),
                  ui.div({},
                    ui.div({className:'pc-k'}, 'Budget'),
                    ui.div({className:'pc-v'}, `${p.totalBudget} tUSD8`),
                  ),
                  ui.div({},
                    ui.div({className:'pc-k'}, 'Funded'),
                    ui.div({className:'pc-v', style:`color:${funded>0?'var(--green)':'var(--soft)'}`}, `${(p as unknown as Record<string,string>)['fundedAmount']??'0'} tUSD8`),
                    ui.div({className:'prog'}, ui.div({className:'prog-f', style:`width:${pct}%`})),
                  ),
                  ui.div({},
                    ui.div({className:'pc-k'}, 'Expires'),
                    ui.div({className:'pc-v', style:'font-size:12px;'}, new Date(p.expiryAt).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})),
                  ),
                ),
                ui.div({className:'pc-foot'},
                  p.status==='PENDING_FUNDING'
                    ? ui.button({className:'btn btn-sm btn-p',
                        onClick:async()=>{
                          const a=prompt('Amount (tUSD8):'); if(!a)return;
                          const r=await run(()=>api.fundPolicy(p.id,a));
                          if(r){toast(`Funded ${a} tUSD8`);await rPolicies();rerender();}
                        },
                      }, 'Fund')
                    : ui.span({}),
                  p.status==='ACTIVE'
                    ? ui.button({className:'btn btn-sm btn-d',
                        onClick:async()=>{
                          if(!confirm('Revoke? The agent will be blocked immediately.'))return;
                          await run(()=>api.revokePolicy(p.id));
                          toast('Revoked','info');await rPolicies();rerender();
                        },
                      }, 'Revoke')
                    : ui.span({}),
                ),
              );
            })
          ),
    ),
  );
}

function newPolicy() {
  const biz=currentBusiness.value;
  if(!biz){toast('Register a business first','info');return;}
  const ag=prompt('Agent wallet address:'); if(!ag)return;
  const mx=prompt('Max per payment (tUSD8):','10'); if(!mx)return;
  const bg_=prompt('Total budget (tUSD8):','50'); if(!bg_)return;
  const hr=parseInt(prompt('Expiry hours:','24')??'24',10);
  const nm=prompt('Policy name:','Supplier Payments')??'Supplier Payments';
  void run(()=>api.createPolicy({businessId:biz.id,agentAddress:ag,maxPaymentAmount:mx,totalBudget:bg_,expiryHours:hr,name:nm}))
    .then(async p=>{if(p){toast('Policy created');await rPolicies();rerender();}});
}

// ─── Suppliers ────────────────────────────────────────────────────────────────
function SuppliersView() {
  return ui.div({},
    ui.div({className:'ph'},
      ui.div({},
        ui.div({className:'ph-t'}, 'Suppliers'),
        ui.div({className:'ph-s'}, 'Authorized payment recipients'),
      ),
      ui.button({className:'btn btn-p',
        onClick:()=>{
          const biz=currentBusiness.value;
          if(!biz){toast('Register business first','info');return;}
          const nm=prompt('Name:'); if(!nm)return;
          const wa=prompt('Wallet address (0x...):'); if(!wa)return;
          void run(()=>api.createSupplier({businessId:biz.id,name:nm,walletAddress:wa}))
            .then(async s=>{if(s){toast(`"${s.name}" added`);await rSuppliers();rerender();}});
        },
      }, '+ Add'),
    ),

    ui.div({className:'box'},
      suppliers.value.length===0
        ? ui.div({className:'empty'}, 'No suppliers. Add wallet addresses that the agent is authorized to pay.')
        : ui.div({},
            ...suppliers.value.map(s=>
              ui.div({className:'row'},
                ui.div({},
                  ui.div({className:'row-main'}, s.name),
                  ui.div({className:'row-sub tc-mono'}, cut(s.walletAddress,10,8)),
                ),
                ui.div({style:'display:flex;align-items:center;gap:8px;'},
                  s.authorized ? ui.span({className:'b b-g'},'authorized') : ui.span({className:'b b-m'},'removed'),
                  ui.button({className:'btn btn-xs btn-gh',
                    onClick:async()=>{
                      if(!confirm('Remove?'))return;
                      await run(()=>api.deleteSupplier(s.id));
                      toast('Removed','info');await rSuppliers();rerender();
                    },
                  }, 'Remove'),
                ),
              )
            )
          ),
    ),
  );
}

// ─── Payments ─────────────────────────────────────────────────────────────────
function PaymentsView() {
  const ap=policies.value.filter(p=>p.status==='ACTIVE');
  const as_=suppliers.value.filter(s=>s.authorized);
  const reqs=paymentRequests.value;
  return ui.div({},
    ui.div({className:'ph'},
      ui.div({},
        ui.div({className:'ph-t'}, 'Payments'),
        ui.div({className:'ph-s'}, 'Create requests · agent evaluates & executes'),
      ),
      ui.button({className:'btn btn-p',
        onClick:()=>{
          const biz=currentBusiness.value;
          if(!biz){toast('Register business','info');return;}
          if(!ap.length){toast('Need an active funded policy','info');return;}
          if(!as_.length){toast('Need at least one supplier','info');return;}
          const pi=prompt(`Policy:\n${ap.map(p=>`${p.name}  →  ${p.id}`).join('\n')}`,ap[0]?.id??'');
          if(!pi)return;
          const si=prompt(`Supplier:\n${as_.map(s=>`${s.name}  →  ${s.id}`).join('\n')}`,as_[0]?.id??'');
          if(!si)return;
          const am=prompt('Amount (tUSD8):','5'); if(!am)return;
          const ref=prompt('Reference:',`INV-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-001`);
          if(!ref)return;
          void run(()=>api.createPaymentRequest({businessId:biz.id,policyId:pi.trim(),supplierId:si.trim(),amount:am,reference:ref}))
            .then(async r=>{if(r){toast('Request created');await rPayments();rerender();}});
        },
      }, '+ New request'),
    ),

    ui.div({className:'box'},
      reqs.length===0
        ? ui.div({className:'empty'}, 'No requests. Create one — the agent will pick it up and evaluate it against the spending policy.')
        : ui.div({className:'ox'},
            ui.table({className:'tbl'},
              ui.thead({},
                ui.tr({},
                  ui.th({},'Reference'), ui.th({},'Amount'), ui.th({},'Supplier'),
                  ui.th({},'Decision'), ui.th({},'Status'), ui.th({},''),
                )
              ),
              ui.tbody({},
                ...reqs.map(r=>
                  ui.tr({},
                    ui.td({className:'tc-mono'}, r.reference),
                    ui.td({style:'font-weight:600;color:var(--text);font-size:13px;'}, `${r.amount} tUSD8`),
                    ui.td({style:'font-size:11px;color:var(--dim);'}, (r as unknown as Record<string,string>)['supplierName']??cut(r.supplierId)),
                    ui.td({}, r.agentDecision ? bDec(r.agentDecision) : ui.span({style:'color:var(--dim);font-size:11px;'},'—')),
                    ui.td({}, bStatus(r.status)),
                    ui.td({},
                      r.status==='PENDING'
                        ? ui.button({className:'btn btn-xs btn-p',
                            onClick:async()=>{
                              const res=await run(()=>api.executePayment(r.id)) as Record<string,string>|undefined;
                              if(res){
                                res['agentDecision']==='APPROVED'
                                  ? toast(`Submitted · ${cut(res['txHash']??'',10,8)}`)
                                  : toast(`Rejected: ${(res['rejectionReason']??'').replace(/_/g,' ')}`,'err');
                                await rPayments();rerender();
                              }
                            },
                          }, 'Execute')
                        : r.rejectionReason
                          ? ui.span({style:'font-size:10px;color:var(--red);'}, r.rejectionReason.replace(/_/g,' '))
                          : ui.span({style:'color:var(--dim);font-size:11px;'},'—'),
                    ),
                  )
                )
              )
            )
          ),
    ),
  );
}

// ─── Transactions ─────────────────────────────────────────────────────────────
function TxView() {
  const txs=transactions.value;
  return ui.div({},
    ui.div({className:'ph'},
      ui.div({},
        ui.div({className:'ph-t'}, 'Transactions'),
        ui.div({className:'ph-s'}, 'On-chain confirmed payments'),
      ),
    ),
    ui.div({className:'box'},
      txs.length===0
        ? ui.div({className:'empty'}, 'No transactions yet.')
        : ui.div({className:'ox'},
            ui.table({className:'tbl'},
              ui.thead({},
                ui.tr({},
                  ui.th({},'Tx hash'), ui.th({},'Status'), ui.th({},'Block'), ui.th({},'Confirmed'), ui.th({},''),
                )
              ),
              ui.tbody({},
                ...txs.map(tx=>
                  ui.tr({},
                    ui.td({className:'tc-mono'}, cut(tx.txHash,10,8)),
                    ui.td({}, bStatus(tx.status)),
                    ui.td({className:'tc-mono'}, String(tx.blockNumber??'—')),
                    ui.td({style:'font-size:11px;color:var(--dim);'}, tx.confirmedAt ? new Date(tx.confirmedAt).toLocaleString() : '—'),
                    ui.td({},
                      ui.a({href:`${AEVUM_EXPLORER_URL}/tx/${tx.txHash}`,target:'_blank',rel:'noopener noreferrer',
                        style:'font-size:11px;color:var(--dim);'}, '↗ explorer'),
                    ),
                  )
                )
              )
            )
          ),
    ),
  );
}

// ─── Agent ────────────────────────────────────────────────────────────────────
function AgentView() {
  const all=paymentRequests.value;
  const ap=all.filter(r=>r.agentDecision==='APPROVED').length;
  const rj=all.filter(r=>r.agentDecision==='REJECTED').length;
  const pe=all.filter(r=>!r.agentDecision).length;

  return ui.div({},
    ui.div({className:'ph'},
      ui.div({},
        ui.div({className:'ph-t'}, 'Agent'),
        ui.div({className:'ph-s'}, 'Autonomous evaluation log · policy enforcement'),
      ),
    ),

    ui.div({className:'strip', style:'margin-bottom:20px;'},
      Cell('Approved', String(ap),'','payments executed'),
      Cell('Rejected', String(rj),'','policy blocks'),
      Cell('Pending',  String(pe),'','awaiting agent'),
      Cell('Total',    String(all.length),'','requests'),
    ),

    all.length===0
      ? ui.div({className:'box'}, ui.div({className:'empty'}, 'No requests yet. Create a payment request and the agent will evaluate it here.'))
      : ui.div({className:'box'},
          ...all.slice(0,25).map(r=>{
            const col = r.agentDecision==='APPROVED' ? 'var(--green)' : r.agentDecision==='REJECTED' ? 'var(--red)' : 'var(--amber)';
            return ui.div({className:'act-row'},
              ui.span({className:'act-dot', style:`background:${col};`}),
              ui.div({style:'flex:1;min-width:0;'},
                ui.div({style:'display:flex;align-items:center;justify-content:space-between;gap:8px;'},
                  ui.div({style:'display:flex;align-items:center;gap:10px;'},
                    ui.span({className:'act-ref'}, r.reference),
                    ui.span({style:'font-size:12px;font-weight:600;color:var(--text);'}, `${r.amount} tUSD8`),
                  ),
                  ui.div({style:'display:flex;align-items:center;gap:5px;flex-shrink:0;'},
                    r.agentDecision ? bDec(r.agentDecision) : ui.span({className:'b b-a'},'PENDING'),
                    bStatus(r.status),
                  ),
                ),
                ui.div({className:'act-meta'},
                  `Supplier: ${(r as unknown as Record<string,string>)['supplierName']??cut(r.supplierId)}`,
                  r.rejectionReason ? `  ·  ✗ ${r.rejectionReason.replace(/_/g,' ')}` : '',
                  r.agentDecision==='APPROVED' ? '  ·  ✓ executed on-chain' : '',
                ),
              ),
            );
          })
        ),
  );
}

// ─── App root ─────────────────────────────────────────────────────────────────
const SCREENS: Record<AppView,()=>ReturnType<typeof ui.div>> = {
  dashboard:Overview, wallet:WalletView, policies:PoliciesView,
  suppliers:SuppliersView, payments:PaymentsView,
  transactions:TxView, activity:AgentView,
};

function App() {
  const S = SCREENS[currentView.value] ?? Overview;
  return ui.div({style:'display:flex;min-height:100vh;'},
    Sidebar(),
    _msg  ? ui.div({className:_msgCls}, _msg) : ui.span({}),
    _busy ? ui.div({className:'tbar'}) : ui.span({}),
    ui.div({className:'m'},
      ui.div({className:'m-inner'}, S()),
    ),
  );
}

// ─── renderer ─────────────────────────────────────────────────────────────────
const renderer = new BrowserDOMRenderer();
let _app: ReturnType<typeof createApp>|null = null;
function rerender() {
  const c=document.getElementById('app'); if(!c)return;
  if(_app){try{_app.unmount();}catch{} _app=null;}
  c.innerHTML='';
  _app=createApp(App,renderer); _app.mount(c);
}
effect(()=>{
  currentView.value; walletState.value; policies.value; suppliers.value;
  paymentRequests.value; transactions.value; currentBusiness.value;
  rerender();
});

// ─── data helpers ─────────────────────────────────────────────────────────────
const rPolicies=async()=>{const b=currentBusiness.value;if(!b)return;policies.set((await api.getPolicies(b.id)).policies);};
const rSuppliers=async()=>{const b=currentBusiness.value;if(!b)return;suppliers.set((await api.getSuppliers(b.id)).suppliers);};
const rPayments=async()=>{const b=currentBusiness.value;if(!b)return;paymentRequests.set((await api.getPayments(b.id)).requests);};
const rTransactions=async()=>{const b=currentBusiness.value;if(!b)return;transactions.set((await api.getTransactions(b.id)).transactions);};

export async function loadView(v: AppView) {
  const b=currentBusiness.value; if(!b)return;
  if(v==='dashboard'){await rTransactions();await rPayments();}
  else if(v==='policies') await rPolicies();
  else if(v==='suppliers') await rSuppliers();
  else if(v==='payments'){await rPolicies();await rSuppliers();await rPayments();}
  else if(v==='transactions') await rTransactions();
  else if(v==='activity') await rPayments();
  rerender();
}
setInterval(()=>void loadView(currentView.value), 10_000);
