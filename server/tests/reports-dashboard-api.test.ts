import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { ROLE_DEFAULT_PERMISSIONS } from '../src/modules/auth/auth.constants';
import type { ReportsRepository } from '../src/modules/reports/reports.routes';
import { hashPassword } from '../src/utils/password';
import { InMemoryAuthRepository } from './helpers/inMemoryAuthRepo';

const ORIGIN = 'http://localhost:5173';
env.JWT_ACCESS_SECRET = 'reports-dashboard-integration-test-secret-32-chars!!';

const parseCookies = (headers: string[]) => {
  const m: Record<string, string> = {};
  for (const h of headers) {
    const [pair] = h.split(';');
    const i = pair.indexOf('=');
    if (i > 0) m[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
  }
  return m;
};

describe('Task 10 APIs: Dashboard Summary, 7 Reports & CSV Export (RBAC + Formula Neutralization)', () => {
  let authRepo: InMemoryAuthRepository;
  let server: http.Server;
  let baseUrl: string;
  let passHash: string;
  let ownerTokenA: string;
  let inventoryTokenA: string;
  let billingTokenA: string;
  let seenBusinessIds: string[];

  const login = async (identifier: string) => {
    const cRes = await fetch(`${baseUrl}/api/v1/auth/csrf`);
    const cJson = (await cRes.json()) as { data: { csrfToken: string } };
    const cookies = parseCookies(cRes.headers.getSetCookie());
    const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: Object.entries(cookies)
          .map(([k, v]) => `${k}=${v}`)
          .join('; '),
        'X-CSRF-Token': cJson.data.csrfToken,
      },
      body: JSON.stringify({ identifier, password: 'TestPassword123' }),
    });
    assert.equal(res.status, 200);
    return ((await res.json()) as { data: { accessToken: string } }).data.accessToken;
  };

  before(async () => {
    passHash = await hashPassword('TestPassword123');
  });

  beforeEach(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((r) => server.close(() => r()));
    }
    seenBusinessIds = [];
    authRepo = new InMemoryAuthRepository();

    const bizA = authRepo.seedBusiness({ name: 'Sri Balaji', code: 'SBM01', status: 'ACTIVE' });
    const ownerRole = authRepo.seedRole({
      businessId: bizA.id,
      key: 'OWNER',
      name: 'Owner',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.OWNER,
    });
    const invRole = authRepo.seedRole({
      businessId: bizA.id,
      key: 'INVENTORY',
      name: 'Inventory',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.INVENTORY,
    });
    const billRole = authRepo.seedRole({
      businessId: bizA.id,
      key: 'BILLING',
      name: 'Billing',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.BILLING,
    });

    authRepo.seedUser({
      businessId: bizA.id,
      roleId: ownerRole.id,
      fullName: 'Owner',
      username: 'owner.r',
      phone: '9876543210',
      passwordHash: passHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });
    authRepo.seedUser({
      businessId: bizA.id,
      roleId: invRole.id,
      fullName: 'Inv',
      username: 'inv.r',
      phone: '9876543211',
      passwordHash: passHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });
    authRepo.seedUser({
      businessId: bizA.id,
      roleId: billRole.id,
      fullName: 'Bill',
      username: 'bill.r',
      phone: '9876543212',
      passwordHash: passHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });

    const record = (bid: string) => seenBusinessIds.push(bid);
    const reportsRepo: ReportsRepository = {
      async getInventoryCounts(bid) {
        record(bid);
        return { totalProducts: 12, lowStockCount: 2, outOfStockCount: 1 };
      },
      async getFinancialSummary(bid) {
        record(bid);
        return {
          invoiceCount: 5,
          grossSalesPaise: 500000,
          returnCreditsPaise: 50000,
          netSalesPaise: 450000,
          totalCollectedPaise: 300000,
          totalOutstandingPaise: 150000,
          pendingInvoiceCount: 2,
          activeCustomerCount: 4,
        };
      },
      async getSalesData(bid, from, to) {
        record(bid);
        return {
          range: { from, to },
          summary: {
            totalInvoices: 2,
            grossSalesPaise: 500000,
            returnCreditsPaise: 50000,
            netSalesPaise: 450000,
            averageInvoicePaise: 250000,
          },
          trend: [
            {
              dateKey: from,
              invoiceCount: 2,
              grossSalesPaise: 500000,
              returnCreditsPaise: 50000,
              netSalesPaise: 450000,
              taxPaise: 25000,
            },
          ],
        };
      },
      async getCollectionsData(bid, from, to) {
        record(bid);
        return {
          range: { from, to },
          totalCollectedPaise: 300000,
          outgoingRefundsPaise: 50000,
          outgoingRefundCount: 1,
          byMethod: [{ method: 'UPI', count: 1, amountPaise: 300000 }],
          trend: [{ dateKey: from, count: 1, amountPaise: 300000 }],
        };
      },
      async getOutstandingData(bid) {
        record(bid);
        return {
          totalOutstandingPaise: 150000,
          items: [
            {
              invoiceId: 'inv-1',
              invoiceNumber: 'INV-1',
              customerName: '=CMD("evil")',
              dateKey: '2026-12-27',
              grandTotalPaise: 300000,
              amountPaidPaise: 150000,
              returnedCreditPaise: 0,
              effectiveBalanceDuePaise: 150000,
              paymentStatus: 'PARTIAL',
            },
          ],
        };
      },
      async getPurchasesData(bid, from, to) {
        record(bid);
        return {
          range: { from, to },
          totalPurchaseValuePaise: 200000,
          trend: [{ dateKey: from, count: 1, totalValuePaise: 200000 }],
          exportRows: [
            {
              purchaseReference: 'PO-1',
              supplierName: 'Deccan Agro',
              purchaseDate: from,
              grandTotalPaise: 200000,
              stockStatus: 'RECEIVED',
            },
          ],
        };
      },
      async getProductsData(bid, from, to) {
        record(bid);
        return {
          range: { from, to },
          items: [
            {
              productId: 'p1',
              sku: 'SKU-1',
              productName: 'Rice 25kg',
              category: 'Grains',
              quantitySold: 5,
              quantityReturned: 1,
              grossSalesPaise: 500000,
              returnCreditsPaise: 50000,
              netSalesPaise: 450000,
            },
          ],
        };
      },
      async getCustomersData(bid, from, to) {
        record(bid);
        return {
          range: { from, to },
          items: [
            {
              customerId: 'c1',
              customerName: '+SUM(A1)',
              invoiceCount: 2,
              grossSalesPaise: 500000,
              outstandingPaise: 150000,
            },
          ],
        };
      },
      async getInventoryData(bid) {
        record(bid);
        return {
          totalActiveSkus: 1,
          totalUnitsInStock: 10,
          lowStockCount: 0,
          outOfStockCount: 0,
          items: [
            {
              productId: 'p1',
              name: 'Rice 25kg',
              sku: 'SKU-1',
              category: 'Grains',
              unit: 'Bag',
              availableStock: 10,
              lowStockThreshold: 5,
            },
          ],
        };
      },
    };

    const app = createApp({
      auth: { repo: authRepo, allowedOriginsProvider: () => [ORIGIN] },
      reports: { repo: reportsRepo, authRepo },
    });
    server = http.createServer(app);
    await new Promise<void>((r) => server.listen(0, r));
    baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    ownerTokenA = await login('owner.r');
    inventoryTokenA = await login('inv.r');
    billingTokenA = await login('bill.r');
  });

  after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((r) => server.close(() => r()));
    }
  });

  it('gates dashboard financials behind reports:export so INVENTORY and BILLING roles never receive revenue', async () => {
    const ownerRes = await fetch(`${baseUrl}/api/v1/dashboard/summary`, {
      headers: { Authorization: `Bearer ${ownerTokenA}` },
    });
    assert.equal(ownerRes.status, 200);
    const ownerData = (
      (await ownerRes.json()) as { data: { financials: { netSalesPaise: number } | null } }
    ).data;
    assert.equal(ownerData.financials?.netSalesPaise, 450000);

    for (const token of [inventoryTokenA, billingTokenA]) {
      const res = await fetch(`${baseUrl}/api/v1/dashboard/summary`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(res.status, 200);
      const data = (
        (await res.json()) as { data: { inventory: { totalProducts: number }; financials: null } }
      ).data;
      assert.equal(data.inventory.totalProducts, 12);
      assert.equal(data.financials, null);
    }
  });

  it('serves all 7 report endpoints, rejects oversized/reversed date windows, enforces RBAC, and neutralizes CSV formula injection', async () => {
    const range = 'from=2026-12-01&to=2026-12-28';

    // Validation: reversed range & > 366 days
    const reversed = await fetch(`${baseUrl}/api/v1/reports/sales?from=2026-12-28&to=2026-12-01`, {
      headers: { Authorization: `Bearer ${ownerTokenA}` },
    });
    assert.equal(reversed.status, 400);

    const tooLarge = await fetch(`${baseUrl}/api/v1/reports/sales?from=2024-01-01&to=2026-12-28`, {
      headers: { Authorization: `Bearer ${ownerTokenA}` },
    });
    assert.equal(tooLarge.status, 400);

    // RBAC: INVENTORY can view /inventory but NOT /sales or CSV export
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/reports/inventory`, {
          headers: { Authorization: `Bearer ${inventoryTokenA}` },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/reports/sales?${range}`, {
          headers: { Authorization: `Bearer ${inventoryTokenA}` },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/reports/sales/export?${range}`, {
          headers: { Authorization: `Bearer ${inventoryTokenA}` },
        })
      ).status,
      403,
    );

    // OWNER can read all 7 endpoints
    for (const ep of [
      `/sales?${range}`,
      `/collections?${range}`,
      `/outstanding`,
      `/purchases?${range}`,
      `/products?${range}`,
      `/customers?${range}`,
      `/inventory`,
    ]) {
      const r = await fetch(`${baseUrl}/api/v1/reports${ep}`, {
        headers: { Authorization: `Bearer ${ownerTokenA}` },
      });
      assert.equal(r.status, 200, `Expected 200 for /reports${ep}`);
    }

    // CSV formula-injection neutralization end-to-end
    const csvRes = await fetch(`${baseUrl}/api/v1/reports/outstanding/export?${range}`, {
      headers: { Authorization: `Bearer ${ownerTokenA}` },
    });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type') ?? '', /text\/csv/i);
    assert.match(csvRes.headers.get('content-disposition') ?? '', /attachment;/i);
    const csvText = await csvRes.text();
    assert.match(csvText, /"'=CMD\(""evil""\)"/);
    assert.ok(seenBusinessIds.length >= 9);
  });
});
