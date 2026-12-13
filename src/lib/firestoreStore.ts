// Medical Reminder — Firebase Edition (v2.0.0)
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from './firebase';
import {
  addDaysISO,
  diffDaysISO,
  getExpiryCategory,
  todayISO,
} from '../utils/date';
import {
  isValidCalendarDateISO,
  sanitizeFileName,
  sanitizeMultilineText,
  sanitizePlainText,
} from '../utils/sanitize';
import type {
  Batch,
  BatchStatus,
  Customer,
  DashboardData,
  Language,
  Medicine,
  Order,
  OrderItem,
  OrderStatus,
  Purchase,
  ReminderStatus,
  ReturnBatchItem,
  StoreProfile,
  StoreSettings,
} from '../types';

export const DEFAULT_REFILL_TEMPLATE =
  'Hello {customer_name}, this is a friendly reminder from {store_name}. Your refill for {medicine_name} is due around {refill_date}. Reply to reserve your medicines.';

export const DEFAULT_ORDER_READY_TEMPLATE =
  'Hello {customer_name}, your medicine order at {store_name} is now ready for pickup.';

const PHONE_RE = /^[+\d\s()-]{6,25}$/;
const MAX_QUERY_CUSTOMERS = 500;
const MAX_QUERY_PURCHASES = 1000;
const MAX_QUERY_MEDICINES = 500;
const MAX_QUERY_BATCHES = 1500;
const MAX_QUERY_ORDERS = 1000;

function tsToISO(val: unknown): string {
  if (!val) return '';
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return '';
}

function normalizePhone(raw: string, fieldName: string): string {
  const cleaned = sanitizePlainText(raw, 25);
  if (!PHONE_RE.test(cleaned)) {
    throw new Error(`Please enter a valid ${fieldName} (6-25 digits/characters).`);
  }
  return cleaned;
}

function normalizeOptionalPhone(raw: string): string {
  const cleaned = sanitizePlainText(raw, 25);
  if (!cleaned) return '';
  if (!PHONE_RE.test(cleaned)) {
    throw new Error('WhatsApp number must be 6-25 characters (digits, +, spaces, parentheses, or hyphens).');
  }
  return cleaned;
}

function storeDocRef(uid: string) {
  return doc(db, 'stores', uid);
}

function settingsDocRef(uid: string) {
  return doc(db, 'stores', uid, 'settings', 'default');
}

function subCol(uid: string, name: 'customers' | 'purchases' | 'medicines' | 'batches' | 'orders' | 'prescriptions') {
  return collection(db, 'stores', uid, name);
}

function defaultSettingsObject(uid: string, language: Language = 'en'): StoreSettings {
  return {
    id: 'default',
    storeId: uid,
    reminderLeadDays: 5,
    expiringSoonDays: 30,
    expiringDays: 60,
    whatsappRefillTemplate: DEFAULT_REFILL_TEMPLATE,
    whatsappOrderReadyTemplate: DEFAULT_ORDER_READY_TEMPLATE,
    language,
    updatedAt: new Date().toISOString(),
  };
}

function mapStore(uid: string, data: DocumentData): StoreProfile {
  return {
    id: uid,
    ownerUid: String(data.ownerUid || uid),
    name: String(data.name || ''),
    phone: String(data.phone || ''),
    address: String(data.address || ''),
    createdAt: tsToISO(data.createdAt),
    updatedAt: tsToISO(data.updatedAt),
  };
}

function mapSettings(uid: string, data: DocumentData): StoreSettings {
  return {
    id: 'default',
    storeId: String(data.storeId || uid),
    reminderLeadDays: Number(data.reminderLeadDays ?? 5),
    expiringSoonDays: Number(data.expiringSoonDays ?? 30),
    expiringDays: Number(data.expiringDays ?? 60),
    whatsappRefillTemplate: String(data.whatsappRefillTemplate || DEFAULT_REFILL_TEMPLATE),
    whatsappOrderReadyTemplate: String(data.whatsappOrderReadyTemplate || DEFAULT_ORDER_READY_TEMPLATE),
    language: data.language === 'hi' ? 'hi' : 'en',
    updatedAt: tsToISO(data.updatedAt),
  };
}

export async function getStoreContext(uid: string): Promise<{
  store: StoreProfile | null;
  settings: StoreSettings | null;
}> {
  const storePath = `stores/${uid}`;
  let storeSnap;
  try {
    storeSnap = await getDoc(storeDocRef(uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, storePath);
  }

  if (!storeSnap.exists()) {
    return { store: null, settings: null };
  }

  const settingsPath = `stores/${uid}/settings/default`;
  let settingsSnap;
  try {
    settingsSnap = await getDoc(settingsDocRef(uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, settingsPath);
  }

  const store = mapStore(uid, storeSnap.data());
  const settings = settingsSnap.exists()
    ? mapSettings(uid, settingsSnap.data())
    : defaultSettingsObject(uid);

  return { store, settings };
}

export async function createStoreProfile(
  uid: string,
  input: { name: string; phone: string; address: string; language: Language },
): Promise<{ store: StoreProfile; settings: StoreSettings }> {
  const name = sanitizePlainText(input.name, 120);
  if (name.length < 2) {
    throw new Error('Store name must be at least 2 characters.');
  }
  const phone = normalizePhone(input.phone, 'store phone number');
  const address = sanitizeMultilineText(input.address, 300);
  if (address.length < 3) {
    throw new Error('Store address must be at least 3 characters.');
  }
  const language: Language = input.language === 'hi' ? 'hi' : 'en';

  const batch = writeBatch(db);
  batch.set(storeDocRef(uid), {
    ownerUid: uid,
    name,
    phone,
    address,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(settingsDocRef(uid), {
    storeId: uid,
    reminderLeadDays: 5,
    expiringSoonDays: 30,
    expiringDays: 60,
    whatsappRefillTemplate: DEFAULT_REFILL_TEMPLATE,
    whatsappOrderReadyTemplate: DEFAULT_ORDER_READY_TEMPLATE,
    language,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `stores/${uid}`);
  }

  const ctx = await getStoreContext(uid);
  if (!ctx.store || !ctx.settings) {
    throw new Error('Store was created but could not be loaded.');
  }
  return { store: ctx.store, settings: ctx.settings };
}

export async function updateStoreAndSettings(
  uid: string,
  input: {
    name: string;
    phone: string;
    address: string;
    reminderLeadDays: number;
    expiringSoonDays: number;
    expiringDays: number;
    whatsappRefillTemplate: string;
    whatsappOrderReadyTemplate: string;
    language: Language;
  },
): Promise<void> {
  const name = sanitizePlainText(input.name, 120);
  if (name.length < 2) throw new Error('Store name must be at least 2 characters.');
  const phone = normalizePhone(input.phone, 'store phone number');
  const address = sanitizeMultilineText(input.address, 300);
  if (address.length < 3) throw new Error('Store address must be at least 3 characters.');

  const reminderLeadDays = Math.trunc(Number(input.reminderLeadDays));
  const expiringSoonDays = Math.trunc(Number(input.expiringSoonDays));
  const expiringDays = Math.trunc(Number(input.expiringDays));

  if (!Number.isInteger(reminderLeadDays) || reminderLeadDays < 1 || reminderLeadDays > 30) {
    throw new Error('Reminder lead days must be between 1 and 30.');
  }
  if (!Number.isInteger(expiringSoonDays) || expiringSoonDays < 7 || expiringSoonDays > 90) {
    throw new Error('Expiring Soon warning must be between 7 and 90 days.');
  }
  if (!Number.isInteger(expiringDays) || expiringDays < 15 || expiringDays > 180) {
    throw new Error('Early expiry notice must be between 15 and 180 days.');
  }
  if (expiringDays <= expiringSoonDays) {
    throw new Error('Early expiry notice must be greater than Expiring Soon warning.');
  }

  const whatsappRefillTemplate = sanitizeMultilineText(input.whatsappRefillTemplate, 1000);
  const whatsappOrderReadyTemplate = sanitizeMultilineText(input.whatsappOrderReadyTemplate, 1000);
  if (whatsappRefillTemplate.length < 10 || whatsappOrderReadyTemplate.length < 10) {
    throw new Error('WhatsApp templates must be at least 10 characters.');
  }

  const language: Language = input.language === 'hi' ? 'hi' : 'en';

  const batch = writeBatch(db);
  batch.update(storeDocRef(uid), {
    name,
    phone,
    address,
    updatedAt: serverTimestamp(),
  });
  batch.set(
    settingsDocRef(uid),
    {
      storeId: uid,
      reminderLeadDays,
      expiringSoonDays,
      expiringDays,
      whatsappRefillTemplate,
      whatsappOrderReadyTemplate,
      language,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `stores/${uid}/settings/default`);
  }
}

export async function updateLanguageSetting(uid: string, language: Language): Promise<void> {
  const path = `stores/${uid}/settings/default`;
  const lang: Language = language === 'hi' ? 'hi' : 'en';
  try {
    const ref = settingsDocRef(uid);
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        language: lang,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        storeId: uid,
        reminderLeadDays: 5,
        expiringSoonDays: 30,
        expiringDays: 60,
        whatsappRefillTemplate: DEFAULT_REFILL_TEMPLATE,
        whatsappOrderReadyTemplate: DEFAULT_ORDER_READY_TEMPLATE,
        language: lang,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

async function fetchCustomersRaw(uid: string): Promise<Customer[]> {
  const path = `stores/${uid}/customers`;
  try {
    const snap = await getDocs(query(subCol(uid, 'customers'), limit(MAX_QUERY_CUSTOMERS)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          storeId: String(data.storeId || uid),
          fullName: String(data.fullName || ''),
          phone: String(data.phone || ''),
          whatsappNumber: String(data.whatsappNumber || ''),
          reminderConsent: Boolean(data.reminderConsent),
          notes: String(data.notes || ''),
          createdAt: tsToISO(data.createdAt),
          updatedAt: tsToISO(data.updatedAt),
        } satisfies Customer;
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

async function fetchPurchasesRaw(uid: string): Promise<Purchase[]> {
  const path = `stores/${uid}/purchases`;
  try {
    const snap = await getDocs(query(subCol(uid, 'purchases'), limit(MAX_QUERY_PURCHASES)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        storeId: String(data.storeId || uid),
        customerId: String(data.customerId || ''),
        medicineName: String(data.medicineName || ''),
        quantity: Number(data.quantity || 1),
        purchaseDate: String(data.purchaseDate || ''),
        daysOfSupply: Number(data.daysOfSupply || 1),
        refillDate: String(data.refillDate || ''),
        reminderStatus: (data.reminderStatus || 'due') as ReminderStatus,
        remindedAt: data.remindedAt ? tsToISO(data.remindedAt) : null,
        purchasedAt: data.purchasedAt ? tsToISO(data.purchasedAt) : null,
        notes: String(data.notes || ''),
        createdAt: tsToISO(data.createdAt),
        updatedAt: tsToISO(data.updatedAt),
      } satisfies Purchase;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

async function fetchMedicinesRaw(uid: string): Promise<Medicine[]> {
  const path = `stores/${uid}/medicines`;
  try {
    const snap = await getDocs(query(subCol(uid, 'medicines'), limit(MAX_QUERY_MEDICINES)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          storeId: String(data.storeId || uid),
          name: String(data.name || ''),
          barcode: String(data.barcode || ''),
          minStockQty: Number(data.minStockQty ?? 0),
          unitPrice: Number(data.unitPrice ?? 0),
          activeStock: 0,
          isLowStock: false,
          batches: [],
          createdAt: tsToISO(data.createdAt),
          updatedAt: tsToISO(data.updatedAt),
        } satisfies Medicine;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

async function fetchBatchesRaw(uid: string): Promise<Batch[]> {
  const path = `stores/${uid}/batches`;
  try {
    const snap = await getDocs(query(subCol(uid, 'batches'), limit(MAX_QUERY_BATCHES)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        storeId: String(data.storeId || uid),
        medicineId: String(data.medicineId || ''),
        batchNumber: String(data.batchNumber || ''),
        quantity: Number(data.quantity ?? 0),
        expiryDate: String(data.expiryDate || ''),
        status: (data.status || 'active') as BatchStatus,
        returnReason: String(data.returnReason || ''),
        returnedAt: data.returnedAt ? tsToISO(data.returnedAt) : null,
        createdAt: tsToISO(data.createdAt),
        updatedAt: tsToISO(data.updatedAt),
      } satisfies Batch;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

async function fetchOrdersRaw(uid: string): Promise<Order[]> {
  const path = `stores/${uid}/orders`;
  try {
    const snap = await getDocs(query(subCol(uid, 'orders'), limit(MAX_QUERY_ORDERS)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        const items: OrderItem[] = Array.isArray(data.items)
          ? data.items.map((item: { medicineName?: unknown; quantity?: unknown }) => ({
              medicineName: String(item?.medicineName || ''),
              quantity: Number(item?.quantity || 1),
            }))
          : [];
        return {
          id: d.id,
          storeId: String(data.storeId || uid),
          customerId: String(data.customerId || ''),
          items,
          notes: String(data.notes || ''),
          status: (data.status || 'new') as OrderStatus,
          prescriptionFileId: data.prescriptionFileId ? String(data.prescriptionFileId) : null,
          createdAt: tsToISO(data.createdAt),
          updatedAt: tsToISO(data.updatedAt),
        } satisfies Order;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listCustomers(uid: string): Promise<Customer[]> {
  const [customers, purchases] = await Promise.all([
    fetchCustomersRaw(uid),
    fetchPurchasesRaw(uid),
  ]);

  const byCustomer = new Map<string, Purchase[]>();
  for (const p of purchases) {
    const arr = byCustomer.get(p.customerId) || [];
    arr.push(p);
    byCustomer.set(p.customerId, arr);
  }

  return customers.map((c) => {
    const cPurchases = (byCustomer.get(c.id) || []).sort((a, b) =>
      b.purchaseDate.localeCompare(a.purchaseDate),
    );
    const latest = cPurchases[0] || null;
    const upcoming = cPurchases
      .filter((p) => p.reminderStatus !== 'purchased')
      .sort((a, b) => a.refillDate.localeCompare(b.refillDate))[0];

    return {
      ...c,
      lastPurchase: latest
        ? { medicineName: latest.medicineName, purchaseDate: latest.purchaseDate }
        : null,
      nextRefillDate: upcoming ? upcoming.refillDate : null,
    };
  });
}

export async function getCustomerDetails(
  uid: string,
  customerId: string,
): Promise<{ customer: Customer; purchases: Purchase[]; orders: Order[] }> {
  const customerPath = `stores/${uid}/customers/${customerId}`;
  let custSnap;
  try {
    custSnap = await getDoc(doc(db, 'stores', uid, 'customers', customerId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, customerPath);
  }
  if (!custSnap.exists()) {
    throw new Error('Customer record not found.');
  }
  const cData = custSnap.data();
  const customer: Customer = {
    id: custSnap.id,
    storeId: String(cData.storeId || uid),
    fullName: String(cData.fullName || ''),
    phone: String(cData.phone || ''),
    whatsappNumber: String(cData.whatsappNumber || ''),
    reminderConsent: Boolean(cData.reminderConsent),
    notes: String(cData.notes || ''),
    createdAt: tsToISO(cData.createdAt),
    updatedAt: tsToISO(cData.updatedAt),
  };

  let purchasesSnap;
  try {
    purchasesSnap = await getDocs(
      query(subCol(uid, 'purchases'), where('customerId', '==', customerId), limit(200)),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `stores/${uid}/purchases`);
  }

  let ordersSnap;
  try {
    ordersSnap = await getDocs(
      query(subCol(uid, 'orders'), where('customerId', '==', customerId), limit(200)),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `stores/${uid}/orders`);
  }

  const purchases: Purchase[] = purchasesSnap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        storeId: uid,
        customerId,
        medicineName: String(data.medicineName || ''),
        quantity: Number(data.quantity || 1),
        purchaseDate: String(data.purchaseDate || ''),
        daysOfSupply: Number(data.daysOfSupply || 1),
        refillDate: String(data.refillDate || ''),
        reminderStatus: (data.reminderStatus || 'due') as ReminderStatus,
        remindedAt: data.remindedAt ? tsToISO(data.remindedAt) : null,
        purchasedAt: data.purchasedAt ? tsToISO(data.purchasedAt) : null,
        notes: String(data.notes || ''),
        createdAt: tsToISO(data.createdAt),
      } satisfies Purchase;
    })
    .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));

  const orders: Order[] = ordersSnap.docs
    .map((d) => {
      const data = d.data();
      const items: OrderItem[] = Array.isArray(data.items)
        ? data.items.map((item: { medicineName?: unknown; quantity?: unknown }) => ({
            medicineName: String(item?.medicineName || ''),
            quantity: Number(item?.quantity || 1),
          }))
        : [];
      return {
        id: d.id,
        storeId: uid,
        customerId,
        items,
        notes: String(data.notes || ''),
        status: (data.status || 'new') as OrderStatus,
        prescriptionFileId: data.prescriptionFileId ? String(data.prescriptionFileId) : null,
        createdAt: tsToISO(data.createdAt),
        updatedAt: tsToISO(data.updatedAt),
      } satisfies Order;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return { customer, purchases, orders };
}

export async function createCustomer(
  uid: string,
  input: {
    fullName: string;
    phone: string;
    whatsappNumber: string;
    reminderConsent: boolean;
    notes: string;
  },
): Promise<string> {
  const fullName = sanitizePlainText(input.fullName, 120);
  if (fullName.length < 2) throw new Error('Customer name must be at least 2 characters.');
  const phone = normalizePhone(input.phone, 'mobile number');
  const whatsappNumber = normalizeOptionalPhone(input.whatsappNumber || phone);
  const notes = sanitizeMultilineText(input.notes || '', 500);

  const ref = doc(subCol(uid, 'customers'));
  const batch = writeBatch(db);
  batch.set(ref, {
    storeId: uid,
    fullName,
    phone,
    whatsappNumber,
    reminderConsent: Boolean(input.reminderConsent),
    notes,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `stores/${uid}/customers/${ref.id}`);
  }
  return ref.id;
}

export async function updateCustomer(
  uid: string,
  customerId: string,
  input: {
    fullName: string;
    phone: string;
    whatsappNumber: string;
    reminderConsent: boolean;
    notes: string;
  },
): Promise<void> {
  const fullName = sanitizePlainText(input.fullName, 120);
  if (fullName.length < 2) throw new Error('Customer name must be at least 2 characters.');
  const phone = normalizePhone(input.phone, 'mobile number');
  const whatsappNumber = normalizeOptionalPhone(input.whatsappNumber || phone);
  const notes = sanitizeMultilineText(input.notes || '', 500);

  const path = `stores/${uid}/customers/${customerId}`;
  try {
    await updateDoc(doc(db, 'stores', uid, 'customers', customerId), {
      fullName,
      phone,
      whatsappNumber,
      reminderConsent: Boolean(input.reminderConsent),
      notes,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

async function commitDeletesInChunks(refs: Array<ReturnType<typeof doc>>) {
  for (let i = 0; i < refs.length; i += 400) {
    const chunk = refs.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}

export async function deleteCustomer(uid: string, customerId: string): Promise<void> {
  const path = `stores/${uid}/customers/${customerId}`;
  try {
    const [purchasesSnap, ordersSnap] = await Promise.all([
      getDocs(query(subCol(uid, 'purchases'), where('customerId', '==', customerId), limit(500))),
      getDocs(query(subCol(uid, 'orders'), where('customerId', '==', customerId), limit(500))),
    ]);

    const toDelete: Array<ReturnType<typeof doc>> = [
      doc(db, 'stores', uid, 'customers', customerId),
      ...purchasesSnap.docs.map((d) => d.ref),
      ...ordersSnap.docs.map((d) => d.ref),
    ];

    for (const ord of ordersSnap.docs) {
      const presId = ord.data().prescriptionFileId;
      if (typeof presId === 'string' && presId) {
        toDelete.push(doc(db, 'stores', uid, 'prescriptions', presId));
      }
    }

    await commitDeletesInChunks(toDelete);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function importCustomersCsv(
  uid: string,
  rows: Array<{
    fullName: string;
    phone: string;
    whatsappNumber?: string;
    reminderConsent?: boolean;
    notes?: string;
  }>,
): Promise<{
  importedCount: number;
  duplicateCount: number;
  failedRows: Array<{ row: number; reason: string }>;
}> {
  const existing = await fetchCustomersRaw(uid);
  const existingPhones = new Set(existing.map((c) => c.phone.replace(/\D/g, '')));

  let importedCount = 0;
  let duplicateCount = 0;
  const failedRows: Array<{ row: number; reason: string }> = [];
  const toInsert: Array<{
    fullName: string;
    phone: string;
    whatsappNumber: string;
    reminderConsent: boolean;
    notes: string;
  }> = [];

  rows.forEach((row, index) => {
    try {
      const fullName = sanitizePlainText(String(row.fullName || ''), 120);
      if (fullName.length < 2) {
        failedRows.push({ row: index + 1, reason: 'Customer name must be at least 2 characters.' });
        return;
      }
      const phone = normalizePhone(String(row.phone || ''), 'phone');
      const digits = phone.replace(/\D/g, '');
      if (existingPhones.has(digits)) {
        duplicateCount += 1;
        return;
      }
      existingPhones.add(digits);

      const whatsappNumber = normalizeOptionalPhone(String(row.whatsappNumber || phone));
      const notes = sanitizeMultilineText(String(row.notes || ''), 500);
      toInsert.push({
        fullName,
        phone,
        whatsappNumber,
        reminderConsent: Boolean(row.reminderConsent),
        notes,
      });
    } catch (err) {
      failedRows.push({
        row: index + 1,
        reason: err instanceof Error ? err.message : 'Invalid row',
      });
    }
  });

  for (let i = 0; i < toInsert.length; i += 400) {
    const chunk = toInsert.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const item of chunk) {
      const ref = doc(subCol(uid, 'customers'));
      batch.set(ref, {
        storeId: uid,
        ...item,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      importedCount += 1;
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `stores/${uid}/customers`);
    }
  }

  return { importedCount, duplicateCount, failedRows };
}

export async function listPurchases(
  uid: string,
  settings: StoreSettings | null,
): Promise<{ purchases: Purchase[]; leadDays: number }> {
  const leadDays = settings?.reminderLeadDays ?? 5;
  const today = todayISO();
  const [customers, purchases] = await Promise.all([
    fetchCustomersRaw(uid),
    fetchPurchasesRaw(uid),
  ]);

  const customerMap = new Map(customers.map((c) => [c.id, c]));

  const enriched = purchases
    .map((p) => {
      const cust = customerMap.get(p.customerId);
      const daysUntilRefill = diffDaysISO(p.refillDate, today);
      return {
        ...p,
        customerName: cust?.fullName || 'Unknown Customer',
        customerPhone: cust?.phone || '',
        whatsappNumber: cust?.whatsappNumber || cust?.phone || '',
        reminderConsent: cust?.reminderConsent ?? false,
        daysUntilRefill,
        isWithinLeadWindow: daysUntilRefill <= leadDays,
        isOverdue: daysUntilRefill < 0,
      } satisfies Purchase;
    })
    .sort((a, b) => a.refillDate.localeCompare(b.refillDate));

  return { purchases: enriched, leadDays };
}

export async function createPurchase(
  uid: string,
  input: {
    customerId: string;
    medicineName: string;
    quantity: number;
    purchaseDate: string;
    daysOfSupply: number;
    notes: string;
  },
): Promise<string> {
  if (!input.customerId) throw new Error('Please select a customer.');
  const medicineName = sanitizePlainText(input.medicineName, 160);
  if (medicineName.length < 2) throw new Error('Medicine name must be at least 2 characters.');
  const quantity = Math.trunc(Number(input.quantity));
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10000) {
    throw new Error('Quantity must be between 1 and 10,000.');
  }
  if (!isValidCalendarDateISO(input.purchaseDate)) {
    throw new Error('Purchase date must be a valid YYYY-MM-DD date.');
  }
  const daysOfSupply = Math.trunc(Number(input.daysOfSupply));
  if (!Number.isInteger(daysOfSupply) || daysOfSupply < 1 || daysOfSupply > 365) {
    throw new Error('Days of supply must be between 1 and 365.');
  }
  const refillDate = addDaysISO(input.purchaseDate, daysOfSupply);
  const notes = sanitizeMultilineText(input.notes || '', 400);

  const ref = doc(subCol(uid, 'purchases'));
  const batch = writeBatch(db);
  batch.set(ref, {
    storeId: uid,
    customerId: input.customerId,
    medicineName,
    quantity,
    purchaseDate: input.purchaseDate,
    daysOfSupply,
    refillDate,
    reminderStatus: 'due',
    remindedAt: null,
    purchasedAt: null,
    notes,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `stores/${uid}/purchases/${ref.id}`);
  }
  return ref.id;
}

export async function updatePurchaseStatus(
  uid: string,
  purchaseId: string,
  status: ReminderStatus,
): Promise<void> {
  const path = `stores/${uid}/purchases/${purchaseId}`;
  const updateData: Record<string, unknown> = {
    reminderStatus: status,
    updatedAt: serverTimestamp(),
  };
  if (status === 'reminded') {
    updateData.remindedAt = serverTimestamp();
  } else if (status === 'purchased') {
    updateData.purchasedAt = serverTimestamp();
  }

  try {
    await updateDoc(doc(db, 'stores', uid, 'purchases', purchaseId), updateData);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deletePurchase(uid: string, purchaseId: string): Promise<void> {
  const path = `stores/${uid}/purchases/${purchaseId}`;
  try {
    await deleteDoc(doc(db, 'stores', uid, 'purchases', purchaseId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listMedicines(
  uid: string,
  settings: StoreSettings | null,
): Promise<Medicine[]> {
  const soonDays = settings?.expiringSoonDays ?? 30;
  const earlyDays = settings?.expiringDays ?? 60;
  const today = todayISO();

  const [medicines, batches] = await Promise.all([
    fetchMedicinesRaw(uid),
    fetchBatchesRaw(uid),
  ]);

  const batchesByMed = new Map<string, Batch[]>();
  for (const b of batches) {
    const expiryCategory = getExpiryCategory(b.expiryDate, soonDays, earlyDays, today);
    const daysUntilExpiry = diffDaysISO(b.expiryDate, today);
    const arr = batchesByMed.get(b.medicineId) || [];
    arr.push({
      ...b,
      expiryCategory,
      daysUntilExpiry,
    });
    batchesByMed.set(b.medicineId, arr);
  }

  return medicines.map((m) => {
    const medBatches = (batchesByMed.get(m.id) || []).sort((a, b) =>
      a.expiryDate.localeCompare(b.expiryDate),
    );
    const activeStock = medBatches
      .filter((b) => b.status === 'active')
      .reduce((acc, b) => acc + b.quantity, 0);

    return {
      ...m,
      activeStock,
      isLowStock: activeStock <= m.minStockQty,
      batches: medBatches,
    };
  });
}

export async function createMedicineWithBatch(
  uid: string,
  medInput: { name: string; barcode: string; minStockQty: number; unitPrice: number },
  batchInput: { batchNumber: string; quantity: number; expiryDate: string },
): Promise<{ medicineId: string; name: string }> {
  const name = sanitizePlainText(medInput.name, 160);
  if (name.length < 2) throw new Error('Medicine name must be at least 2 characters.');
  const barcode = sanitizePlainText(medInput.barcode || '', 80);
  const minStockQty = Math.trunc(Number(medInput.minStockQty));
  if (!Number.isInteger(minStockQty) || minStockQty < 0 || minStockQty > 100000) {
    throw new Error('Minimum stock must be between 0 and 100,000.');
  }
  const unitPrice = Number(medInput.unitPrice || 0);
  if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 1000000) {
    throw new Error('Unit price must be a non-negative number.');
  }

  const batchNumber = sanitizePlainText(batchInput.batchNumber, 80);
  if (!batchNumber) throw new Error('Batch number is required.');
  const quantity = Math.trunc(Number(batchInput.quantity));
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 1000000) {
    throw new Error('Quantity must be a non-negative integer.');
  }
  if (!isValidCalendarDateISO(batchInput.expiryDate)) {
    throw new Error('Expiry date must be a valid YYYY-MM-DD date.');
  }

  const medRef = doc(subCol(uid, 'medicines'));
  const batchRef = doc(subCol(uid, 'batches'));

  const batch = writeBatch(db);
  batch.set(medRef, {
    storeId: uid,
    name,
    barcode,
    minStockQty,
    unitPrice,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(batchRef, {
    storeId: uid,
    medicineId: medRef.id,
    batchNumber,
    quantity,
    expiryDate: batchInput.expiryDate,
    status: 'active',
    returnReason: '',
    returnedAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `stores/${uid}/medicines/${medRef.id}`);
  }

  return { medicineId: medRef.id, name };
}

export async function updateMedicine(
  uid: string,
  medicineId: string,
  input: { name: string; barcode: string; minStockQty: number; unitPrice: number },
): Promise<void> {
  const name = sanitizePlainText(input.name, 160);
  if (name.length < 2) throw new Error('Medicine name must be at least 2 characters.');
  const barcode = sanitizePlainText(input.barcode || '', 80);
  const minStockQty = Math.trunc(Number(input.minStockQty));
  if (!Number.isInteger(minStockQty) || minStockQty < 0 || minStockQty > 100000) {
    throw new Error('Minimum stock must be between 0 and 100,000.');
  }
  const unitPrice = Number(input.unitPrice || 0);
  if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 1000000) {
    throw new Error('Unit price must be a non-negative number.');
  }

  const path = `stores/${uid}/medicines/${medicineId}`;
  try {
    await updateDoc(doc(db, 'stores', uid, 'medicines', medicineId), {
      name,
      barcode,
      minStockQty,
      unitPrice,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteMedicine(uid: string, medicineId: string): Promise<void> {
  const path = `stores/${uid}/medicines/${medicineId}`;
  try {
    const batchesSnap = await getDocs(
      query(subCol(uid, 'batches'), where('medicineId', '==', medicineId), limit(500)),
    );
    const toDelete = [
      doc(db, 'stores', uid, 'medicines', medicineId),
      ...batchesSnap.docs.map((d) => d.ref),
    ];
    await commitDeletesInChunks(toDelete);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createBatch(
  uid: string,
  input: { medicineId: string; batchNumber: string; quantity: number; expiryDate: string },
): Promise<string> {
  if (!input.medicineId) throw new Error('Medicine selection is required.');
  const batchNumber = sanitizePlainText(input.batchNumber, 80);
  if (!batchNumber) throw new Error('Batch number is required.');
  const quantity = Math.trunc(Number(input.quantity));
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 1000000) {
    throw new Error('Quantity must be a non-negative integer.');
  }
  if (!isValidCalendarDateISO(input.expiryDate)) {
    throw new Error('Expiry date must be a valid YYYY-MM-DD date.');
  }

  const ref = doc(subCol(uid, 'batches'));
  const batch = writeBatch(db);
  batch.set(ref, {
    storeId: uid,
    medicineId: input.medicineId,
    batchNumber,
    quantity,
    expiryDate: input.expiryDate,
    status: 'active',
    returnReason: '',
    returnedAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `stores/${uid}/batches/${ref.id}`);
  }
  return ref.id;
}

export async function updateBatchDetails(
  uid: string,
  batchId: string,
  input: { batchNumber: string; quantity: number; expiryDate: string },
): Promise<void> {
  const batchNumber = sanitizePlainText(input.batchNumber, 80);
  if (!batchNumber) throw new Error('Batch number is required.');
  const quantity = Math.trunc(Number(input.quantity));
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 1000000) {
    throw new Error('Quantity must be a non-negative integer.');
  }
  if (!isValidCalendarDateISO(input.expiryDate)) {
    throw new Error('Expiry date must be a valid YYYY-MM-DD date.');
  }

  const path = `stores/${uid}/batches/${batchId}`;
  try {
    await updateDoc(doc(db, 'stores', uid, 'batches', batchId), {
      batchNumber,
      quantity,
      expiryDate: input.expiryDate,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateBatchReturnStatus(
  uid: string,
  batchId: string,
  status: Exclude<BatchStatus, 'active'>,
  reason: string,
): Promise<void> {
  const path = `stores/${uid}/batches/${batchId}`;
  const cleanReason = sanitizePlainText(reason || '', 400);
  const updateData: Record<string, unknown> = {
    status,
    returnReason: cleanReason,
    updatedAt: serverTimestamp(),
  };

  if (status === 'returned' || status === 'discarded') {
    updateData.returnedAt = serverTimestamp();
  }

  try {
    await updateDoc(doc(db, 'stores', uid, 'batches', batchId), updateData);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function importMedicinesCsv(
  uid: string,
  rows: Array<{
    medicineName: string;
    barcode?: string;
    minStockQty?: number;
    unitPrice?: number;
    batchNumber: string;
    quantity: number;
    expiryDate: string;
  }>,
): Promise<{
  importedCount: number;
  duplicateCount: number;
  failedRows: Array<{ row: number; reason: string }>;
}> {
  const [existingMeds, existingBatches] = await Promise.all([
    fetchMedicinesRaw(uid),
    fetchBatchesRaw(uid),
  ]);

  const medIdByName = new Map(existingMeds.map((m) => [m.name.toLowerCase(), m.id]));
  const batchKeys = new Set(
    existingBatches.map((b) => `${b.medicineId}::${b.batchNumber.toLowerCase()}`),
  );

  let importedCount = 0;
  let duplicateCount = 0;
  const failedRows: Array<{ row: number; reason: string }> = [];

  type PendingBatch = {
    medicineId: string;
    batchNumber: string;
    quantity: number;
    expiryDate: string;
  };
  const newMeds: Array<{
    id: string;
    name: string;
    barcode: string;
    minStockQty: number;
    unitPrice: number;
  }> = [];
  const newBatches: PendingBatch[] = [];

  rows.forEach((row, index) => {
    const medicineName = sanitizePlainText(String(row.medicineName || ''), 160);
    const batchNumber = sanitizePlainText(String(row.batchNumber || ''), 80);
    const quantity = Math.trunc(Number(row.quantity));
    const expiryDate = String(row.expiryDate || '').trim();
    const barcode = sanitizePlainText(String(row.barcode || ''), 80);
    const minStockQty = Math.max(0, Math.trunc(Number(row.minStockQty ?? 10) || 10));
    const unitPrice = Math.max(0, Number(row.unitPrice ?? 0) || 0);

    if (medicineName.length < 2) {
      failedRows.push({ row: index + 1, reason: 'Invalid medicine name.' });
      return;
    }
    if (!batchNumber) {
      failedRows.push({ row: index + 1, reason: 'Batch number is required.' });
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 0) {
      failedRows.push({ row: index + 1, reason: 'Quantity must be a non-negative integer.' });
      return;
    }
    if (!isValidCalendarDateISO(expiryDate)) {
      failedRows.push({ row: index + 1, reason: 'Expiry date must be YYYY-MM-DD.' });
      return;
    }

    const nameKey = medicineName.toLowerCase();
    let medicineId = medIdByName.get(nameKey);
    if (!medicineId) {
      const medRef = doc(subCol(uid, 'medicines'));
      medicineId = medRef.id;
      medIdByName.set(nameKey, medicineId);
      newMeds.push({
        id: medicineId,
        name: medicineName,
        barcode,
        minStockQty,
        unitPrice,
      });
    }

    const bKey = `${medicineId}::${batchNumber.toLowerCase()}`;
    if (batchKeys.has(bKey)) {
      duplicateCount += 1;
      return;
    }
    batchKeys.add(bKey);
    newBatches.push({
      medicineId,
      batchNumber,
      quantity,
      expiryDate,
    });
  });

  // Commit new medicines first so medicineExists(storeId, medicineId) passes even if chunked
  for (let i = 0; i < newMeds.length; i += 400) {
    const chunk = newMeds.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const m of chunk) {
      batch.set(doc(db, 'stores', uid, 'medicines', m.id), {
        storeId: uid,
        name: m.name,
        barcode: m.barcode,
        minStockQty: m.minStockQty,
        unitPrice: m.unitPrice,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `stores/${uid}/medicines`);
    }
  }

  for (let i = 0; i < newBatches.length; i += 400) {
    const chunk = newBatches.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const b of chunk) {
      const ref = doc(subCol(uid, 'batches'));
      batch.set(ref, {
        storeId: uid,
        medicineId: b.medicineId,
        batchNumber: b.batchNumber,
        quantity: b.quantity,
        expiryDate: b.expiryDate,
        status: 'active',
        returnReason: '',
        returnedAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      importedCount += 1;
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `stores/${uid}/batches`);
    }
  }

  return { importedCount, duplicateCount, failedRows };
}

export async function listReturns(
  uid: string,
  settings: StoreSettings | null,
): Promise<{ returnBatches: ReturnBatchItem[]; eligibleBatches: ReturnBatchItem[] }> {
  const soonDays = settings?.expiringSoonDays ?? 30;
  const earlyDays = settings?.expiringDays ?? 60;
  const today = todayISO();

  const [medicines, batches] = await Promise.all([
    fetchMedicinesRaw(uid),
    fetchBatchesRaw(uid),
  ]);
  const medNameById = new Map(medicines.map((m) => [m.id, m.name]));

  const mapped: ReturnBatchItem[] = batches.map((b) => ({
    id: b.id,
    medicineId: b.medicineId,
    medicineName: medNameById.get(b.medicineId) || 'Unknown Medicine',
    batchNumber: b.batchNumber,
    quantity: b.quantity,
    expiryDate: b.expiryDate,
    status: b.status,
    returnReason: b.returnReason,
    returnedAt: b.returnedAt,
    updatedAt: b.updatedAt || b.createdAt || '',
    expiryCategory: getExpiryCategory(b.expiryDate, soonDays, earlyDays, today),
    daysUntilExpiry: diffDaysISO(b.expiryDate, today),
  }));

  const eligibleBatches = mapped
    .filter((b) => b.status === 'active' && b.expiryCategory !== 'safe')
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  const returnBatches = mapped
    .filter((b) => b.status !== 'active')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return { returnBatches, eligibleBatches };
}

export async function listOrders(uid: string): Promise<Order[]> {
  const [orders, customers] = await Promise.all([
    fetchOrdersRaw(uid),
    fetchCustomersRaw(uid),
  ]);
  const custMap = new Map(customers.map((c) => [c.id, c]));

  return orders.map((o) => {
    const cust = custMap.get(o.customerId);
    return {
      ...o,
      customerName: cust?.fullName || 'Unknown Customer',
      customerPhone: cust?.phone || '',
      whatsappNumber: cust?.whatsappNumber || cust?.phone || '',
      reminderConsent: cust?.reminderConsent ?? false,
    };
  });
}

async function compressPrescriptionImage(file: File): Promise<{
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  sizeBytes: number;
  dataBase64: string;
}> {
  const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowedMimes.includes(file.type)) {
    throw new Error('Prescription must be a JPEG, PNG, or WEBP image.');
  }

  const fileName = sanitizeFileName(file.name);

  // If already compact enough (<= 550 KB raw, base64 <= ~750k chars), preserve original bytes
  if (file.size <= 550 * 1024) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read prescription image.'));
      reader.readAsDataURL(file);
    });
    const base64 = dataUrl.split(',')[1] || '';
    if (!base64 || base64.length > 820000) {
      throw new Error('Prescription image is too large.');
    }
    return {
      fileName,
      mimeType: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
      sizeBytes: file.size,
      dataBase64: base64,
    };
  }

  // Otherwise resize & compress cleanly in-browser so it always fits safely under Firestore's 1 MiB limit
  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode prescription image.'));
      el.src = imgUrl;
    });

    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable to process prescription image.');
    ctx.drawImage(img, 0, 0, width, height);

    let quality = 0.82;
    let outDataUrl = canvas.toDataURL('image/jpeg', quality);
    while (outDataUrl.length > 820000 && quality > 0.35) {
      quality -= 0.12;
      outDataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    const base64 = outDataUrl.split(',')[1] || '';
    if (!base64 || base64.length > 840000) {
      throw new Error('Prescription image is still too large after compression. Please choose a smaller image.');
    }
    const approxBytes = Math.max(1, Math.floor((base64.length * 3) / 4));
    return {
      fileName,
      mimeType: 'image/jpeg',
      sizeBytes: approxBytes,
      dataBase64: base64,
    };
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

export async function createOrder(
  uid: string,
  input: {
    customerId: string;
    items: OrderItem[];
    notes: string;
    prescriptionFile?: File | null;
    prescriptionConsent?: boolean;
  },
): Promise<string> {
  if (!input.customerId) throw new Error('Please select a customer.');
  const cleanedItems = input.items
    .map((i) => ({
      medicineName: sanitizePlainText(i.medicineName, 160),
      quantity: Math.trunc(Number(i.quantity)),
    }))
    .filter((i) => i.medicineName.length >= 1 && Number.isInteger(i.quantity) && i.quantity >= 1 && i.quantity <= 10000)
    .slice(0, 50);

  if (cleanedItems.length === 0) {
    throw new Error('Please add at least one medicine item.');
  }

  const notes = sanitizeMultilineText(input.notes || '', 500);
  const batch = writeBatch(db);
  let prescriptionFileId: string | null = null;

  if (input.prescriptionFile) {
    if (!input.prescriptionConsent) {
      throw new Error('Customer consent is required before saving a prescription image.');
    }
    const compressed = await compressPrescriptionImage(input.prescriptionFile);
    const presRef = doc(subCol(uid, 'prescriptions'));
    prescriptionFileId = presRef.id;
    batch.set(presRef, {
      storeId: uid,
      fileName: compressed.fileName,
      mimeType: compressed.mimeType,
      sizeBytes: compressed.sizeBytes,
      dataBase64: compressed.dataBase64,
      createdAt: serverTimestamp(),
    });
  }

  const orderRef = doc(subCol(uid, 'orders'));
  batch.set(orderRef, {
    storeId: uid,
    customerId: input.customerId,
    items: cleanedItems,
    notes,
    status: 'new',
    prescriptionFileId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `stores/${uid}/orders/${orderRef.id}`);
  }
  return orderRef.id;
}

export async function updateOrderStatus(
  uid: string,
  orderId: string,
  status: OrderStatus,
): Promise<void> {
  const path = `stores/${uid}/orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'stores', uid, 'orders', orderId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchPrivatePrescriptionUrl(
  uid: string,
  prescriptionFileId: string,
): Promise<string> {
  const path = `stores/${uid}/prescriptions/${prescriptionFileId}`;
  let snap;
  try {
    snap = await getDoc(doc(db, 'stores', uid, 'prescriptions', prescriptionFileId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
  if (!snap.exists()) {
    throw new Error('Prescription file not found.');
  }
  const data = snap.data();
  const mimeType = String(data.mimeType || 'image/jpeg');
  const base64 = String(data.dataBase64 || '');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export async function getDashboardData(
  uid: string,
  settings: StoreSettings | null,
): Promise<DashboardData> {
  const leadDays = settings?.reminderLeadDays ?? 5;
  const soonDays = settings?.expiringSoonDays ?? 30;
  const earlyDays = settings?.expiringDays ?? 60;
  const today = todayISO();

  const [customers, purchases, medicines, batches, orders] = await Promise.all([
    fetchCustomersRaw(uid),
    fetchPurchasesRaw(uid),
    fetchMedicinesRaw(uid),
    fetchBatchesRaw(uid),
    fetchOrdersRaw(uid),
  ]);

  const customerMap = new Map(customers.map((c) => [c.id, c]));
  const medicineMap = new Map(medicines.map((m) => [m.id, m]));

  const enrichedPurchases: Purchase[] = purchases.map((p) => {
    const cust = customerMap.get(p.customerId);
    const daysUntilRefill = diffDaysISO(p.refillDate, today);
    return {
      ...p,
      customerName: cust?.fullName || 'Unknown Customer',
      customerPhone: cust?.phone || '',
      whatsappNumber: cust?.whatsappNumber || cust?.phone || '',
      reminderConsent: cust?.reminderConsent ?? false,
      daysUntilRefill,
      isWithinLeadWindow: daysUntilRefill <= leadDays,
      isOverdue: daysUntilRefill < 0,
    };
  });

  const upcomingRefills = enrichedPurchases
    .filter((p) => p.reminderStatus !== 'purchased' && (p.daysUntilRefill ?? 999) <= leadDays)
    .sort((a, b) => a.refillDate.localeCompare(b.refillDate));

  const refillsDueCount = enrichedPurchases.filter(
    (p) => p.reminderStatus === 'due' && (p.daysUntilRefill ?? 999) <= leadDays,
  ).length;

  const enrichedOrders: Order[] = orders.map((o) => {
    const cust = customerMap.get(o.customerId);
    return {
      ...o,
      customerName: cust?.fullName || 'Unknown Customer',
      customerPhone: cust?.phone || '',
      whatsappNumber: cust?.whatsappNumber || cust?.phone || '',
      reminderConsent: cust?.reminderConsent ?? false,
    };
  });

  const pendingOrdersCount = enrichedOrders.filter((o) =>
    ['new', 'confirmed', 'ready'].includes(o.status),
  ).length;

  const activeBatches = batches.filter((b) => b.status === 'active');
  const expiringBatches = activeBatches
    .map((b) => {
      const med = medicineMap.get(b.medicineId);
      const expiryCategory = getExpiryCategory(b.expiryDate, soonDays, earlyDays, today);
      const daysUntilExpiry = diffDaysISO(b.expiryDate, today);
      return {
        ...b,
        medicineName: med?.name || 'Unknown Medicine',
        unitPrice: med?.unitPrice || 0,
        expiryCategory,
        daysUntilExpiry,
      };
    })
    .filter((b) => b.expiryCategory !== 'safe')
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  const activeQtyByMed = new Map<string, number>();
  for (const b of activeBatches) {
    activeQtyByMed.set(b.medicineId, (activeQtyByMed.get(b.medicineId) || 0) + b.quantity);
  }

  const lowStockAlerts = medicines
    .map((m) => {
      const availableQty = activeQtyByMed.get(m.id) || 0;
      const stockStatus: 'out_of_stock' | 'low_stock' =
        availableQty === 0 ? 'out_of_stock' : 'low_stock';
      return {
        id: m.id,
        name: m.name,
        barcode: m.barcode,
        availableQty,
        minStockQty: m.minStockQty,
        deficit: Math.max(0, m.minStockQty - availableQty),
        stockStatus,
      };
    })
    .filter((m) => m.availableQty <= m.minStockQty)
    .sort((a, b) => b.deficit - a.deficit);

  // Weekly orders chart (last 6 weeks)
  const nowMs = Date.now();
  const ordersPerWeek = Array.from({ length: 6 }, (_, idx) => {
    const weeksAgo = 5 - idx;
    const endMs = nowMs - weeksAgo * 7 * 86400000;
    const startMs = endMs - 7 * 86400000;
    const weekStart = new Date(startMs);
    const label = `${weekStart.getMonth() + 1}/${weekStart.getDate()}`;
    const inWeek = enrichedOrders.filter((o) => {
      const t = Date.parse(o.createdAt);
      return Number.isFinite(t) && t > startMs && t <= endMs;
    });
    return {
      week: label,
      orders: inWeek.length,
      delivered: inWeek.filter((o) => o.status === 'delivered').length,
    };
  });

  // Refill conversion stats
  const dueCount = enrichedPurchases.filter((p) => p.reminderStatus === 'due').length;
  const remindedCount = enrichedPurchases.filter((p) => p.reminderStatus === 'reminded').length;
  const purchasedCount = enrichedPurchases.filter((p) => p.reminderStatus === 'purchased').length;
  const totalTracked = dueCount + remindedCount + purchasedCount;
  const conversionRate = totalTracked > 0 ? Math.round((purchasedCount / totalTracked) * 100) : 0;

  // Stock value near expiry buckets
  const bucketTotals = {
    expired: 0,
    expiring_soon: 0,
    expiring: 0,
    safe: 0,
  };
  for (const b of activeBatches) {
    const med = medicineMap.get(b.medicineId);
    const value = b.quantity * (med?.unitPrice || 0);
    const cat = getExpiryCategory(b.expiryDate, soonDays, earlyDays, today);
    bucketTotals[cat] += value;
  }

  return {
    summary: {
      totalCustomers: customers.length,
      totalMedicines: medicines.length,
      refillsDue: refillsDueCount,
      pendingOrders: pendingOrdersCount,
      expiringBatches: expiringBatches.length,
      lowStockMedicines: lowStockAlerts.length,
    },
    upcomingRefills,
    recentOrders: enrichedOrders.slice(0, 10),
    expiringBatches,
    lowStockAlerts,
    analytics: {
      ordersPerWeek,
      refillConversion: {
        due: dueCount,
        reminded: remindedCount,
        purchased: purchasedCount,
        conversionRate,
      },
      stockValueNearExpiry: [
        { key: 'expired', bucket: 'Expired', value: Math.round(bucketTotals.expired) },
        {
          key: 'expiring_soon',
          bucket: `≤ ${soonDays}d`,
          value: Math.round(bucketTotals.expiring_soon),
        },
        {
          key: 'expiring',
          bucket: `${soonDays + 1}-${earlyDays}d`,
          value: Math.round(bucketTotals.expiring),
        },
        { key: 'safe', bucket: `> ${earlyDays}d`, value: Math.round(bucketTotals.safe) },
      ],
    },
  };
}

export async function seedDemoStoreData(uid: string): Promise<void> {
  const today = todayISO();

  const demoCustomers = [
    {
      fullName: 'Rajesh Sharma',
      phone: '9820145678',
      whatsappNumber: '919820145678',
      reminderConsent: true,
      notes: 'Monthly chronic refill customer, prefers evening pickup.',
    },
    {
      fullName: 'Sunita Deshmukh',
      phone: '9820234561',
      whatsappNumber: '919820234561',
      reminderConsent: true,
      notes: 'Prefers WhatsApp notification before delivery.',
    },
    {
      fullName: 'Arvind Kulkarni',
      phone: '9765432109',
      whatsappNumber: '919765432109',
      reminderConsent: true,
      notes: 'Regular thyroid & blood pressure refills.',
    },
    {
      fullName: 'Meena Nair',
      phone: '9819876543',
      whatsappNumber: '919819876543',
      reminderConsent: false,
      notes: 'Walk-in customer, opted out of reminders.',
    },
    {
      fullName: 'Vikram Joshi',
      phone: '9892112233',
      whatsappNumber: '919892112233',
      reminderConsent: true,
      notes: 'Senior citizen discount applicable.',
    },
    {
      fullName: 'Kavita Verma',
      phone: '9920556677',
      whatsappNumber: '919920556677',
      reminderConsent: true,
      notes: 'Prefers morning pickup.',
    },
  ];

  const demoMedicines = [
    { name: 'Metformin 500mg SR (Strip of 15)', barcode: '8901234500012', minStockQty: 25, unitPrice: 48 },
    { name: 'Amlodipine 5mg (Strip of 15)', barcode: '8901234500029', minStockQty: 20, unitPrice: 36 },
    { name: 'Atorvastatin 10mg (Strip of 15)', barcode: '8901234500036', minStockQty: 20, unitPrice: 74 },
    { name: 'Thyroxine 50mcg (Bottle of 100)', barcode: '8901234500043', minStockQty: 12, unitPrice: 135 },
    { name: 'Pantoprazole 40mg (Strip of 15)', barcode: '8901234500050', minStockQty: 30, unitPrice: 92 },
    { name: 'Azithromycin 500mg (Strip of 5)', barcode: '8901234500067', minStockQty: 15, unitPrice: 118 },
    { name: 'Paracetamol 650mg (Strip of 15)', barcode: '8901234500074', minStockQty: 40, unitPrice: 32 },
    { name: 'Telmisartan 40mg (Strip of 15)', barcode: '8901234500081', minStockQty: 18, unitPrice: 112 },
  ];

  const batch1 = writeBatch(db);
  const custRefs = demoCustomers.map((c) => {
    const ref = doc(subCol(uid, 'customers'));
    batch1.set(ref, {
      storeId: uid,
      ...c,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref;
  });

  const medMap = new Map<string, string>();
  for (const m of demoMedicines) {
    const ref = doc(subCol(uid, 'medicines'));
    medMap.set(m.name, ref.id);
    batch1.set(ref, {
      storeId: uid,
      ...m,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const demoBatches: Array<{
    medicineName: string;
    batchNumber: string;
    quantity: number;
    expiryDate: string;
    status: BatchStatus;
    returnReason: string;
    returned: boolean;
  }> = [
    { medicineName: 'Metformin 500mg SR (Strip of 15)', batchNumber: 'MF-2409A', quantity: 42, expiryDate: addDaysISO(today, 180), status: 'active', returnReason: '', returned: false },
    { medicineName: 'Metformin 500mg SR (Strip of 15)', batchNumber: 'MF-2311X', quantity: 8, expiryDate: addDaysISO(today, 14), status: 'active', returnReason: '', returned: false },
    { medicineName: 'Amlodipine 5mg (Strip of 15)', batchNumber: 'AM-2408B', quantity: 12, expiryDate: addDaysISO(today, 95), status: 'active', returnReason: '', returned: false },
    { medicineName: 'Atorvastatin 10mg (Strip of 15)', batchNumber: 'AT-2404C', quantity: 14, expiryDate: addDaysISO(today, 22), status: 'active', returnReason: '', returned: false },
    { medicineName: 'Thyroxine 50mcg (Bottle of 100)', batchNumber: 'TH-2402D', quantity: 6, expiryDate: addDaysISO(today, 45), status: 'active', returnReason: '', returned: false },
    { medicineName: 'Pantoprazole 40mg (Strip of 15)', batchNumber: 'PP-2309E', quantity: 11, expiryDate: addDaysISO(today, -12), status: 'active', returnReason: '', returned: false },
    { medicineName: 'Pantoprazole 40mg (Strip of 15)', batchNumber: 'PP-2410F', quantity: 22, expiryDate: addDaysISO(today, 210), status: 'active', returnReason: '', returned: false },
    { medicineName: 'Azithromycin 500mg (Strip of 5)', batchNumber: 'AZ-2310G', quantity: 10, expiryDate: addDaysISO(today, 12), status: 'return_to_distributor', returnReason: 'Near expiry - distributor credit memo requested', returned: false },
    { medicineName: 'Azithromycin 500mg (Strip of 5)', batchNumber: 'AZ-2411H', quantity: 19, expiryDate: addDaysISO(today, 270), status: 'active', returnReason: '', returned: false },
    { medicineName: 'Paracetamol 650mg (Strip of 15)', batchNumber: 'PC-2412J', quantity: 65, expiryDate: addDaysISO(today, 320), status: 'active', returnReason: '', returned: false },
    { medicineName: 'Telmisartan 40mg (Strip of 15)', batchNumber: 'TM-2308K', quantity: 5, expiryDate: addDaysISO(today, -28), status: 'returned', returnReason: 'Expired stock returned to Medico Distributors', returned: true },
    { medicineName: 'Telmisartan 40mg (Strip of 15)', batchNumber: 'TM-2410L', quantity: 9, expiryDate: addDaysISO(today, 52), status: 'active', returnReason: '', returned: false },
  ];

  for (const b of demoBatches) {
    const ref = doc(subCol(uid, 'batches'));
    batch1.set(ref, {
      storeId: uid,
      medicineId: medMap.get(b.medicineName)!,
      batchNumber: b.batchNumber,
      quantity: b.quantity,
      expiryDate: b.expiryDate,
      status: b.status,
      returnReason: b.returnReason,
      returnedAt: b.returned ? serverTimestamp() : null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const demoPurchases = [
    { customerId: custRefs[0].id, medicineName: 'Metformin 500mg SR (Strip of 15)', quantity: 2, purchaseDate: addDaysISO(today, -32), daysOfSupply: 30, refillDate: addDaysISO(today, -2), reminderStatus: 'due', reminded: false, purchased: false, notes: 'Twice daily after meals' },
    { customerId: custRefs[1].id, medicineName: 'Amlodipine 5mg (Strip of 15)', quantity: 2, purchaseDate: addDaysISO(today, -27), daysOfSupply: 30, refillDate: addDaysISO(today, 3), reminderStatus: 'due', reminded: false, purchased: false, notes: '30-day supply' },
    { customerId: custRefs[2].id, medicineName: 'Thyroxine 50mcg (Bottle of 100)', quantity: 1, purchaseDate: addDaysISO(today, -96), daysOfSupply: 100, refillDate: addDaysISO(today, 4), reminderStatus: 'reminded', reminded: true, purchased: false, notes: 'Bottle of 100 tablets' },
    { customerId: custRefs[3].id, medicineName: 'Atorvastatin 10mg (Strip of 15)', quantity: 2, purchaseDate: addDaysISO(today, -29), daysOfSupply: 30, refillDate: addDaysISO(today, 1), reminderStatus: 'due', reminded: false, purchased: false, notes: 'Customer prefers in-store reminder only' },
    { customerId: custRefs[4].id, medicineName: 'Telmisartan 40mg (Strip of 15)', quantity: 2, purchaseDate: addDaysISO(today, -35), daysOfSupply: 30, refillDate: addDaysISO(today, -5), reminderStatus: 'reminded', reminded: true, purchased: false, notes: '' },
    { customerId: custRefs[5].id, medicineName: 'Metformin 500mg SR (Strip of 15)', quantity: 2, purchaseDate: addDaysISO(today, -14), daysOfSupply: 30, refillDate: addDaysISO(today, 16), reminderStatus: 'due', reminded: false, purchased: false, notes: '' },
    { customerId: custRefs[0].id, medicineName: 'Atorvastatin 10mg (Strip of 15)', quantity: 2, purchaseDate: addDaysISO(today, -31), daysOfSupply: 30, refillDate: addDaysISO(today, -1), reminderStatus: 'purchased', reminded: true, purchased: true, notes: 'Refill completed' },
    { customerId: custRefs[1].id, medicineName: 'Pantoprazole 40mg (Strip of 15)', quantity: 1, purchaseDate: addDaysISO(today, -20), daysOfSupply: 15, refillDate: addDaysISO(today, -5), reminderStatus: 'purchased', reminded: true, purchased: true, notes: '' },
  ];

  for (const p of demoPurchases) {
    const ref = doc(subCol(uid, 'purchases'));
    batch1.set(ref, {
      storeId: uid,
      customerId: p.customerId,
      medicineName: p.medicineName,
      quantity: p.quantity,
      purchaseDate: p.purchaseDate,
      daysOfSupply: p.daysOfSupply,
      refillDate: p.refillDate,
      reminderStatus: p.reminderStatus,
      remindedAt: p.reminded ? serverTimestamp() : null,
      purchasedAt: p.purchased ? serverTimestamp() : null,
      notes: p.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const demoOrders: Array<{
    customerId: string;
    items: OrderItem[];
    notes: string;
    targetStatus: OrderStatus;
  }> = [
    {
      customerId: custRefs[0].id,
      items: [
        { medicineName: 'Metformin 500mg SR (Strip of 15)', quantity: 2 },
        { medicineName: 'Atorvastatin 10mg (Strip of 15)', quantity: 1 },
      ],
      notes: 'Evening pickup requested',
      targetStatus: 'new',
    },
    {
      customerId: custRefs[1].id,
      items: [{ medicineName: 'Amlodipine 5mg (Strip of 15)', quantity: 2 }],
      notes: 'Pack separately',
      targetStatus: 'confirmed',
    },
    {
      customerId: custRefs[4].id,
      items: [
        { medicineName: 'Telmisartan 40mg (Strip of 15)', quantity: 2 },
        { medicineName: 'Paracetamol 650mg (Strip of 15)', quantity: 1 },
      ],
      notes: 'Ready at counter #1',
      targetStatus: 'ready',
    },
    {
      customerId: custRefs[2].id,
      items: [{ medicineName: 'Thyroxine 50mcg (Bottle of 100)', quantity: 1 }],
      notes: '',
      targetStatus: 'delivered',
    },
    {
      customerId: custRefs[5].id,
      items: [{ medicineName: 'Pantoprazole 40mg (Strip of 15)', quantity: 2 }],
      notes: '',
      targetStatus: 'delivered',
    },
  ];

  const pendingOrderTransitions: Array<{ ref: ReturnType<typeof doc>; status: OrderStatus }> = [];
  for (const o of demoOrders) {
    const ref = doc(subCol(uid, 'orders'));
    batch1.set(ref, {
      storeId: uid,
      customerId: o.customerId,
      items: o.items,
      notes: o.notes,
      status: 'new',
      prescriptionFileId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (o.targetStatus !== 'new') {
      pendingOrderTransitions.push({ ref, status: o.targetStatus });
    }
  }

  try {
    await batch1.commit();
    if (pendingOrderTransitions.length > 0) {
      const batch2 = writeBatch(db);
      for (const t of pendingOrderTransitions) {
        batch2.update(t.ref, {
          status: t.status,
          updatedAt: serverTimestamp(),
        });
      }
      await batch2.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `stores/${uid}/seed`);
  }
}

export async function exportStoreJson(uid: string): Promise<Record<string, unknown>> {
  const [ctx, customers, purchases, medicines, batches, orders] = await Promise.all([
    getStoreContext(uid),
    fetchCustomersRaw(uid),
    fetchPurchasesRaw(uid),
    fetchMedicinesRaw(uid),
    fetchBatchesRaw(uid),
    fetchOrdersRaw(uid),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    store: ctx.store,
    settings: ctx.settings,
    customers,
    purchases,
    medicines,
    batches,
    orders,
  };
}

export async function deleteEntireStore(uid: string): Promise<void> {
  const subcollections: Array<'prescriptions' | 'orders' | 'batches' | 'medicines' | 'purchases' | 'customers'> = [
    'prescriptions',
    'orders',
    'batches',
    'medicines',
    'purchases',
    'customers',
  ];

  try {
    const refs: Array<ReturnType<typeof doc>> = [];
    for (const name of subcollections) {
      const snap = await getDocs(query(subCol(uid, name), limit(1500)));
      for (const d of snap.docs) {
        refs.push(d.ref);
      }
    }
    refs.push(settingsDocRef(uid));
    refs.push(storeDocRef(uid));
    await commitDeletesInChunks(refs);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `stores/${uid}`);
  }
}
