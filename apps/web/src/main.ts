import { signal, effect } from '@streetui/reactivity';
import { ui } from '@streetui/core';
import { BrowserDOMRenderer } from '@streetui/renderer-dom';
import { createApp } from '@streetui/runtime';
import { AEVUM_EXPLORER_URL } from '@streetpay/shared';

import {
  currentView, walletState, policies, suppliers, paymentRequests, transactions,
  currentBusiness, connectWallet, switchToAevum, type AppView,
} from './state/app.state.js';
import { api } from './api/client.js';

// ── Design tokens ─────────────────────────────────────────────────────────────
const C = {
  bg: '#0f172a', surface: '#1e293b', surfaceHover: '#334155',
  border: '#334155', text: '#f8fafc', textMuted: '#94a3b8',
  blue: '#3b82f6', green: '#22c55e', amber: '#f59e0b', red: '#ef4444',
};

const S = {
  card: `background:${C.surface};border:1px solid ${C.border};border-radius:12px;padding:20px;`,
  btn: `padding:10px 20px;border-radius:8px;border:none;cursor:pointer;font-size:14px;font-weight:600;`,
  btnPrimary: `background:${C.blue};color:white;`,
  btnDanger: `background:${C.red};color:white;`,
  btnGhost: `background:${C.surfaceHover};color:${C.text};`,
  input: `width:100%;padding:10px 12px;border-radius:8px;border:1px solid ${C.border};background:${C.bg};color:${C.text};font-size:14px;margin-top:4px;`,
  badge: (color: string) => `background:${color}22;color:${color};padding:3px 10px;border-radius:12px;font-size:12px;font-weight:600;`,
  table: `width:100%;border-collapse:collapse;font-size:14px;`,
};

function statusColor(status: string): string {
  if (!status) return C.textMuted;
  const s = status.toUpperCase();
  if (s === 'CONFIRMED' || s === 'ACTIVE') return C.green;
  if (s === 'PENDING' || s === 'SUBMITTED') return C.amber;
  if (s === 'FAILED' || s === 'REVOKED' || s === 'EXPIRED') return C.red;
  if (s === 'PENDING_FUNDING') return C.amber;
  return C.textMuted;
}

function truncate(s: string, start = 6, end = 4): string {
  if (!s || s.length <= start + end + 3) return s;
  return `${s.slice(0, start)}...${s.slice(-end)}`;
}

function explorerLink(hash: string): ReturnType<typeof ui.a> {
  return ui.a({
    href: `${AEVUM_EXPLORER_URL}/tx/${hash}`,
    target: '_blank',
    rel: 'noopener noreferrer',
    style: { color: C.blue, textDecoration: 'none', fontSize: '12px' },
  }, '↗ Explorer');
}

// ── Loading signal ─────────────────────────────────────────────────────────────
const loading = signal(false);
const toastMsg = signal('');
const toastColor = signal(C.green);

function showToast(msg: string, color = C.green): void {
  toastMsg.set(msg); toastColor.set(color);
  setTimeout(() => toastMsg.set(''), 4000);
}

async function withLoading<T>(fn: () => Promise<T>): Promise<T | undefined> {
  loading.set(true);
  try { return await fn(); }
  catch (err) { showToast(String(err), C.red); return undefined; }
  finally { loading.set(false); }
}

// ── Navbar ─────────────────────────────────────────────────────────────────────
const NAV_ITEMS: Array<{ view: AppView; label: string; icon: string }> = [
  { view: 'dashboard', label: 'Dashboard', icon: '◉' },
  { view: 'wallet', label: 'Wallet', icon: '◈' },
  { view: 'policies', label: 'Policies', icon: '◧' },
  { view: 'suppliers', label: 'Suppliers', icon: '◭' },
  { view: 'payments', label: 'Payments', icon: '◈' },
  { view: 'transactions', label: 'History', icon: '◫' },
  { view: 'activity', label: 'Agent', icon: '⚡' },
];

function Sidebar() {
  return ui.nav({
    style: {
      width: '220px', minHeight: '100vh', background: C.surface,
      padding: '24px 12px', display: 'flex', flexDirection: 'column', gap: '4px',
    },
  },
    ui.div({ style: { padding: '12px', marginBottom: '16px' } },
      ui.div({ style: { color: C.blue, fontSize: '20px', fontWeight: '700' } }, 'StreetPay'),
      ui.div({ style: { color: C.textMuted, fontSize: '11px', marginTop: '2px' } }, 'Agent Payments'),
    ),
    ...NAV_ITEMS.map(item =>
      ui.button({
        onClick: () => { currentView.set(item.view); loadViewData(item.view); },
        style: {
          display: 'flex', alignItems: 'center', gap: '8px',
          width: '100%', padding: '10px 12px', borderRadius: '8px', border: 'none',
          background: currentView.value === item.view ? C.blue : 'transparent',
          color: C.text, cursor: 'pointer', fontSize: '14px', textAlign: 'left',
        },
      }, `${item.icon}  ${item.label}`)
    ),
  );
}

// ── Dashboard ──────────────────────────────────────────────────────────────────
function DashboardScreen() {
  const pol = policies.value;
  const reqs = paymentRequests.value;
  const activePolicies = pol.filter(p => p.status === 'ACTIVE').length;
  const confirmedPayments = reqs.filter(r => r.status === 'CONFIRMED');
  const totalPaid = confirmedPayments
    .reduce((sum, r) => sum + parseFloat(r.amount || '0'), 0)
    .toFixed(2);

  return ui.div({ style: { padding: '0' } },
    ui.h1({ style: { fontSize: '24px', fontWeight: '700', marginBottom: '24px' } }, 'Dashboard'),

    // Summary cards
    ui.div({ style: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px', marginBottom: '24px' } },
      StatCard('Total Paid', `${totalPaid} tUSD8`, C.green),
      StatCard('Active Policies', String(activePolicies), C.blue),
      StatCard('Suppliers', String(suppliers.value.filter(s => s.authorized).length), C.amber),
      StatCard('Requests', String(reqs.length), C.textMuted),
    ),

    // Recent transactions
    ui.div({ style: C.card },
      ui.div({ style: { fontSize: '16px', fontWeight: '600', marginBottom: '16px' } }, 'Recent Transactions'),
      transactions.value.length === 0
        ? ui.p({ style: { color: C.textMuted } }, 'No transactions yet.')
        : ui.table({ style: S.table },
            ui.thead({},
              ui.tr({},
                ...['Reference', 'Amount', 'Status', 'Block', 'Proof'].map(h =>
                  ui.th({ style: { padding: '8px 12px', textAlign: 'left', color: C.textMuted, fontWeight: '500', fontSize: '12px' } }, h)
                )
              )
            ),
            ui.tbody({},
              ...transactions.value.slice(0, 5).map(tx =>
                ui.tr({ style: { borderTop: `1px solid ${C.border}` } },
                  ui.td({ style: { padding: '10px 12px', color: C.textMuted } }, truncate(tx.txHash, 8, 6)),
                  ui.td({ style: { padding: '10px 12px' } }, '—'),
                  ui.td({ style: { padding: '10px 12px' } },
                    ui.span({ style: S.badge(statusColor(tx.status)) }, tx.status)
                  ),
                  ui.td({ style: { padding: '10px 12px', color: C.textMuted } }, String(tx.blockNumber ?? '—')),
                  ui.td({ style: { padding: '10px 12px' } }, explorerLink(tx.txHash))
                )
              )
            )
          )
    )
  );
}

function StatCard(title: string, value: string, color: string) {
  return ui.div({ style: C.card },
    ui.div({ style: { color: C.textMuted, fontSize: '12px', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.05em' } }, title),
    ui.div({ style: { fontSize: '28px', fontWeight: '700', color } }, value),
  );
}

// ── Wallet ─────────────────────────────────────────────────────────────────────
function WalletScreen() {
  const ws = walletState.value;
  return ui.div({},
    ui.h1({ style: { fontSize: '24px', fontWeight: '700', marginBottom: '24px' } }, 'Wallet'),

    ws.error && ui.div({ style: { background: `${C.amber}22`, border: `1px solid ${C.amber}`, borderRadius: '8px', padding: '12px 16px', marginBottom: '16px', color: C.amber } },
      ws.error,
      !ws.isCorrectNetwork && ws.connected
        ? ui.button({ onClick: switchToAevum, style: { ...parseStyle(S.btn + S.btnPrimary), marginLeft: '12px' } }, 'Switch to Aevum')
        : ui.fragment()
    ),

    ui.div({ style: { display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' } },
      ui.div({ style: C.card },
        ui.div({ style: { color: C.textMuted, fontSize: '12px', marginBottom: '12px' } }, 'CONNECTION'),
        ws.connected
          ? ui.fragment(
              ui.div({ style: { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' } },
                ui.span({ style: { width: '8px', height: '8px', borderRadius: '50%', background: ws.isCorrectNetwork ? C.green : C.amber, display: 'inline-block' } }),
                ui.span({ style: { fontSize: '14px', color: C.textMuted } }, ws.isCorrectNetwork ? 'Aevum Testnet' : `Chain ${ws.chainId}`)
              ),
              ui.div({ style: { fontFamily: 'monospace', fontSize: '14px', wordBreak: 'break-all' } }, ws.address),
            )
          : ui.button({ onClick: () => void connectWallet(), style: parseStyle(S.btn + S.btnPrimary) }, 'Connect Wallet'),
      ),

      ui.div({ style: C.card },
        ui.div({ style: { color: C.textMuted, fontSize: '12px', marginBottom: '12px' } }, 'BALANCES'),
        ws.connected
          ? ui.fragment(
              ui.div({ style: { marginBottom: '12px' } },
                ui.div({ style: { color: C.textMuted, fontSize: '12px' } }, 'tUSD8 Stablecoin'),
                ui.div({ style: { fontSize: '28px', fontWeight: '700', color: C.green } }, ws.tusd8Balance),
              ),
              ui.div({},
                ui.div({ style: { color: C.textMuted, fontSize: '12px' } }, 'tQDAY (gas)'),
                ui.div({ style: { fontSize: '20px', fontWeight: '600' } }, ws.gasBalance),
              ),
            )
          : ui.p({ style: { color: C.textMuted } }, 'Connect wallet to see balances'),
      ),
    ),

    // Business registration
    ui.div({ style: `${C.card}margin-top:16px;` },
      ui.div({ style: { fontSize: '16px', fontWeight: '600', marginBottom: '16px' } }, 'Business Profile'),
      currentBusiness.value
        ? ui.div({},
            ui.p({ style: { marginBottom: '4px' } }, `Name: ${currentBusiness.value.name}`),
            ui.p({ style: { color: C.textMuted, fontSize: '12px', fontFamily: 'monospace' } }, currentBusiness.value.id),
          )
        : RegisterBusinessForm(),
    )
  );
}

function RegisterBusinessForm() {
  const name = signal('');
  return ui.div({},
    ui.p({ style: { color: C.textMuted, marginBottom: '16px', fontSize: '14px' } }, 'Register your business to get started.'),
    ui.div({ style: { marginBottom: '12px' } },
      ui.label({ style: { color: C.textMuted, fontSize: '12px' } }, 'Business Name'),
      ui.input({ type: 'text', placeholder: 'e.g. Acme Trading Co', style: S.input,
        onInput: (e) => name.set((e.target as HTMLInputElement).value) }),
    ),
    ui.button({
      onClick: async () => {
        const ws = walletState.value;
        if (!ws.connected) { showToast('Connect wallet first', C.amber); return; }
        const biz = await withLoading(() => api.createBusiness({ walletAddress: ws.address, name: name.value }));
        if (biz) { currentBusiness.set(biz); showToast('Business registered!'); rerender(); }
      },
      style: parseStyle(S.btn + S.btnPrimary),
    }, 'Register Business'),
  );
}

// ── Policies ───────────────────────────────────────────────────────────────────
function PoliciesScreen() {
  return ui.div({},
    ui.div({ style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' } },
      ui.h1({ style: { fontSize: '24px', fontWeight: '700' } }, 'Spending Policies'),
      ui.button({ onClick: () => showCreatePolicyModal(), style: parseStyle(S.btn + S.btnPrimary) }, '+ New Policy'),
    ),

    policies.value.length === 0
      ? ui.div({ style: `${C.card}text-align:center;padding:40px;` },
          ui.p({ style: { color: C.textMuted } }, 'No policies yet. Create one to authorize agent payments.'),
        )
      : ui.div({ style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
          ...policies.value.map(policy =>
            ui.div({ style: C.card },
              ui.div({ style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' } },
                ui.div({},
                  ui.div({ style: { fontSize: '16px', fontWeight: '600' } }, policy.name ?? 'Unnamed Policy'),
                  ui.div({ style: { color: C.textMuted, fontSize: '12px', marginTop: '4px' } },
                    `Contract ID: ${(policy as unknown as Record<string,string>)['contractPolicyId'] ?? '—'}`),
                ),
                ui.span({ style: S.badge(statusColor(policy.status)) }, policy.status),
              ),
              ui.div({ style: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '12px' } },
                PolicyStat('Max Payment', `${policy.maxPaymentAmount} tUSD8`),
                PolicyStat('Total Budget', `${policy.totalBudget} tUSD8`),
                PolicyStat('Funded', `${policy.fundedAmount} tUSD8`),
                PolicyStat('Expires', new Date(policy.expiryAt).toLocaleDateString()),
              ),
              policy.status === 'PENDING_FUNDING'
                ? ui.button({
                    onClick: async () => {
                      const amount = prompt('Amount to fund (tUSD8):');
                      if (!amount) return;
                      const r = await withLoading(() => api.fundPolicy(policy.id, amount));
                      if (r) { showToast(`Funded! tx: ${truncate(r.txHash)}`); await refreshPolicies(); rerender(); }
                    },
                    style: parseStyle(S.btn + S.btnPrimary + 'margin-right:8px;'),
                  }, 'Fund Policy')
                : ui.fragment(),
              policy.status === 'ACTIVE'
                ? ui.button({
                    onClick: async () => {
                      if (!confirm('Revoke this policy? The agent will be blocked immediately.')) return;
                      await withLoading(() => api.revokePolicy(policy.id));
                      showToast('Policy revoked', C.amber);
                      await refreshPolicies(); rerender();
                    },
                    style: parseStyle(S.btn + S.btnDanger),
                  }, 'Revoke')
                : ui.fragment(),
            )
          )
        ),
  );
}

function PolicyStat(label: string, value: string) {
  return ui.div({},
    ui.div({ style: { color: C.textMuted, fontSize: '11px', textTransform: 'uppercase' } }, label),
    ui.div({ style: { fontSize: '14px', fontWeight: '600', marginTop: '4px' } }, value),
  );
}

function showCreatePolicyModal(): void {
  const biz = currentBusiness.value;
  if (!biz) { showToast('Register a business first', C.amber); return; }

  const agentAddr = prompt('Agent wallet address (0x...):');
  if (!agentAddr) return;
  const maxPmt = prompt('Max payment (tUSD8):', '10');
  if (!maxPmt) return;
  const budget = prompt('Total budget (tUSD8):', '50');
  if (!budget) return;
  const hours = parseInt(prompt('Expiry hours:', '24') ?? '24', 10);
  const name = prompt('Policy name:', 'Supplier Payments') ?? 'Supplier Payments';

  withLoading(() => api.createPolicy({
    businessId: biz.id,
    agentAddress: agentAddr,
    maxPaymentAmount: maxPmt,
    totalBudget: budget,
    expiryHours: hours,
    name,
  })).then(async (p) => {
    if (p) { showToast(`Policy created! On-chain ID: ${(p as unknown as Record<string,string>)['contractPolicyId'] ?? '?'}`); await refreshPolicies(); rerender(); }
  });
}

// ── Suppliers ──────────────────────────────────────────────────────────────────
function SuppliersScreen() {
  return ui.div({},
    ui.div({ style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' } },
      ui.h1({ style: { fontSize: '24px', fontWeight: '700' } }, 'Suppliers'),
      ui.button({
        onClick: () => {
          const biz = currentBusiness.value;
          if (!biz) { showToast('Register a business first', C.amber); return; }
          const name = prompt('Supplier name:');
          if (!name) return;
          const wallet = prompt('Supplier wallet address (0x...):');
          if (!wallet) return;
          withLoading(() => api.createSupplier({ businessId: biz.id, name, walletAddress: wallet }))
            .then(async (s) => { if (s) { showToast(`Supplier ${s.name} added`); await refreshSuppliers(); rerender(); } });
        },
        style: parseStyle(S.btn + S.btnPrimary),
      }, '+ Add Supplier'),
    ),

    suppliers.value.length === 0
      ? ui.p({ style: { color: C.textMuted } }, 'No suppliers yet.')
      : ui.div({ style: `${C.card}` },
          ui.table({ style: S.table },
            ui.thead({},
              ui.tr({},
                ...['Name', 'Wallet', 'Status', 'Actions'].map(h =>
                  ui.th({ style: { padding: '8px 12px', textAlign: 'left', color: C.textMuted, fontSize: '12px', fontWeight: '500' } }, h)
                )
              )
            ),
            ui.tbody({},
              ...suppliers.value.map(s =>
                ui.tr({ style: { borderTop: `1px solid ${C.border}` } },
                  ui.td({ style: { padding: '10px 12px', fontWeight: '600' } }, s.name),
                  ui.td({ style: { padding: '10px 12px', fontFamily: 'monospace', fontSize: '12px', color: C.textMuted } }, truncate(s.walletAddress)),
                  ui.td({ style: { padding: '10px 12px' } },
                    ui.span({ style: S.badge(s.authorized ? C.green : C.red) }, s.authorized ? 'Authorized' : 'Deauthorized')
                  ),
                  ui.td({ style: { padding: '10px 12px' } },
                    ui.button({
                      onClick: async () => {
                        if (!confirm('Remove supplier authorization?')) return;
                        await withLoading(() => api.deleteSupplier(s.id));
                        showToast('Supplier deauthorized', C.amber);
                        await refreshSuppliers(); rerender();
                      },
                      style: parseStyle(S.btn + S.btnGhost + 'padding:6px 12px;font-size:12px;'),
                    }, 'Remove'),
                  ),
                )
              )
            )
          )
        ),
  );
}

// ── Payments ───────────────────────────────────────────────────────────────────
function PaymentsScreen() {
  const pols = policies.value.filter(p => p.status === 'ACTIVE');
  const sups = suppliers.value.filter(s => s.authorized);

  return ui.div({},
    ui.div({ style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' } },
      ui.h1({ style: { fontSize: '24px', fontWeight: '700' } }, 'Payment Requests'),
      ui.button({
        onClick: () => {
          const biz = currentBusiness.value;
          if (!biz) { showToast('Register a business first', C.amber); return; }
          if (pols.length === 0) { showToast('No active policies', C.amber); return; }
          if (sups.length === 0) { showToast('No authorized suppliers', C.amber); return; }

          const polId = prompt(`Policy (${pols.map(p => `${p.name}:${p.id.slice(0,8)}`).join(', ')}):`, pols[0]?.id ?? '');
          if (!polId) return;
          const supId = prompt(`Supplier (${sups.map(s => `${s.name}:${s.id.slice(0,8)}`).join(', ')}):`, sups[0]?.id ?? '');
          if (!supId) return;
          const amount = prompt('Amount (tUSD8):', '5');
          if (!amount) return;
          const ref = prompt('Reference (e.g. INV-2026-001):', `INV-${Date.now()}`);
          if (!ref) return;

          withLoading(() => api.createPaymentRequest({ businessId: biz.id, policyId: polId, supplierId: supId, amount, reference: ref }))
            .then(async (r) => { if (r) { showToast('Payment request created'); await refreshPayments(); rerender(); } });
        },
        style: parseStyle(S.btn + S.btnPrimary),
      }, '+ New Request'),
    ),

    paymentRequests.value.length === 0
      ? ui.p({ style: { color: C.textMuted } }, 'No payment requests yet.')
      : ui.div({ style: C.card },
          ui.table({ style: S.table },
            ui.thead({},
              ui.tr({},
                ...['Reference', 'Amount', 'Supplier', 'Decision', 'Status', 'Actions'].map(h =>
                  ui.th({ style: { padding: '8px 12px', textAlign: 'left', color: C.textMuted, fontSize: '12px', fontWeight: '500' } }, h)
                )
              )
            ),
            ui.tbody({},
              ...paymentRequests.value.map(req =>
                ui.tr({ style: { borderTop: `1px solid ${C.border}` } },
                  ui.td({ style: { padding: '10px 12px', fontFamily: 'monospace', fontSize: '12px' } }, req.reference),
                  ui.td({ style: { padding: '10px 12px', fontWeight: '600' } }, `${req.amount} tUSD8`),
                  ui.td({ style: { padding: '10px 12px', color: C.textMuted, fontSize: '12px' } }, req.supplierName ?? '—'),
                  ui.td({ style: { padding: '10px 12px' } },
                    req.agentDecision
                      ? ui.span({ style: S.badge(req.agentDecision === 'APPROVED' ? C.green : C.red) }, req.agentDecision)
                      : ui.span({ style: { color: C.textMuted, fontSize: '12px' } }, '—')
                  ),
                  ui.td({ style: { padding: '10px 12px' } },
                    ui.span({ style: S.badge(statusColor(req.status)) }, req.status)
                  ),
                  ui.td({ style: { padding: '10px 12px' } },
                    req.status === 'PENDING'
                      ? ui.button({
                          onClick: async () => {
                            const r = await withLoading(() => api.executePayment(req.id));
                            if (r) { showToast(`Payment submitted: ${truncate((r as Record<string,string>)['txHash'] ?? '')}`); await refreshPayments(); rerender(); }
                          },
                          style: parseStyle(S.btn + S.btnPrimary + 'padding:6px 12px;font-size:12px;'),
                        }, 'Execute')
                      : (req.rejectionReason
                          ? ui.span({ style: { color: C.red, fontSize: '11px' } }, req.rejectionReason.replace(/_/g, ' '))
                          : ui.span({ style: { color: C.textMuted, fontSize: '12px' } }, '—')
                        )
                  ),
                )
              )
            )
          )
        ),
  );
}

// ── Transactions ───────────────────────────────────────────────────────────────
function TransactionsScreen() {
  return ui.div({},
    ui.h1({ style: { fontSize: '24px', fontWeight: '700', marginBottom: '24px' } }, 'Transaction History'),
    transactions.value.length === 0
      ? ui.p({ style: { color: C.textMuted } }, 'No transactions yet.')
      : ui.div({ style: C.card },
          ui.table({ style: S.table },
            ui.thead({},
              ui.tr({},
                ...['Tx Hash', 'Status', 'Block', 'Confirmed', 'Explorer'].map(h =>
                  ui.th({ style: { padding: '8px 12px', textAlign: 'left', color: C.textMuted, fontSize: '12px', fontWeight: '500' } }, h)
                )
              )
            ),
            ui.tbody({},
              ...transactions.value.map(tx =>
                ui.tr({ style: { borderTop: `1px solid ${C.border}` } },
                  ui.td({ style: { padding: '10px 12px', fontFamily: 'monospace', fontSize: '12px' } }, truncate(tx.txHash, 10, 8)),
                  ui.td({ style: { padding: '10px 12px' } }, ui.span({ style: S.badge(statusColor(tx.status)) }, tx.status)),
                  ui.td({ style: { padding: '10px 12px', color: C.textMuted } }, String(tx.blockNumber ?? '—')),
                  ui.td({ style: { padding: '10px 12px', color: C.textMuted, fontSize: '12px' } },
                    tx.confirmedAt ? new Date(tx.confirmedAt).toLocaleString() : '—'),
                  ui.td({ style: { padding: '10px 12px' } }, explorerLink(tx.txHash)),
                )
              )
            )
          )
        ),
  );
}

// ── Agent Activity ─────────────────────────────────────────────────────────────
function ActivityScreen() {
  const all = paymentRequests.value;
  const approved = all.filter(r => r.agentDecision === 'APPROVED').length;
  const rejected = all.filter(r => r.agentDecision === 'REJECTED').length;
  const pending = all.filter(r => !r.agentDecision).length;

  return ui.div({},
    ui.h1({ style: { fontSize: '24px', fontWeight: '700', marginBottom: '24px' } }, 'Agent Activity'),
    ui.div({ style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', marginBottom: '24px' } },
      StatCard('Approved', String(approved), C.green),
      StatCard('Rejected', String(rejected), C.red),
      StatCard('Pending', String(pending), C.amber),
    ),
    ui.div({ style: `${C.card}` },
      ui.div({ style: { fontSize: '16px', fontWeight: '600', marginBottom: '16px' } }, 'Evaluation Log'),
      ui.div({ style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
        ...all.slice(0, 20).map(req =>
          ui.div({ style: `border-radius:8px;padding:12px;background:${C.bg};border:1px solid ${C.border};` },
            ui.div({ style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' } },
              ui.span({ style: { fontFamily: 'monospace', fontSize: '13px', fontWeight: '600' } }, req.reference),
              req.agentDecision
                ? ui.span({ style: S.badge(req.agentDecision === 'APPROVED' ? C.green : C.red) }, req.agentDecision)
                : ui.span({ style: S.badge(C.amber) }, 'PENDING')
            ),
            ui.div({ style: { fontSize: '12px', color: C.textMuted } },
              `${req.amount} tUSD8`,
              req.supplierName ? ` → ${req.supplierName}` : '',
              req.rejectionReason ? ` ✗ ${req.rejectionReason.replace(/_/g, ' ')}` : '',
            ),
          )
        )
      )
    )
  );
}

// ── Toast ──────────────────────────────────────────────────────────────────────
function Toast() {
  return toastMsg.value
    ? ui.div({
        style: {
          position: 'fixed', top: '20px', right: '20px', zIndex: '999',
          background: toastColor.value, color: 'white',
          padding: '12px 20px', borderRadius: '8px', fontSize: '14px',
          boxShadow: '0 4px 20px rgba(0,0,0,0.3)',
        },
      }, toastMsg.value)
    : ui.fragment();
}

// ── Root App ───────────────────────────────────────────────────────────────────
function App() {
  const screens: Record<AppView, () => ReturnType<typeof ui.div>> = {
    dashboard: DashboardScreen,
    wallet: WalletScreen,
    policies: PoliciesScreen,
    suppliers: SuppliersScreen,
    payments: PaymentsScreen,
    transactions: TransactionsScreen,
    activity: ActivityScreen,
  };

  const ScreenComponent = screens[currentView.value] ?? DashboardScreen;

  return ui.div({ style: { display: 'flex', minHeight: '100vh', background: C.bg, color: C.text } },
    Sidebar(),
    ui.main({
      style: { flex: '1', padding: '32px', overflowY: 'auto', maxWidth: 'calc(100vw - 220px)' },
    },
      loading.value
        ? ui.div({ style: { position: 'fixed', top: '20px', left: '50%', transform: 'translateX(-50%)', background: C.surface, padding: '8px 16px', borderRadius: '8px', fontSize: '13px', color: C.textMuted } }, '⟳ Processing...')
        : ui.fragment(),
      Toast(),
      ScreenComponent(),
    ),
  );
}

// ── Reactive re-render via effect ──────────────────────────────────────────────
const renderer = new BrowserDOMRenderer();
let mountedApp: ReturnType<typeof createApp> | null = null;

function rerender(): void {
  const container = document.getElementById('app');
  if (!container) return;
  if (mountedApp) {
    try { mountedApp.unmount(); } catch { /* ignore */ }
  }
  container.innerHTML = '';
  mountedApp = createApp(App, renderer);
  mountedApp.mount(container);
}

// Subscribe to all signals that affect the view
effect(() => {
  // Read signals to subscribe
  currentView.value; walletState.value; policies.value; suppliers.value;
  paymentRequests.value; transactions.value; currentBusiness.value;
  loading.value; toastMsg.value;
  rerender();
});

// ── Data loading ───────────────────────────────────────────────────────────────
async function refreshPolicies(): Promise<void> {
  const biz = currentBusiness.value;
  if (!biz) return;
  const { policies: p } = await api.getPolicies(biz.id);
  policies.set(p);
}

async function refreshSuppliers(): Promise<void> {
  const biz = currentBusiness.value;
  if (!biz) return;
  const { suppliers: s } = await api.getSuppliers(biz.id);
  suppliers.set(s);
}

async function refreshPayments(): Promise<void> {
  const biz = currentBusiness.value;
  if (!biz) return;
  const { requests } = await api.getPayments(biz.id);
  paymentRequests.set(requests);
}

async function refreshTransactions(): Promise<void> {
  const biz = currentBusiness.value;
  if (!biz) return;
  const { transactions: t } = await api.getTransactions(biz.id);
  transactions.set(t);
}

async function loadViewData(view: AppView): Promise<void> {
  const biz = currentBusiness.value;
  if (!biz) return;
  if (view === 'dashboard') { await refreshTransactions(); await refreshPayments(); }
  else if (view === 'policies') await refreshPolicies();
  else if (view === 'suppliers') await refreshSuppliers();
  else if (view === 'payments') { await refreshPolicies(); await refreshSuppliers(); await refreshPayments(); }
  else if (view === 'transactions') await refreshTransactions();
  else if (view === 'activity') await refreshPayments();
  rerender();
}

// Poll for updates every 10 seconds
setInterval(() => { void loadViewData(currentView.value); }, 10_000);

// ── Utilities ──────────────────────────────────────────────────────────────────
// Parse CSS string into an object for the StreetUI style prop
function parseStyle(cssStr: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const decl of cssStr.split(';')) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = decl.slice(0, colonIdx).trim();
    const val = decl.slice(colonIdx + 1).trim();
    if (prop && val) {
      // Convert kebab-case to camelCase for StreetUI
      const camel = prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
      result[camel] = val;
    }
  }
  return result;
}
