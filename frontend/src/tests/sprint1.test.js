/**
 * Automated Verification Suite for SupplySense AI Frontend Model.
 */
import { describe, expect, it } from 'vitest';
import {
  adminCreateUser,
  assignUserRole,
  authenticateUser,
  confirmSalesImport,
  createCategory,
  createInitialState,
  createProduct,
  createSupplier,
  filterProducts,
  getAuthenticatedUser,
  getInventoryRows,
  linkSupplierProduct,
  logoutSession,
  recordStockDispatchOrAdjustment,
  recordStockReceipt,
  updateProduct,
  updateReservedOrIncoming,
  updateSupplier,
  updateUserProfile,
} from '../services/supplySenseEngine';
import {
  buildSalesPreview,
  parseCsvText,
  validateFileFormat,
  validateRequiredColumns,
} from '../services/salesImportParser';

describe('Authentication, Logout, Profile, User Creation & RBAC', () => {
  it('authenticates manually, enforces RBAC, supports admin user creation, updates profile, and revokes token on logout', () => {
    const initial = createInitialState();

    expect(() => authenticateUser(initial, 'admin@supplysense.ai', 'WrongPass')).toThrow(/Invalid email or password/);

    const { state: loggedIn, user, token } = authenticateUser(initial, 'admin@supplysense.ai', 'Password@123');
    expect(user.role).toBe('admin');
    expect(getAuthenticatedUser(loggedIn, token).email).toBe('admin@supplysense.ai');

    const { state: withNewUser, user: created } = adminCreateUser(loggedIn, token, {
      fullName: 'Sara Tariq',
      email: 'sara@acmeretail.pk',
      password: 'Password@123',
      role: 'purchasing_officer',
      department: 'Procurement',
    });
    expect(created.role).toBe('purchasing_officer');

    const { state: updatedState, user: updatedUser } = updateUserProfile(withNewUser, token, {
      fullName: 'M. Abubakar Updated',
      companyName: 'Acme Retail PK',
      phone: '+92 300 9998887',
      department: 'Admin',
    });
    expect(updatedUser.fullName).toBe('M. Abubakar Updated');

    const { state: invLoggedIn, token: invToken } = authenticateUser(updatedState, 'inventory@supplysense.ai', 'Password@123');
    expect(() => assignUserRole(invLoggedIn, invToken, 4, 'admin', true)).toThrow(/Access denied/);

    const { state: adminBack, token: adminToken } = authenticateUser(invLoggedIn, 'admin@supplysense.ai', 'Password@123');
    const roleUpdated = assignUserRole(adminBack, adminToken, 4, 'purchasing_officer', true);
    expect(roleUpdated.users.find((u) => u.id === 4).role).toBe('purchasing_officer');

    const loggedOut = logoutSession(roleUpdated, adminToken);
    expect(() => getAuthenticatedUser(loggedOut, adminToken)).toThrow(/Authentication required/);
  });
});

describe('Product & Supplier Management', () => {
  it('creates, edits, categorizes, filters products and manages supplier deactivation', () => {
    const { state: s1, token } = authenticateUser(createInitialState(), 'admin@supplysense.ai', 'Password@123');

    const { state: s2, category } = createCategory(s1, token, { name: 'Wearables', description: 'Smart bands' });
    const { state: s3, product } = createProduct(s2, token, {
      sku: 'WB-9001',
      name: 'Fitness Band Lite',
      categoryId: category.id,
      unitPrice: 4800,
      costPrice: 3000,
      reorderPoint: 30,
    });

    expect(() =>
      createProduct(s3, token, {
        sku: 'WB-9001',
        name: 'Duplicate',
        unitPrice: 1000,
        costPrice: 500,
      })
    ).toThrow(/already exists/);

    const { state: s4 } = updateProduct(s3, token, product.id, { unitPrice: 5100 });
    const filtered = filterProducts(s4.products, { categoryId: category.id, search: 'Fitness' });
    expect(filtered).toHaveLength(1);
    expect(filtered[0].unitPrice).toBe(5100);

    const { state: s5, supplier } = createSupplier(s4, token, {
      name: 'Crescent Tech Traders',
      contactPerson: 'Hamza Ali',
      email: 'hamza@crescent.pk',
      phone: '+92 321 4455667',
      onTimeRate: 96.5,
    });
    const { supplier: deactivated } = updateSupplier(s5, token, supplier.id, { isActive: false });
    expect(deactivated.isActive).toBe(false);
    expect(deactivated.statusLabel).toBe('Inactive');
  });
});

describe('Supplier-Product Linking', () => {
  it('links multiple suppliers to the same product with prices, lead times, and preferred flag', () => {
    const { state: s1, token } = authenticateUser(createInitialState(), 'purchasing@supplysense.ai', 'Password@123');
    const { state: s2, link } = linkSupplierProduct(s1, token, {
      supplierId: 2,
      productId: 1,
      unitCost: 5150,
      leadTimeDays: 3,
      minOrderQty: 25,
      isPreferred: true,
    });

    const product1Links = s2.supplierProducts.filter((l) => l.productId === 1);
    expect(product1Links.length).toBeGreaterThanOrEqual(3);
    expect(link.isPreferred).toBe(true);
    expect(product1Links.filter((l) => l.isPreferred)).toHaveLength(1);
  });
});

describe('Inventory & Stock Movements', () => {
  it('records stock receipts, dispatches, adjustments, and prevents negative or reserved stock over-dispatch', () => {
    const { state: s1, token } = authenticateUser(createInitialState(), 'inventory@supplysense.ai', 'Password@123');

    // Product 4 starts with onHand=68, reserved=17
    const { state: s2, balance: afterReceipt } = recordStockReceipt(s1, token, {
      productId: 4,
      quantity: 20,
      reference: 'PO-2026-200',
      consumeIncoming: true,
    });
    expect(afterReceipt.onHand).toBe(88);

    const { state: s3, balance: afterDispatch } = recordStockDispatchOrAdjustment(s2, token, {
      productId: 4,
      type: 'dispatch',
      quantityDelta: -10,
      reference: 'ORD-9910',
    });
    expect(afterDispatch.onHand).toBe(78);

    expect(() =>
      recordStockDispatchOrAdjustment(s3, token, {
        productId: 4,
        type: 'dispatch',
        quantityDelta: -150,
        reference: 'ORD-9911',
      })
    ).toThrow(/Negative stock prevented/);

    expect(() =>
      recordStockDispatchOrAdjustment(s3, token, {
        productId: 4,
        type: 'dispatch',
        quantityDelta: -65,
        reference: 'ORD-9912',
      })
    ).toThrow(/reserved/);
  });

  it('calculates available stock separately from reserved and incoming balances', () => {
    const { state: s1, token } = authenticateUser(createInitialState(), 'inventory@supplysense.ai', 'Password@123');

    // Product 1 starts with onHand=447, reserved=65 -> available=382
    const p1Before = getInventoryRows(s1).find((r) => r.productId === 1);
    expect(p1Before.available).toBe(382);

    const { state: s2 } = updateReservedOrIncoming(s1, token, {
      productId: 1,
      action: 'reserve',
      quantity: 15,
      reference: 'HOLD-101',
    });
    const p1After = getInventoryRows(s2).find((r) => r.productId === 1);
    expect(p1After.onHand).toBe(447);
    expect(p1After.reserved).toBe(80);
    expect(p1After.available).toBe(367);
  });
});

describe('Sales Import, Validation, Preview & Duplicate Detection', () => {
  it('validates file formats, missing columns, previews rows, detects DB/in-file duplicates, and imports valid rows', () => {
    const { state: s1, token } = authenticateUser(createInitialState(), 'salesdata@supplysense.ai', 'Password@123');

    expect(validateFileFormat('notes.txt', 120).valid).toBe(false);
    expect(validateFileFormat('sales.xlsx', 1024).valid).toBe(true);
    expect(validateFileFormat('sales.csv', 512).valid).toBe(true);

    const missingCheck = validateRequiredColumns(['date', 'sku', 'notes']);
    expect(missingCheck.valid).toBe(false);
    expect(missingCheck.missingColumns).toEqual(['quantity', 'unit_price']);

    const csv = [
      'date,sku,quantity,unit_price,order_ref',
      '2026-11-30,EL-2048,10,8500,INV-9500',
      '2026-11-24,EL-2048,38,8500,INV-9001',
      '2026-11-30,EL-2048,10,8500,INV-9500',
      'bad-date,EL-2031,-5,12500,INV-9501',
    ].join('\n');

    const { headers, rows } = parseCsvText(csv);
    const colCheck = validateRequiredColumns(headers);
    expect(colCheck.valid).toBe(true);

    const { previewRows, summary } = buildSalesPreview(rows, colCheck.resolvedColumns, s1.salesRecords, s1.products);
    expect(summary.validRows).toBe(1);
    expect(summary.duplicateDbRows).toBe(1);
    expect(summary.duplicateFileRows).toBe(1);
    expect(summary.invalidRows).toBe(1);

    const { state: s2, batch } = confirmSalesImport(s1, token, {
      fileName: 'nov30_sales.csv',
      previewRows,
      skipDuplicates: true,
    });
    expect(batch.importedRows).toBe(1);
    expect(batch.duplicateRows).toBe(2);
    expect(batch.rejectedRows).toBe(1);
    expect(s2.salesRecords.length).toBe(s1.salesRecords.length + 1);
  });
});
