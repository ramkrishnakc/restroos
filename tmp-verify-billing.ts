import assert from 'node:assert/strict';
import http from 'node:http';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

async function main() {
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  process.env.MONGODB_URI = replSet.getUri('restroos_verify');
  process.env.ADMIN_PASSCODE = 'VerifyPass#2026';
  process.env.SESSION_SECRET = 'verify-secret-key-at-least-32-chars-long';

  const { createNestBackend } = await import('./apps/api/src/main.ts');
  const { server: expressApp, shutdown } = await createNestBackend();

  const httpServer = http.createServer(expressApp);
  await new Promise<void>(resolve => httpServer.listen(0, '127.0.0.1', resolve));
  const address = httpServer.address();
  assert(address && typeof address === 'object', 'Expected valid server address');
  const base = `http://127.0.0.1:${address.port}/api`;

  async function api(path: string, init: RequestInit & { token?: string } = {}) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };
    if (init.token) {
      headers.Authorization = `Bearer ${init.token}`;
    }
    const res = await fetch(`${base}${path}`, { ...init, headers });
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: res.status, data: json };
  }

  try {
    // 1. Login as seeded tenant owner
    const loginRes = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'owner@saffronhearth.com', password: 'VerifyPass#2026' }),
    });
    assert(loginRes.status === 200 || loginRes.status === 201, `Login failed: ${JSON.stringify(loginRes.data)}`);
    const token: string = loginRes.data.token;
    assert(token, 'Expected token from login');
    console.log('1. Login OK');

    // 2. Fetch POS bootstrap data (tables + menu items)
    const tablesRes = await api('/operations/tables', { token });
    assert.equal(tablesRes.status, 200);
    const tables: any[] = tablesRes.data;
    assert(tables.length >= 2, 'Expected at least 2 seeded tables');

    const menuRes = await api('/operations/menu', { token });
    assert.equal(menuRes.status, 200);
    const menu: any[] = menuRes.data;
    assert(menu.length >= 2, 'Expected at least 2 seeded menu items');
    console.log(`2. Bootstrap OK (${tables.length} tables, ${menu.length} menu items)`);

    // 3. Join & Unjoin Tables
    const combinableTables = tables.filter(t => t.isCombinable !== false).slice(0, 2);
    assert(combinableTables.length >= 2, 'Need 2 combinable tables');
    const tIds = combinableTables.map(t => t._id);
    const joinRes = await api('/operations/tables/join', {
      method: 'POST',
      token,
      body: JSON.stringify({ tableIds: tIds }),
    });
    assert.equal(joinRes.status, 201, `Join tables failed: ${JSON.stringify(joinRes.data)}`);
    assert.equal(joinRes.data.joinedTableNumbers.length, 2);

    const unjoinRes = await api('/operations/tables/unjoin', {
      method: 'POST',
      token,
      body: JSON.stringify({ tableIds: tIds }),
    });
    assert.equal(unjoinRes.status, 201, `Unjoin failed: ${JSON.stringify(unjoinRes.data)}`);
    console.log('3. Table Join & Unjoin OK');

    // 4. Create POS order with joined tables + Cash tender + changeDue
    const itemA = menu[0];
    const itemB = menu[1];
    const cashOrderRes = await api('/operations/orders', {
      method: 'POST',
      token,
      body: JSON.stringify({
        serviceType: 'Dine-In',
        channel: 'POS',
        tableNumber: combinableTables[0].tableNumber,
        joinedTableNumbers: combinableTables.map(t => t.tableNumber),
        customerName: 'Table Party',
        paymentMethod: 'Cash',
        cashTendered: 5000,
        items: [
          { menuItemId: itemA._id, name: itemA.name, qty: 2, unitPrice: itemA.price },
          { menuItemId: itemB._id, name: itemB.name, qty: 2, unitPrice: itemB.price },
        ],
      }),
    });
    assert.equal(cashOrderRes.status, 201, `Create cash order failed: ${JSON.stringify(cashOrderRes.data)}`);
    assert.deepEqual(
      cashOrderRes.data.joinedTableNumbers,
      combinableTables.map(t => t.tableNumber)
    );
    assert.equal(cashOrderRes.data.paymentStatus, 'Paid');
    assert.equal(cashOrderRes.data.cashTendered, 5000);
    assert(cashOrderRes.data.changeDue > 0, 'Expected positive changeDue');
    console.log('4. Joined-Table Cash Order OK');

    // 5. Create Pay Later order -> split equal -> custom mismatch -> by_items -> unsplit
    const splitOrderRes = await api('/operations/orders', {
      method: 'POST',
      token,
      body: JSON.stringify({
        serviceType: 'Dine-In',
        channel: 'POS',
        tableNumber: combinableTables[0].tableNumber,
        customerName: 'Split Group',
        paymentMethod: 'Pay Later',
        items: [
          { menuItemId: itemA._id, name: itemA.name, qty: 2, unitPrice: itemA.price },
          { menuItemId: itemB._id, name: itemB.name, qty: 1, unitPrice: itemB.price },
        ],
      }),
    });
    assert.equal(splitOrderRes.status, 201);
    const orderId = splitOrderRes.data._id;
    const totalAmount: number = splitOrderRes.data.totalAmount;

    // 5a. Equal split (3 ways)
    const eqRes = await api(`/operations/orders/${orderId}/split-bill`, {
      method: 'POST',
      token,
      body: JSON.stringify({ splitMode: 'equal', count: 3 }),
    });
    assert.equal(eqRes.status, 201, `Equal split failed: ${JSON.stringify(eqRes.data)}`);
    assert.equal(eqRes.data.billSplits.length, 3);
    const eqSum = Number(eqRes.data.billSplits.reduce((s: number, b: any) => s + b.amountDue, 0).toFixed(2));
    assert(Math.abs(eqSum - totalAmount) < 0.02, `Equal sum ${eqSum} != ${totalAmount}`);

    // 5b. Custom amount mismatch should fail 400
    const badCustomRes = await api(`/operations/orders/${orderId}/split-bill`, {
      method: 'POST',
      token,
      body: JSON.stringify({
        splitMode: 'custom_amount',
        splits: [
          { label: 'Share 1', amountDue: 10 },
          { label: 'Share 2', amountDue: 10 },
        ],
      }),
    });
    assert.equal(badCustomRes.status, 400, 'Expected custom split mismatch to fail with 400');

    // 5c. Valid custom_amount split
    const half = Number((totalAmount / 2).toFixed(2));
    const rem = Number((totalAmount - half).toFixed(2));
    const customRes = await api(`/operations/orders/${orderId}/split-bill`, {
      method: 'POST',
      token,
      body: JSON.stringify({
        splitMode: 'custom_amount',
        splits: [
          { label: 'Share A', customerName: 'Alice', amountDue: half },
          { label: 'Share B', customerName: 'Bob', amountDue: rem },
        ],
      }),
    });
    assert.equal(customRes.status, 201, `Custom split failed: ${JSON.stringify(customRes.data)}`);

    // 5d. By-items split
    const byItemsRes = await api(`/operations/orders/${orderId}/split-bill`, {
      method: 'POST',
      token,
      body: JSON.stringify({
        splitMode: 'by_items',
        splits: [
          {
            label: 'Seat 1',
            customerName: 'Alice',
            items: [{ menuItemId: itemA._id, name: itemA.name, qty: 2, unitPrice: itemA.price }],
          },
          {
            label: 'Seat 2',
            customerName: 'Bob',
            items: [{ menuItemId: itemB._id, name: itemB.name, qty: 1, unitPrice: itemB.price }],
          },
        ],
      }),
    });
    assert.equal(byItemsRes.status, 201, `By-items split failed: ${JSON.stringify(byItemsRes.data)}`);
    assert.equal(byItemsRes.data.billSplits.length, 2);

    // 5e. Unsplit & re-split equal (2 ways)
    const unsplitRes = await api(`/operations/orders/${orderId}/unsplit-bill`, {
      method: 'POST',
      token,
    });
    assert.equal(unsplitRes.status, 201);
    assert.equal(unsplitRes.data.isSplitBill, false);

    const twoWayRes = await api(`/operations/orders/${orderId}/split-bill`, {
      method: 'POST',
      token,
      body: JSON.stringify({ splitMode: 'equal', count: 2 }),
    });
    assert.equal(twoWayRes.status, 201);
    const [split1, split2] = twoWayRes.data.billSplits;
    console.log('5. Equal / Custom / By-Items / Unsplit OK');

    // 6. Generate QR for split1 -> fetch public QR -> tampered confirm ignored -> replay rejected
    const qrGenRes = await api(`/operations/orders/${orderId}/qr-session`, {
      method: 'POST',
      token,
      body: JSON.stringify({ splitId: split1.splitId }),
    });
    assert.equal(qrGenRes.status, 201, `QR session create failed: ${JSON.stringify(qrGenRes.data)}`);
    const qrToken = qrGenRes.data.token;
    assert(qrGenRes.data.qrDataUrl.startsWith('data:image/png;base64,'));

    const publicQrRes = await api(`/public/qr-pay/${qrToken}`);
    assert.equal(publicQrRes.status, 200);
    assert.equal(publicQrRes.data.fixedAmount, split1.amountDue);
    assert(publicQrRes.data.accountNumber, 'Expected fixed destination accountNumber');

    // Attempt tampering amount & accountNumber in POST payload
    const qrConfirmRes = await api(`/public/qr-pay/${qrToken}/confirm`, {
      method: 'POST',
      body: JSON.stringify({
        paymentMethod: 'QR Payment',
        amount: 0.01,
        fixedAmount: 0.01,
        accountNumber: 'HACKED-ACCT',
        customerNote: 'Paid from phone',
      }),
    });
    assert.equal(qrConfirmRes.status, 201, `QR confirm failed: ${JSON.stringify(qrConfirmRes.data)}`);
    assert.equal(qrConfirmRes.data.session.status, 'Paid');
    assert.equal(qrConfirmRes.data.payment.amount, split1.amountDue, 'Must use server fixedAmount');
    assert.equal(
      qrConfirmRes.data.payment.settlementAccount,
      qrGenRes.data.qrMerchantCode || qrGenRes.data.accountNumber,
      'Must ignore tampered accountNumber'
    );

    // Duplicate confirm must fail
    const dupConfirmRes = await api(`/public/qr-pay/${qrToken}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ paymentMethod: 'QR Payment' }),
    });
    assert(dupConfirmRes.status >= 400, `Expected duplicate QR confirm rejection, got ${dupConfirmRes.status}`);
    console.log('6. QR Session, Server-Fixed Amount/Account & Duplicate Guard OK');

    // 7. Settle split2 via Mobile Banking + Print recording
    const settleRes = await api(`/operations/orders/${orderId}/settle`, {
      method: 'POST',
      token,
      body: JSON.stringify({
        splitId: split2.splitId,
        paymentMethod: 'Mobile Banking',
        paymentReference: 'MB-99102',
      }),
    });
    assert.equal(settleRes.status, 201, `Settle split2 failed: ${JSON.stringify(settleRes.data)}`);
    assert.equal(settleRes.data.order.paymentStatus, 'Paid');
    assert.equal(settleRes.data.payment.method, 'Mobile Banking');

    const printMasterRes = await api(`/operations/orders/${orderId}/print`, {
      method: 'POST',
      token,
      body: JSON.stringify({}),
    });
    assert.equal(printMasterRes.status, 201);
    assert.equal(printMasterRes.data.printCount, 1);

    const printSplitRes = await api(`/operations/orders/${orderId}/print`, {
      method: 'POST',
      token,
      body: JSON.stringify({ splitId: split1.splitId }),
    });
    assert.equal(printSplitRes.status, 201);
    const printedSplit = printSplitRes.data.billSplits.find((s: any) => s.splitId === split1.splitId);
    assert.equal(printedSplit.printCount, 1);
    console.log('7. Split Settlement & Print Tracking OK');

    // 8. Refund split2 payment inside ACID transaction & check double-refund prevention
    const payment2Id = settleRes.data.payment._id;
    const refundRes = await api(`/finance/payments/${payment2Id}/refund`, {
      method: 'PATCH',
      token,
    });
    assert.equal(refundRes.status, 200, `Refund failed: ${JSON.stringify(refundRes.data)}`);
    assert.equal(refundRes.data.status, 'Refunded');

    const updatedOrderRes = await api(`/operations/orders`, { token });
    const reloaded = updatedOrderRes.data.find((o: any) => o._id === orderId);
    assert.equal(reloaded.paymentStatus, 'Partial');
    const reloadedSplit2 = reloaded.billSplits.find((s: any) => s.splitId === split2.splitId);
    assert.equal(reloadedSplit2.paymentStatus, 'Refunded');

    const dupRefundRes = await api(`/finance/payments/${payment2Id}/refund`, {
      method: 'PATCH',
      token,
    });
    assert.equal(dupRefundRes.status, 400, 'Expected duplicate refund rejection');
    console.log('8. Transactional Refund & Double-Refund Prevention OK');

    console.log('\nALL LIVE BILLING, QR, SPLIT, TABLE-JOIN & TRANSACTION TESTS PASSED!');
  } finally {
    await new Promise<void>(resolve => httpServer.close(() => resolve()));
    await shutdown();
    await replSet.stop();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
