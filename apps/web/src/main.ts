/**
 * StreetPay Agent — StreetUI Frontend
 *
 * Uses className props throughout since StreetUI v0.1 handles:
 *   className → setAttribute('class', ...)  ✓  works
 *   style object → setAttribute('style:prop', val)  ✗  broken
 *   style string → setAttribute('style', cssStr)    ✓  works (used sparingly)
 *
 * All visual styling is in index.html <style> block.
 */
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

// ── Toast state ───────────────────────────────────────────────────────────────
let _toast = '';
let _toastClass = 'toast toast-success';
let _loading = false;

function showToast(msg: string, type: 'success' | 'error' | 'info' = 'success'): void {
  _toast = msg; _toastClass = `toast toast-${type}`;
  setTimeout(() => { _toast = ''; rerender(); }, 4000);
  rerender();
}

async function withLoading<T>(fn: () => Promise<T>): Promise<T | undefined> {
  _loading = true; rerender();
  try { return await fn(); }
  catch (err) { showToast(String(err), 'error'); return undefined; }
  finally { _loading = false; rerender(); }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function truncate(s: string, start = 6, end = 4): string {
  if (!s || s.length <= start + end + 3) return s;
  return `${s.slice(0, start)}...${s.slice(-end)}`;
}

function statusBadge(status: string): ReturnType<typeof ui.span> {
  const s = status?.toUpperCase() ?? '';
  let cls = 'badge badge-gray';
  if (s === 'CONFIRMED' || s === 'ACTIVE') cls = 'badge badge-green';
  else if (s === 'SUBMITTED' || s === 'PENDING') cls = 'badge badge-blue';
  else if (s === 'PENDING_FUNDING') cls = 'badge badge-amber';
  else if (s === 'FAILED' || s === 'REVOKED' || s === 'EXPIRED') cls = 'badge badge-red';
  return ui.span({ className: cls }, status);
}

function decisionBadge(decision: string): ReturnType<typeof ui.span> {
  const cls = decision === 'APPROVED' ? 'badge badge-green' : 'badge badge-red';
  return ui.span({ className: cls }, decision);
}

// ── Sidebar ───────────────────────────────────────────────────────────────────
const NAV_ITEMS: Array<{ view: AppView; label: string; icon: string }> = [
  { view: 'dashboard', label: 'Dashboard', icon: '▤' },
  { view: 'wallet', label: 'Wallet', icon: '◈' },
  { view: 'policies', label: 'Policies', icon: '◧' },
  { view: 'suppliers', label: 'Suppliers', icon: '◭' },
  { view: 'payments', label: 'Payments', icon: '↗' },
  { view: 'transactions', label: 'History', icon: '◫' },
  { view: 'activity', label: 'Agent', icon: '⚡' },
];

function Sidebar() {
  const view = currentView.value;
  const biz = currentBusiness.value;

  return ui.nav({ className: 'sidebar' },
    ui.div({ className: 'sidebar-logo' },
      ui.h1({}, 'StreetPay'),
      ui.p({}, 'Agent Payments'),
    ),
    ui.div({ className: 'nav-section' },
      ui.div({ className: 'nav-label' }, 'Navigation'),
      ...NAV_ITEMS.map(item =>
        ui.button({
          onClick: () => { currentView.set(item.view); void loadViewData(item.view); },
          className: view === item.view ? 'nav-btn active' : 'nav-btn',
        },
          ui.span({ className: 'nav-icon' }, item.icon),
          item.label,
        )
      ),
    ),
    ui.div({ className: 'nav-status' },
      ui.div({ className: 'status-label' },
        ui.span({ className: 'status-dot' }),
        biz ? `${biz.name.slice(0, 20)}` : 'No business',
      ),
    ),
  );
}

// ── Dashboard ─────────────────────────────────────────────────────────────────
function DashboardScreen() {
  const confirmed = paymentRequests.value.filter(r => r.status === 'CONFIRMED');
  const totalPaid = confirmed.reduce((s, r) => s + parseFloat(r.amount || '0'), 0).toFixed(2);
  const activePolicies = policies.value.filter(p => p.status === 'ACTIVE').length;
  const authSups = suppliers.value.filter(s => s.authorized).length;
  const txList = transactions.value;

  return ui.div({},
    ui.div({ className: 'page-header' },
      ui.div({},
        ui.h1({ className: 'page-title' }, 'Dashboard'),
        ui.p({ className: 'page-subtitle' }, 'Business payment overview'),
      ),
    ),

    ui.div({ className: 'stats-grid' },
      ui.div({ className: 'stat-card', style: '--accent: #22c55e' },
        ui.div({ className: 'stat-label' }, 'Total Paid'),
        ui.div({ className: 'stat-value' }, totalPaid),
        ui.div({ className: 'stat-sub' }, 'tUSD8 confirmed'),
      ),
      ui.div({ className: 'stat-card', style: '--accent: #6366f1' },
        ui.div({ className: 'stat-label' }, 'Active Policies'),
        ui.div({ className: 'stat-value' }, String(activePolicies)),
        ui.div({ className: 'stat-sub' }, `of ${policies.value.length} total`),
      ),
      ui.div({ className: 'stat-card', style: '--accent: #f59e0b' },
        ui.div({ className: 'stat-label' }, 'Auth. Suppliers'),
        ui.div({ className: 'stat-value' }, String(authSups)),
        ui.div({ className: 'stat-sub' }, 'approved wallets'),
      ),
      ui.div({ className: 'stat-card', style: '--accent: #94a3b8' },
        ui.div({ className: 'stat-label' }, 'Payment Requests'),
        ui.div({ className: 'stat-value' }, String(paymentRequests.value.length)),
        ui.div({ className: 'stat-sub' }, `${confirmed.length} confirmed`),
      ),
    ),

    ui.div({ className: 'card' },
      ui.div({ className: 'card-title' }, 'Recent Transactions'),
      txList.length === 0
        ? ui.div({ className: 'empty-state' },
            ui.div({ className: 'empty-icon' }, '◫'),
            ui.p({ className: 'empty-text' }, 'No transactions yet. Create a payment policy to get started.'),
          )
        : ui.div({ className: 'table-wrap' },
            ui.table({ className: 'data-table' },
              ui.thead({},
                ui.tr({},
                  ui.th({}, 'Tx Hash'),
                  ui.th({}, 'Status'),
                  ui.th({}, 'Block'),
                  ui.th({}, 'Explorer'),
                )
              ),
              ui.tbody({},
                ...txList.slice(0, 6).map(tx =>
                  ui.tr({},
                    ui.td({ className: 'mono' }, truncate(tx.txHash, 10, 8)),
                    ui.td({}, statusBadge(tx.status)),
                    ui.td({ className: 'mono text-muted' }, String(tx.blockNumber ?? '—')),
                    ui.td({},
                      ui.a({ href: `${AEVUM_EXPLORER_URL}/tx/${tx.txHash}`, target: '_blank', rel: 'noopener noreferrer', className: 'btn btn-xs btn-ghost' }, '↗ View'),
                    ),
                  )
                )
              )
            )
          ),
    ),
  );
}

// ── Wallet ────────────────────────────────────────────────────────────────────
function WalletScreen() {
  const ws = walletState.value;
  const biz = currentBusiness.value;

  return ui.div({},
    ui.div({ className: 'page-header' },
      ui.div({},
        ui.h1({ className: 'page-title' }, 'Wallet'),
        ui.p({ className: 'page-subtitle' }, 'Aevum Testnet · Chain 44005'),
      ),
    ),

    ws.error
      ? ui.div({ className: ws.error.includes('Wrong') ? 'alert alert-warn' : 'alert alert-error' },
          ui.span({}, ws.error),
          !ws.isCorrectNetwork && ws.connected
            ? ui.button({ onClick: () => void switchToAevum(), className: 'btn btn-sm btn-ghost', style: 'margin-left:auto;flex-shrink:0;' }, 'Switch Network')
            : ui.span({}),
        )
      : ui.span({}),

    ui.div({ className: 'wallet-grid' },
      ui.div({ className: 'card' },
        ui.div({ className: 'card-title' }, 'Connection'),
        ws.connected
          ? ui.div({},
              ui.div({ className: 'flex-row mb-16' },
                ui.span({ className: ws.isCorrectNetwork ? 'status-dot' : 'status-dot', style: `background:${ws.isCorrectNetwork ? '#22c55e' : '#f59e0b'};box-shadow:0 0 6px ${ws.isCorrectNetwork ? '#22c55e' : '#f59e0b'};` }),
                ui.span({ className: 'text-muted text-sm' }, ws.isCorrectNetwork ? 'Aevum Testnet (44005)' : `Wrong network — chain ${ws.chainId}`),
              ),
              ui.div({ className: 'wallet-address' }, ws.address),
            )
          : ui.div({},
              ui.p({ className: 'text-muted text-sm mb-16' }, 'Connect an EVM-compatible wallet to manage payments.'),
              ui.button({ onClick: () => void connectWallet(), className: 'btn btn-primary' }, '⬡ Connect Wallet'),
            ),
      ),

      ui.div({ className: 'card' },
        ui.div({ className: 'card-title' }, 'Balances'),
        ws.connected
          ? ui.div({},
              ui.div({ style: 'margin-bottom:20px;' },
                ui.div({ className: 'text-muted text-sm mb-16', style: 'margin-bottom:4px;' }, 'tUSD8 Stablecoin'),
                ui.div({ style: 'font-size:32px;font-weight:700;color:#22c55e;letter-spacing:-1px;line-height:1;' }, ws.tusd8Balance),
              ),
              ui.div({},
                ui.div({ className: 'text-muted text-sm', style: 'margin-bottom:4px;' }, 'tQDAY (gas)'),
                ui.div({ style: 'font-size:20px;font-weight:600;color:#94a3b8;' }, ws.gasBalance),
              ),
            )
          : ui.p({ className: 'text-muted text-sm' }, 'Connect wallet to view balances'),
      ),
    ),

    ui.div({ className: 'card' },
      ui.div({ className: 'card-title' }, 'Business Profile'),
      biz
        ? ui.div({},
            ui.div({ style: 'display:flex;align-items:center;gap:12px;margin-bottom:12px;' },
              ui.div({ style: 'width:40px;height:40px;border-radius:10px;background:rgba(99,102,241,0.15);display:flex;align-items:center;justify-content:center;font-size:18px;color:#818cf8;flex-shrink:0;' }, '◈'),
              ui.div({},
                ui.div({ style: 'font-size:15px;font-weight:600;color:#f1f5f9;' }, biz.name),
                ui.div({ className: 'mono text-muted', style: 'margin-top:2px;' }, truncate(biz.id, 8, 8)),
              ),
            ),
          )
        : RegisterBusinessForm(),
    ),
  );
}

function RegisterBusinessForm() {
  let nameVal = '';
  return ui.div({},
    ui.p({ className: 'text-muted text-sm', style: 'margin-bottom:16px;' }, 'Register your business to start managing agent payments.'),
    ui.div({ className: 'form-group' },
      ui.label({ className: 'form-label' }, 'Business Name'),
      ui.input({ type: 'text', placeholder: 'e.g. Acme Trading Co', className: 'form-input', onInput: (e) => { nameVal = (e.target as HTMLInputElement).value; } }),
    ),
    ui.button({
      onClick: async () => {
        const ws = walletState.value;
        if (!ws.connected) { showToast('Connect wallet first', 'info'); return; }
        const biz = await withLoading(() => api.createBusiness({ walletAddress: ws.address, name: nameVal }));
        if (biz) { currentBusiness.set(biz); showToast('Business registered!'); rerender(); }
      },
      className: 'btn btn-primary',
    }, '✓ Register Business'),
  );
}

// ── Policies ──────────────────────────────────────────────────────────────────
function PoliciesScreen() {
  return ui.div({},
    ui.div({ className: 'page-header' },
      ui.div({},
        ui.h1({ className: 'page-title' }, 'Spending Policies'),
        ui.p({ className: 'page-subtitle' }, 'On-chain agent authorization and spending limits'),
      ),
      ui.button({ onClick: showCreatePolicyModal, className: 'btn btn-primary' }, '+ New Policy'),
    ),

    policies.value.length === 0
      ? ui.div({ className: 'card' },
          ui.div({ className: 'empty-state' },
            ui.div({ className: 'empty-icon' }, '◧'),
            ui.p({ className: 'empty-text' }, 'No policies yet. Create a policy to authorize an agent to execute payments.'),
          ),
        )
      : ui.div({ className: 'policy-grid' },
          ...policies.value.map(p => PolicyCard(p))
        ),
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function PolicyCard(policy: any) {
  const funded = parseFloat(policy.fundedAmount ?? '0');
  const budget = parseFloat(policy.totalBudget ?? '1');
  const pct = Math.min(100, Math.round((funded / budget) * 100));

  return ui.div({ className: 'policy-card' },
    ui.div({ className: 'policy-header' },
      ui.div({},
        ui.div({ className: 'policy-name' }, policy.name ?? 'Unnamed Policy'),
        ui.div({ className: 'policy-id' }, `On-chain ID: ${policy.contractPolicyId ?? '—'}`),
      ),
      statusBadge(policy.status),
    ),

    ui.div({ className: 'policy-stats' },
      ui.div({},
        ui.div({ className: 'policy-stat-label' }, 'Max / Tx'),
        ui.div({ className: 'policy-stat-value' }, `${policy.maxPaymentAmount} tUSD8`),
      ),
      ui.div({},
        ui.div({ className: 'policy-stat-label' }, 'Budget'),
        ui.div({ className: 'policy-stat-value' }, `${policy.totalBudget} tUSD8`),
      ),
      ui.div({},
        ui.div({ className: 'policy-stat-label' }, 'Funded'),
        ui.div({ className: 'policy-stat-value', style: 'color:#22c55e;' }, `${policy.fundedAmount} tUSD8`),
        ui.div({ className: 'progress-bar' },
          ui.div({ className: 'progress-fill', style: `width:${pct}%;` }),
        ),
      ),
      ui.div({},
        ui.div({ className: 'policy-stat-label' }, 'Expires'),
        ui.div({ className: 'policy-stat-value text-sm' }, new Date(policy.expiryAt).toLocaleDateString()),
      ),
    ),

    ui.div({ className: 'policy-actions' },
      policy.status === 'PENDING_FUNDING'
        ? ui.button({
            onClick: async () => {
              const amount = prompt('Amount to fund (tUSD8):');
              if (!amount) return;
              const r = await withLoading(() => api.fundPolicy(policy.id, amount));
              if (r) { showToast(`Funded with ${amount} tUSD8!`); await refreshPolicies(); rerender(); }
            },
            className: 'btn btn-primary btn-sm',
          }, '⬡ Fund Policy')
        : ui.span({}),

      policy.status === 'ACTIVE'
        ? ui.button({
            onClick: async () => {
              if (!confirm('Revoke policy? The agent will be blocked immediately from all further payments.')) return;
              await withLoading(() => api.revokePolicy(policy.id));
              showToast('Policy revoked', 'info'); await refreshPolicies(); rerender();
            },
            className: 'btn btn-danger btn-sm',
          }, 'Revoke')
        : ui.span({}),
    ),
  );
}

function showCreatePolicyModal() {
  const biz = currentBusiness.value;
  if (!biz) { showToast('Register a business first', 'info'); return; }
  const agentAddr = prompt('Agent wallet address (0x...):');
  if (!agentAddr) return;
  const maxPmt = prompt('Max payment per transaction (tUSD8):', '10');
  if (!maxPmt) return;
  const budget = prompt('Total spending budget (tUSD8):', '50');
  if (!budget) return;
  const hours = parseInt(prompt('Expiry (hours):', '24') ?? '24', 10);
  const name = prompt('Policy name:', 'Supplier Payments') ?? 'Supplier Payments';

  void withLoading(() => api.createPolicy({
    businessId: biz.id, agentAddress: agentAddr,
    maxPaymentAmount: maxPmt, totalBudget: budget,
    expiryHours: hours, name,
  })).then(async (p) => {
    if (p) {
      const cpid = (p as Record<string, unknown>)['contractPolicyId'];
      showToast(`Policy created on-chain (ID: ${cpid ?? '?'})`);
      await refreshPolicies(); rerender();
    }
  });
}

// ── Suppliers ─────────────────────────────────────────────────────────────────
function SuppliersScreen() {
  return ui.div({},
    ui.div({ className: 'page-header' },
      ui.div({},
        ui.h1({ className: 'page-title' }, 'Suppliers'),
        ui.p({ className: 'page-subtitle' }, 'Authorized payment recipients'),
      ),
      ui.button({
        onClick: () => {
          const biz = currentBusiness.value;
          if (!biz) { showToast('Register a business first', 'info'); return; }
          const name = prompt('Supplier name:');
          if (!name) return;
          const wallet = prompt('Supplier wallet address (0x...):');
          if (!wallet) return;
          void withLoading(() => api.createSupplier({ businessId: biz.id, name, walletAddress: wallet }))
            .then(async (s) => { if (s) { showToast(`Supplier "${s.name}" added`); await refreshSuppliers(); rerender(); } });
        },
        className: 'btn btn-primary',
      }, '+ Add Supplier'),
    ),

    ui.div({ className: 'card' },
      suppliers.value.length === 0
        ? ui.div({ className: 'empty-state' },
            ui.div({ className: 'empty-icon' }, '◭'),
            ui.p({ className: 'empty-text' }, 'No suppliers yet. Add supplier wallets that the agent is authorized to pay.'),
          )
        : ui.div({ className: 'table-wrap' },
            ui.table({ className: 'data-table' },
              ui.thead({},
                ui.tr({},
                  ui.th({}, 'Name'),
                  ui.th({}, 'Wallet'),
                  ui.th({}, 'Status'),
                  ui.th({}, 'Added'),
                  ui.th({}, ''),
                )
              ),
              ui.tbody({},
                ...suppliers.value.map(s =>
                  ui.tr({},
                    ui.td({ style: 'font-weight:600;color:#f1f5f9;' }, s.name),
                    ui.td({ className: 'mono' }, truncate(s.walletAddress, 10, 8)),
                    ui.td({}, s.authorized
                      ? ui.span({ className: 'badge badge-green' }, 'Authorized')
                      : ui.span({ className: 'badge badge-gray' }, 'Deauthorized')
                    ),
                    ui.td({ className: 'text-muted text-sm' }, new Date(s.createdAt).toLocaleDateString()),
                    ui.td({},
                      ui.button({
                        onClick: async () => {
                          if (!confirm('Remove supplier authorization?')) return;
                          await withLoading(() => api.deleteSupplier(s.id));
                          showToast('Supplier removed', 'info'); await refreshSuppliers(); rerender();
                        },
                        className: 'btn btn-sm btn-ghost',
                      }, 'Remove'),
                    ),
                  )
                )
              )
            )
          ),
    ),
  );
}

// ── Payments ──────────────────────────────────────────────────────────────────
function PaymentsScreen() {
  const activePols = policies.value.filter(p => p.status === 'ACTIVE');
  const authSups = suppliers.value.filter(s => s.authorized);
  const reqs = paymentRequests.value;

  return ui.div({},
    ui.div({ className: 'page-header' },
      ui.div({},
        ui.h1({ className: 'page-title' }, 'Payment Requests'),
        ui.p({ className: 'page-subtitle' }, 'Create requests — the agent evaluates and executes'),
      ),
      ui.button({
        onClick: () => {
          const biz = currentBusiness.value;
          if (!biz) { showToast('Register a business first', 'info'); return; }
          if (!activePols.length) { showToast('No active funded policies', 'info'); return; }
          if (!authSups.length) { showToast('No authorized suppliers', 'info'); return; }

          const polOptions = activePols.map(p => `${p.name} (${p.id.slice(0, 8)})`).join('\n');
          const polId = prompt(`Select policy ID:\n${polOptions}`, activePols[0]?.id ?? '');
          if (!polId) return;
          const supOptions = authSups.map(s => `${s.name} (${s.id.slice(0, 8)})`).join('\n');
          const supId = prompt(`Select supplier ID:\n${supOptions}`, authSups[0]?.id ?? '');
          if (!supId) return;
          const amount = prompt('Amount (tUSD8):', '5');
          if (!amount) return;
          const ref = prompt('Payment reference:', `INV-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`);
          if (!ref) return;

          void withLoading(() => api.createPaymentRequest({
            businessId: biz.id, policyId: polId.trim(), supplierId: supId.trim(), amount, reference: ref,
          })).then(async (r) => { if (r) { showToast('Payment request created — agent will evaluate'); await refreshPayments(); rerender(); } });
        },
        className: 'btn btn-primary',
      }, '+ New Request'),
    ),

    ui.div({ className: 'card' },
      reqs.length === 0
        ? ui.div({ className: 'empty-state' },
            ui.div({ className: 'empty-icon' }, '↗'),
            ui.p({ className: 'empty-text' }, 'No payment requests yet. Create one and the agent will evaluate and execute it.'),
          )
        : ui.div({ className: 'table-wrap' },
            ui.table({ className: 'data-table' },
              ui.thead({},
                ui.tr({},
                  ui.th({}, 'Reference'),
                  ui.th({}, 'Amount'),
                  ui.th({}, 'Supplier'),
                  ui.th({}, 'Decision'),
                  ui.th({}, 'Status'),
                  ui.th({}, 'Action'),
                )
              ),
              ui.tbody({},
                ...reqs.map(req =>
                  ui.tr({},
                    ui.td({ className: 'mono' }, req.reference),
                    ui.td({ style: 'font-weight:600;color:#f1f5f9;' }, `${req.amount} tUSD8`),
                    ui.td({ className: 'text-muted text-sm' }, (req as unknown as Record<string,string>)['supplierName'] ?? truncate(req.supplierId, 6, 4)),
                    ui.td({},
                      req.agentDecision ? decisionBadge(req.agentDecision) : ui.span({ className: 'text-muted text-sm' }, '—'),
                    ),
                    ui.td({}, statusBadge(req.status)),
                    ui.td({},
                      req.status === 'PENDING'
                        ? ui.button({
                            onClick: async () => {
                              const r = await withLoading(() => api.executePayment(req.id)) as Record<string,string> | undefined;
                              if (r) {
                                if (r['agentDecision'] === 'APPROVED') showToast(`Payment submitted! tx: ${truncate(r['txHash'] ?? '', 10, 8)}`);
                                else showToast(`Rejected: ${(r['rejectionReason'] ?? '').replace(/_/g, ' ')}`, 'error');
                                await refreshPayments(); rerender();
                              }
                            },
                            className: 'btn btn-sm btn-primary',
                          }, 'Execute')
                        : req.rejectionReason
                          ? ui.span({ style: 'color:#f87171;font-size:11px;' }, req.rejectionReason.replace(/_/g, ' '))
                          : ui.span({ className: 'text-muted text-sm' }, '—'),
                    ),
                  )
                )
              )
            )
          ),
    ),
  );
}

// ── Transactions ──────────────────────────────────────────────────────────────
function TransactionsScreen() {
  return ui.div({},
    ui.div({ className: 'page-header' },
      ui.div({},
        ui.h1({ className: 'page-title' }, 'Transaction History'),
        ui.p({ className: 'page-subtitle' }, 'On-chain confirmed payments'),
      ),
    ),

    ui.div({ className: 'card' },
      transactions.value.length === 0
        ? ui.div({ className: 'empty-state' },
            ui.div({ className: 'empty-icon' }, '◫'),
            ui.p({ className: 'empty-text' }, 'No transactions yet.'),
          )
        : ui.div({ className: 'table-wrap' },
            ui.table({ className: 'data-table' },
              ui.thead({},
                ui.tr({},
                  ui.th({}, 'Tx Hash'),
                  ui.th({}, 'Status'),
                  ui.th({}, 'Block'),
                  ui.th({}, 'Confirmed'),
                  ui.th({}, 'On-chain Proof'),
                )
              ),
              ui.tbody({},
                ...transactions.value.map(tx =>
                  ui.tr({},
                    ui.td({ className: 'mono' }, truncate(tx.txHash, 12, 8)),
                    ui.td({}, statusBadge(tx.status)),
                    ui.td({ className: 'mono text-muted' }, String(tx.blockNumber ?? '—')),
                    ui.td({ className: 'text-muted text-sm' }, tx.confirmedAt ? new Date(tx.confirmedAt).toLocaleString() : '—'),
                    ui.td({},
                      ui.a({ href: `${AEVUM_EXPLORER_URL}/tx/${tx.txHash}`, target: '_blank', rel: 'noopener noreferrer', className: 'btn btn-xs btn-ghost' }, '↗ Explorer'),
                    ),
                  )
                )
              )
            )
          ),
    ),
  );
}

// ── Agent Activity ────────────────────────────────────────────────────────────
function ActivityScreen() {
  const all = paymentRequests.value;
  const approved = all.filter(r => r.agentDecision === 'APPROVED').length;
  const rejected = all.filter(r => r.agentDecision === 'REJECTED').length;
  const pending = all.filter(r => !r.agentDecision).length;

  return ui.div({},
    ui.div({ className: 'page-header' },
      ui.div({},
        ui.h1({ className: 'page-title' }, 'Agent Activity'),
        ui.p({ className: 'page-subtitle' }, 'Autonomous payment evaluation log'),
      ),
    ),

    ui.div({ className: 'stats-grid' },
      ui.div({ className: 'stat-card', style: '--accent: #22c55e' },
        ui.div({ className: 'stat-label' }, 'Approved'),
        ui.div({ className: 'stat-value' }, String(approved)),
      ),
      ui.div({ className: 'stat-card', style: '--accent: #ef4444' },
        ui.div({ className: 'stat-label' }, 'Rejected'),
        ui.div({ className: 'stat-value' }, String(rejected)),
      ),
      ui.div({ className: 'stat-card', style: '--accent: #f59e0b' },
        ui.div({ className: 'stat-label' }, 'Pending'),
        ui.div({ className: 'stat-value' }, String(pending)),
      ),
      ui.div({ className: 'stat-card', style: '--accent: #94a3b8' },
        ui.div({ className: 'stat-label' }, 'Total'),
        ui.div({ className: 'stat-value' }, String(all.length)),
      ),
    ),

    ui.div({ className: 'card' },
      ui.div({ className: 'card-title' }, 'Evaluation Log'),
      all.length === 0
        ? ui.div({ className: 'empty-state' },
            ui.div({ className: 'empty-icon' }, '⚡'),
            ui.p({ className: 'empty-text' }, 'No requests yet. The agent will appear here once payments are created.'),
          )
        : ui.div({},
            ...all.slice(0, 25).map(req =>
              ui.div({ className: 'activity-item' },
                ui.div({ style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;' },
                  ui.div({ style: 'display:flex;align-items:center;gap:10px;' },
                    ui.span({ className: 'activity-ref' }, req.reference),
                    ui.span({ style: 'font-size:12px;font-weight:600;color:#f1f5f9;' }, `${req.amount} tUSD8`),
                  ),
                  req.agentDecision ? decisionBadge(req.agentDecision) : ui.span({ className: 'badge badge-amber' }, 'PENDING'),
                ),
                ui.div({ className: 'activity-meta' },
                  `Supplier: ${(req as unknown as Record<string,string>)['supplierName'] ?? truncate(req.supplierId, 6, 4)}`,
                  req.rejectionReason ? ` • ✗ ${req.rejectionReason.replace(/_/g, ' ')}` : '',
                  req.agentDecision === 'APPROVED' ? ' • ✓ Executed on-chain' : '',
                ),
              )
            )
          ),
    ),
  );
}

// ── Root App ──────────────────────────────────────────────────────────────────
function App() {
  const screens: Record<AppView, () => ReturnType<typeof ui.div>> = {
    dashboard: DashboardScreen, wallet: WalletScreen, policies: PoliciesScreen,
    suppliers: SuppliersScreen, payments: PaymentsScreen,
    transactions: TransactionsScreen, activity: ActivityScreen,
  };
  const Screen = screens[currentView.value] ?? DashboardScreen;

  return ui.div({ style: 'display:flex;min-height:100vh;' },
    Sidebar(),

    // Toast
    _toast ? ui.div({ className: _toastClass }, '◉ ', _toast) : ui.span({}),

    // Loading bar
    _loading ? ui.div({ className: 'loading-bar' }) : ui.span({}),

    ui.main({ className: 'main' }, Screen()),
  );
}

// ── Re-render engine ──────────────────────────────────────────────────────────
const renderer = new BrowserDOMRenderer();
let mountedApp: ReturnType<typeof createApp> | null = null;

function rerender(): void {
  const container = document.getElementById('app');
  if (!container) return;
  if (mountedApp) {
    try { mountedApp.unmount(); } catch { /* ignore */ }
    mountedApp = null;
  }
  container.innerHTML = '';
  mountedApp = createApp(App, renderer);
  mountedApp.mount(container);
}

effect(() => {
  currentView.value; walletState.value; policies.value; suppliers.value;
  paymentRequests.value; transactions.value; currentBusiness.value;
  rerender();
});

// ── Data refresh helpers ──────────────────────────────────────────────────────
async function refreshPolicies() {
  const biz = currentBusiness.value; if (!biz) return;
  const { policies: p } = await api.getPolicies(biz.id); policies.set(p);
}
async function refreshSuppliers() {
  const biz = currentBusiness.value; if (!biz) return;
  const { suppliers: s } = await api.getSuppliers(biz.id); suppliers.set(s);
}
async function refreshPayments() {
  const biz = currentBusiness.value; if (!biz) return;
  const { requests } = await api.getPayments(biz.id); paymentRequests.set(requests);
}
async function refreshTransactions() {
  const biz = currentBusiness.value; if (!biz) return;
  const { transactions: t } = await api.getTransactions(biz.id); transactions.set(t);
}

export async function loadViewData(view: AppView) {
  const biz = currentBusiness.value; if (!biz) return;
  if (view === 'dashboard') { await refreshTransactions(); await refreshPayments(); }
  else if (view === 'policies') await refreshPolicies();
  else if (view === 'suppliers') await refreshSuppliers();
  else if (view === 'payments') { await refreshPolicies(); await refreshSuppliers(); await refreshPayments(); }
  else if (view === 'transactions') await refreshTransactions();
  else if (view === 'activity') await refreshPayments();
  rerender();
}

setInterval(() => { void loadViewData(currentView.value); }, 10_000);
