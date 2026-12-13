// Medical Reminder — Firebase Edition (v2.0.0)
import { Router, Response } from 'express';
import { and, asc, desc, eq } from 'drizzle-orm';
import multer from 'multer';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  batches,
  customers,
  medicines,
  orders,
  prescriptionFiles,
  purchases,
  storeSettings,
  stores,
} from '../db/schema.ts';
import { AuthRequest, requireAuth, requireStore } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/security.ts';
import { addDaysISO, diffDaysISO, getExpiryCategory, todayISO } from '../utils/date.ts';
import {
  isValidCalendarDateISO,
  safeParseOrderItems,
  sanitizeFileName,
  sanitizeMultilineText,
  sanitizePlainText,
  verifyImageMagicBytes,
} from '../utils/sanitize.ts';
import { seedDemoStoreData } from './seedDemo.ts';

const router = Router();

const sensitiveLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  keyPrefix: 'api-sensitive',
  keyResolver: (req) => (req as AuthRequest).user?.uid || req.ip || 'unknown',
  message: 'Too many sensitive requests. Please wait a minute before trying again.',
});

const ALLOWED_PRESCRIPTION_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fieldSize: 64 * 1024, fields: 10 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_PRESCRIPTION_MIMES.has(file.mimetype)) {
      cb(new Error('Only JPEG, PNG, or WEBP prescription images are allowed.'));
      return;
    }
    cb(null, true);
  },
});

const PHONE_REGEX = /^[+\d\s()-]{6,25}$/;

const cleanRequiredText = (min: number, max: number, msg: string) =>
  z
    .string()
    .transform((v) => sanitizePlainText(v, max))
    .refine((v) => v.length >= min, msg);

const cleanOptionalText = (max: number) =>
  z
    .string()
    .optional()
    .default('')
    .transform((v) => sanitizePlainText(v, max));

const requiredPhoneSchema = z
  .string()
  .transform((v) => sanitizePlainText(v, 30))
  .refine((v) => PHONE_REGEX.test(v), 'Enter a valid phone number (6-25 digits)');

const optionalPhoneSchema = z
  .string()
  .optional()
  .default('')
  .transform((v) => sanitizePlainText(v, 30))
  .refine((v) => v === '' || PHONE_REGEX.test(v), 'Enter a valid WhatsApp phone number');

const calendarDateSchema = z
  .string()
  .trim()
  .refine(isValidCalendarDateISO, 'Use a valid YYYY-MM-DD calendar date');

const storeSchema = z.object({
  name: cleanRequiredText(2, 120, 'Store name must be at least 2 characters'),
  phone: requiredPhoneSchema,
  address: cleanRequiredText(3, 300, 'Store address is required'),
  language: z.enum(['en', 'hi']).optional(),
});

const settingsSchema = z.object({
  name: cleanRequiredText(2, 120, 'Store name must be at least 2 characters'),
  phone: requiredPhoneSchema,
  address: cleanRequiredText(3, 300, 'Store address is required'),
  reminderLeadDays: z.coerce.number().int().min(1).max(30),
  expiringSoonDays: z.coerce.number().int().min(7).max(90),
  expiringDays: z.coerce.number().int().min(15).max(180),
  whatsappRefillTemplate: z
    .string()
    .transform((v) => sanitizeMultilineText(v, 1000))
    .refine((v) => v.length >= 10, 'Refill reminder template must be at least 10 characters'),
  whatsappOrderReadyTemplate: z
    .string()
    .transform((v) => sanitizeMultilineText(v, 1000))
    .refine((v) => v.length >= 10, 'Order ready template must be at least 10 characters'),
  language: z.enum(['en', 'hi']),
});

const customerSchema = z.object({
  fullName: cleanRequiredText(2, 120, 'Full name is required'),
  phone: requiredPhoneSchema,
  whatsappNumber: optionalPhoneSchema,
  reminderConsent: z.boolean().default(false),
  notes: cleanOptionalText(500),
});

const purchaseSchema = z.object({
  customerId: z.coerce.number().int().positive(),
  medicineName: cleanRequiredText(2, 160, 'Medicine name is required'),
  quantity: z.coerce.number().int().min(1).max(10000),
  purchaseDate: calendarDateSchema,
  daysOfSupply: z.coerce.number().int().min(1).max(365),
  notes: cleanOptionalText(400),
});

const medicineSchema = z.object({
  name: cleanRequiredText(2, 160, 'Medicine name is required'),
  barcode: cleanOptionalText(80),
  minStockQty: z.coerce.number().int().min(0).max(100000),
  unitPrice: z.coerce.number().min(0).max(1000000).default(0),
});

const batchSchema = z.object({
  medicineId: z.coerce.number().int().positive(),
  batchNumber: cleanRequiredText(1, 80, 'Batch number is required'),
  quantity: z.coerce.number().int().min(0).max(1000000),
  expiryDate: calendarDateSchema,
  status: z.enum(['active', 'return_to_distributor', 'returned', 'discarded']).optional(),
});

const orderItemSchema = z.object({
  medicineName: cleanRequiredText(1, 160, 'Medicine name required'),
  quantity: z.coerce.number().int().min(1).max(10000),
});

function handleServerError(res: Response, error: unknown, fallbackMessage: string) {
  const safeDetail = error instanceof Error ? error.message : 'Unknown error';
  console.error(`${fallbackMessage} (${safeDetail})`);
  return res.status(500).json({ error: fallbackMessage });
}

// 1. Auth + Store Profile & Settings
router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const [store] = await db
      .select()
      .from(stores)
      .where(eq(stores.ownerUid, uid))
      .limit(1);

    if (!store) {
      return res.json({
        user: {
          uid,
          email: req.user!.email || '',
          displayName: typeof req.user!.name === 'string' ? req.user!.name : '',
        },
        store: null,
        settings: null,
      });
    }

    let [settings] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.storeId, store.id))
      .limit(1);

    if (!settings) {
      [settings] = await db
        .insert(storeSettings)
        .values({ storeId: store.id })
        .returning();
    }

    return res.json({
      user: {
        uid,
        email: req.user!.email || '',
        displayName: typeof req.user!.name === 'string' ? req.user!.name : '',
      },
      store,
      settings,
    });
  } catch (error) {
    return handleServerError(res, error, 'Failed to load account profile.');
  }
});

router.post('/store', requireAuth, sensitiveLimiter, async (req: AuthRequest, res) => {
  try {
    const parsed = storeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid store details' });
    }
    const uid = req.user!.uid;
    const existing = await db
      .select()
      .from(stores)
      .where(eq(stores.ownerUid, uid))
      .limit(1);

    if (existing.length > 0) {
      return res.status(409).json({ error: 'Store profile already exists for this account.' });
    }

    const [createdStore] = await db
      .insert(stores)
      .values({
        ownerUid: uid,
        name: parsed.data.name,
        phone: parsed.data.phone,
        address: parsed.data.address,
      })
      .returning();

    const [createdSettings] = await db
      .insert(storeSettings)
      .values({
        storeId: createdStore.id,
        language: parsed.data.language || 'en',
      })
      .returning();

    return res.status(201).json({ store: createdStore, settings: createdSettings });
  } catch (error) {
    return handleServerError(res, error, 'Failed to create store profile.');
  }
});

router.put('/settings', requireAuth, requireStore, sensitiveLimiter, async (req: AuthRequest, res) => {
  try {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings payload' });
    }

    if (parsed.data.expiringDays <= parsed.data.expiringSoonDays) {
      return res.status(400).json({
        error: 'Expiring warning threshold must be greater than Expiring Soon threshold.',
      });
    }

    const storeId = req.storeId!;
    const [updatedStore] = await db
      .update(stores)
      .set({
        name: parsed.data.name,
        phone: parsed.data.phone,
        address: parsed.data.address,
        updatedAt: new Date(),
      })
      .where(eq(stores.id, storeId))
      .returning();

    const [updatedSettings] = await db
      .insert(storeSettings)
      .values({
        storeId,
        reminderLeadDays: parsed.data.reminderLeadDays,
        expiringSoonDays: parsed.data.expiringSoonDays,
        expiringDays: parsed.data.expiringDays,
        whatsappRefillTemplate: parsed.data.whatsappRefillTemplate,
        whatsappOrderReadyTemplate: parsed.data.whatsappOrderReadyTemplate,
        language: parsed.data.language,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: storeSettings.storeId,
        set: {
          reminderLeadDays: parsed.data.reminderLeadDays,
          expiringSoonDays: parsed.data.expiringSoonDays,
          expiringDays: parsed.data.expiringDays,
          whatsappRefillTemplate: parsed.data.whatsappRefillTemplate,
          whatsappOrderReadyTemplate: parsed.data.whatsappOrderReadyTemplate,
          language: parsed.data.language,
          updatedAt: new Date(),
        },
      })
      .returning();

    return res.json({ store: updatedStore, settings: updatedSettings });
  } catch (error) {
    return handleServerError(res, error, 'Failed to save store settings.');
  }
});

router.patch('/settings/language', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const parsedLang = z.enum(['en', 'hi']).safeParse(req.body?.language);
    if (!parsedLang.success) {
      return res.status(400).json({ error: 'Invalid language selection.' });
    }
    const storeId = req.storeId!;
    const [updatedSettings] = await db
      .insert(storeSettings)
      .values({
        storeId,
        language: parsedLang.data,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: storeSettings.storeId,
        set: {
          language: parsedLang.data,
          updatedAt: new Date(),
        },
      })
      .returning();

    return res.json({ settings: updatedSettings });
  } catch (error) {
    return handleServerError(res, error, 'Failed to update language preference.');
  }
});

// 2. Dashboard & Analytics
router.get('/dashboard', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const today = todayISO();

    const [settings] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.storeId, storeId))
      .limit(1);

    const leadDays = settings?.reminderLeadDays ?? 5;
    const soonDays = settings?.expiringSoonDays ?? 30;
    const expDays = settings?.expiringDays ?? 60;
    const windowEnd = addDaysISO(today, leadDays);

    const [storeCustomers, storePurchases, storeOrders, storeMedicines, storeBatches] =
      await Promise.all([
        db.select().from(customers).where(eq(customers.storeId, storeId)),
        db
          .select({
            id: purchases.id,
            customerId: purchases.customerId,
            medicineName: purchases.medicineName,
            quantity: purchases.quantity,
            purchaseDate: purchases.purchaseDate,
            daysOfSupply: purchases.daysOfSupply,
            refillDate: purchases.refillDate,
            reminderStatus: purchases.reminderStatus,
            remindedAt: purchases.remindedAt,
            purchasedAt: purchases.purchasedAt,
            notes: purchases.notes,
            customerName: customers.fullName,
            customerPhone: customers.phone,
            whatsappNumber: customers.whatsappNumber,
            reminderConsent: customers.reminderConsent,
          })
          .from(purchases)
          .innerJoin(customers, eq(purchases.customerId, customers.id))
          .where(eq(purchases.storeId, storeId))
          .orderBy(asc(purchases.refillDate)),
        db
          .select({
            id: orders.id,
            customerId: orders.customerId,
            itemsJson: orders.itemsJson,
            notes: orders.notes,
            status: orders.status,
            prescriptionFileId: orders.prescriptionFileId,
            createdAt: orders.createdAt,
            customerName: customers.fullName,
            customerPhone: customers.phone,
            whatsappNumber: customers.whatsappNumber,
            reminderConsent: customers.reminderConsent,
          })
          .from(orders)
          .innerJoin(customers, eq(orders.customerId, customers.id))
          .where(eq(orders.storeId, storeId))
          .orderBy(desc(orders.createdAt)),
        db.select().from(medicines).where(eq(medicines.storeId, storeId)),
        db.select().from(batches).where(eq(batches.storeId, storeId)).orderBy(asc(batches.expiryDate)),
      ]);

    const upcomingRefills = storePurchases.filter(
      (p) => p.reminderStatus !== 'purchased' && p.refillDate <= windowEnd,
    );

    const pendingOrdersList = storeOrders.filter((o) =>
      ['new', 'confirmed', 'ready'].includes(o.status),
    );

    const medMap = new Map(storeMedicines.map((m) => [m.id, m]));
    const activeBatches = storeBatches.filter((b) => b.status === 'active');

    const expiringBatchesList = activeBatches
      .map((b) => {
        const med = medMap.get(b.medicineId);
        const category = getExpiryCategory(b.expiryDate, soonDays, expDays, today);
        return {
          ...b,
          medicineName: med?.name || 'Unknown Medicine',
          unitPrice: med?.unitPrice || 0,
          expiryCategory: category,
          daysUntilExpiry: diffDaysISO(b.expiryDate, today),
        };
      })
      .filter((b) => b.expiryCategory !== 'safe');

    // Active non-expired stock per medicine
    const activeStockByMed = new Map<number, number>();
    for (const b of activeBatches) {
      if (b.expiryDate >= today) {
        activeStockByMed.set(b.medicineId, (activeStockByMed.get(b.medicineId) || 0) + b.quantity);
      }
    }

    const lowStockAlerts = storeMedicines
      .map((m) => {
        const availableQty = activeStockByMed.get(m.id) || 0;
        return {
          id: m.id,
          name: m.name,
          barcode: m.barcode,
          availableQty,
          minStockQty: m.minStockQty,
          deficit: Math.max(0, m.minStockQty - availableQty),
          stockStatus: availableQty === 0 ? 'out_of_stock' : 'low_stock',
        };
      })
      .filter((m) => m.availableQty < m.minStockQty)
      .sort((a, b) => a.availableQty - b.availableQty);

    // Orders per week (last 6 weeks)
    const ordersPerWeek: Array<{ week: string; orders: number; delivered: number }> = [];
    for (let w = 5; w >= 0; w--) {
      const weekEnd = addDaysISO(today, -w * 7);
      const weekStart = addDaysISO(weekEnd, -6);
      const label = weekStart.slice(5); // MM-DD
      const inWeek = storeOrders.filter((o) => {
        const createdIso =
          o.createdAt instanceof Date ? o.createdAt.toISOString() : String(o.createdAt || '');
        const created = createdIso.slice(0, 10);
        return created >= weekStart && created <= weekEnd;
      });
      ordersPerWeek.push({
        week: label,
        orders: inWeek.length,
        delivered: inWeek.filter((o) => o.status === 'delivered').length,
      });
    }

    // Refill conversion
    const dueCount = storePurchases.filter((p) => p.reminderStatus === 'due').length;
    const remindedCount = storePurchases.filter((p) => p.reminderStatus === 'reminded').length;
    const purchasedCount = storePurchases.filter((p) => p.reminderStatus === 'purchased').length;
    const totalTrackable = dueCount + remindedCount + purchasedCount;
    const conversionRate =
      totalTrackable > 0 ? Math.round((purchasedCount / totalTrackable) * 100) : 0;

    // Stock value near expiry
    let expiredValue = 0;
    let soonValue = 0;
    let expiringValue = 0;
    let safeValue = 0;
    for (const b of activeBatches) {
      const price = medMap.get(b.medicineId)?.unitPrice || 0;
      const val = Math.round(b.quantity * price);
      const cat = getExpiryCategory(b.expiryDate, soonDays, expDays, today);
      if (cat === 'expired') expiredValue += val;
      else if (cat === 'expiring_soon') soonValue += val;
      else if (cat === 'expiring') expiringValue += val;
      else safeValue += val;
    }

    return res.json({
      summary: {
        totalCustomers: storeCustomers.length,
        totalMedicines: storeMedicines.length,
        refillsDue: upcomingRefills.length,
        pendingOrders: pendingOrdersList.length,
        expiringBatches: expiringBatchesList.length,
        lowStockMedicines: lowStockAlerts.length,
      },
      upcomingRefills: upcomingRefills.slice(0, 8),
      recentOrders: storeOrders.slice(0, 6).map((o) => ({
        ...o,
        items: safeParseOrderItems(o.itemsJson),
      })),
      expiringBatches: expiringBatchesList.slice(0, 8),
      lowStockAlerts: lowStockAlerts.slice(0, 8),
      analytics: {
        ordersPerWeek,
        refillConversion: {
          due: dueCount,
          reminded: remindedCount,
          purchased: purchasedCount,
          conversionRate,
        },
        stockValueNearExpiry: [
          { bucket: 'Expired', value: expiredValue, key: 'expired' },
          { bucket: `≤ ${soonDays}d`, value: soonValue, key: 'expiring_soon' },
          { bucket: `≤ ${expDays}d`, value: expiringValue, key: 'expiring' },
          { bucket: `> ${expDays}d`, value: safeValue, key: 'safe' },
        ],
      },
    });
  } catch (error) {
    return handleServerError(res, error, 'Failed to compute dashboard metrics.');
  }
});

// 3. Customers
router.get('/customers', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const search =
      typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 120).toLowerCase() : '';

    const [rows, storePurchases] = await Promise.all([
      db
        .select()
        .from(customers)
        .where(eq(customers.storeId, storeId))
        .orderBy(desc(customers.createdAt)),
      db
        .select({
          customerId: purchases.customerId,
          medicineName: purchases.medicineName,
          purchaseDate: purchases.purchaseDate,
          refillDate: purchases.refillDate,
          reminderStatus: purchases.reminderStatus,
        })
        .from(purchases)
        .where(eq(purchases.storeId, storeId)),
    ]);

    const lastPurchaseByCustomer = new Map<number, { medicineName: string; purchaseDate: string }>();
    const nextRefillByCustomer = new Map<number, string>();

    for (const p of storePurchases) {
      const prevLast = lastPurchaseByCustomer.get(p.customerId);
      if (!prevLast || p.purchaseDate > prevLast.purchaseDate) {
        lastPurchaseByCustomer.set(p.customerId, {
          medicineName: p.medicineName,
          purchaseDate: p.purchaseDate,
        });
      }
      if (p.reminderStatus !== 'purchased') {
        const prevNext = nextRefillByCustomer.get(p.customerId);
        if (!prevNext || p.refillDate < prevNext) {
          nextRefillByCustomer.set(p.customerId, p.refillDate);
        }
      }
    }

    const enriched = rows.map((c) => ({
      ...c,
      lastPurchase: lastPurchaseByCustomer.get(c.id) || null,
      nextRefillDate: nextRefillByCustomer.get(c.id) || null,
    }));

    const filtered = search
      ? enriched.filter(
          (c) =>
            c.fullName.toLowerCase().includes(search) ||
            c.phone.toLowerCase().includes(search) ||
            c.whatsappNumber.toLowerCase().includes(search),
        )
      : enriched;

    return res.json({ customers: filtered });
  } catch (error) {
    return handleServerError(res, error, 'Failed to fetch customers.');
  }
});

router.get('/customers/:id', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid customer ID.' });
    }

    const [customer] = await db
      .select()
      .from(customers)
      .where(and(eq(customers.id, id), eq(customers.storeId, storeId)))
      .limit(1);

    if (!customer) {
      return res.status(404).json({ error: 'Customer not found.' });
    }

    const [customerPurchases, customerOrders] = await Promise.all([
      db
        .select()
        .from(purchases)
        .where(and(eq(purchases.customerId, id), eq(purchases.storeId, storeId)))
        .orderBy(desc(purchases.purchaseDate)),
      db
        .select()
        .from(orders)
        .where(and(eq(orders.customerId, id), eq(orders.storeId, storeId)))
        .orderBy(desc(orders.createdAt)),
    ]);

    return res.json({
      customer,
      purchases: customerPurchases,
      orders: customerOrders.map((o) => ({
        ...o,
        items: safeParseOrderItems(o.itemsJson),
      })),
    });
  } catch (error) {
    return handleServerError(res, error, 'Failed to load customer details.');
  }
});

router.post('/customers', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const parsed = customerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid customer data' });
    }
    const storeId = req.storeId!;
    const whatsapp = parsed.data.whatsappNumber || parsed.data.phone;

    const [created] = await db
      .insert(customers)
      .values({
        storeId,
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
        whatsappNumber: whatsapp,
        reminderConsent: parsed.data.reminderConsent,
        notes: parsed.data.notes,
      })
      .returning();

    return res.status(201).json({ customer: created });
  } catch (error) {
    return handleServerError(res, error, 'Failed to create customer.');
  }
});

router.put('/customers/:id', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid customer ID.' });
    }
    const parsed = customerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid customer data' });
    }

    const [updated] = await db
      .update(customers)
      .set({
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
        whatsappNumber: parsed.data.whatsappNumber || parsed.data.phone,
        reminderConsent: parsed.data.reminderConsent,
        notes: parsed.data.notes,
        updatedAt: new Date(),
      })
      .where(and(eq(customers.id, id), eq(customers.storeId, storeId)))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Customer not found.' });
    }

    return res.json({ customer: updated });
  } catch (error) {
    return handleServerError(res, error, 'Failed to update customer.');
  }
});

router.delete('/customers/:id', requireAuth, requireStore, sensitiveLimiter, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid customer ID.' });
    }

    const deleted = await db
      .delete(customers)
      .where(and(eq(customers.id, id), eq(customers.storeId, storeId)))
      .returning({ id: customers.id });

    if (deleted.length === 0) {
      return res.status(404).json({ error: 'Customer not found.' });
    }

    return res.json({ deletedId: deleted[0].id });
  } catch (error) {
    return handleServerError(res, error, 'Failed to delete customer.');
  }
});

router.post('/customers/import', requireAuth, requireStore, sensitiveLimiter, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    if (rows.length === 0) {
      return res.status(400).json({ error: 'No customer rows provided.' });
    }
    if (rows.length > 500) {
      return res.status(400).json({ error: 'Import is limited to 500 rows per batch.' });
    }

    const result = await db.transaction(async (tx) => {
      const existing = await tx
        .select({ phone: customers.phone })
        .from(customers)
        .where(eq(customers.storeId, storeId));

      const existingPhones = new Set(existing.map((e) => e.phone.replace(/\D/g, '')));
      let importedCount = 0;
      let duplicateCount = 0;
      const failedRows: Array<{ row: number; reason: string }> = [];

      for (let i = 0; i < rows.length; i++) {
        const parsed = customerSchema.safeParse(rows[i]);
        if (!parsed.success) {
          failedRows.push({
            row: i + 1,
            reason: parsed.error.issues[0]?.message || 'Invalid row',
          });
          continue;
        }
        const normPhone = parsed.data.phone.replace(/\D/g, '');
        if (existingPhones.has(normPhone)) {
          duplicateCount++;
          continue;
        }
        existingPhones.add(normPhone);
        await tx.insert(customers).values({
          storeId,
          fullName: parsed.data.fullName,
          phone: parsed.data.phone,
          whatsappNumber: parsed.data.whatsappNumber || parsed.data.phone,
          reminderConsent: parsed.data.reminderConsent,
          notes: parsed.data.notes,
        });
        importedCount++;
      }

      return { importedCount, duplicateCount, failedRows };
    });

    return res.json(result);
  } catch (error) {
    return handleServerError(res, error, 'Failed to import customer records.');
  }
});

// 4. Purchases & Refill Reminders
router.get('/purchases', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const today = todayISO();
    const [settings] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.storeId, storeId))
      .limit(1);

    const leadDays = settings?.reminderLeadDays ?? 5;
    const windowEnd = addDaysISO(today, leadDays);

    const rows = await db
      .select({
        id: purchases.id,
        customerId: purchases.customerId,
        medicineName: purchases.medicineName,
        quantity: purchases.quantity,
        purchaseDate: purchases.purchaseDate,
        daysOfSupply: purchases.daysOfSupply,
        refillDate: purchases.refillDate,
        reminderStatus: purchases.reminderStatus,
        remindedAt: purchases.remindedAt,
        purchasedAt: purchases.purchasedAt,
        notes: purchases.notes,
        createdAt: purchases.createdAt,
        customerName: customers.fullName,
        customerPhone: customers.phone,
        whatsappNumber: customers.whatsappNumber,
        reminderConsent: customers.reminderConsent,
      })
      .from(purchases)
      .innerJoin(customers, eq(purchases.customerId, customers.id))
      .where(eq(purchases.storeId, storeId))
      .orderBy(asc(purchases.refillDate));

    const enriched = rows.map((r) => {
      const daysUntilRefill = diffDaysISO(r.refillDate, today);
      const isWithinLeadWindow = r.reminderStatus !== 'purchased' && r.refillDate <= windowEnd;
      const isOverdue = r.reminderStatus !== 'purchased' && daysUntilRefill < 0;
      return {
        ...r,
        daysUntilRefill,
        isWithinLeadWindow,
        isOverdue,
      };
    });

    return res.json({ purchases: enriched, leadDays });
  } catch (error) {
    return handleServerError(res, error, 'Failed to fetch refill records.');
  }
});

router.post('/purchases', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const parsed = purchaseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid purchase payload' });
    }

    const [customer] = await db
      .select({ id: customers.id })
      .from(customers)
      .where(and(eq(customers.id, parsed.data.customerId), eq(customers.storeId, storeId)))
      .limit(1);

    if (!customer) {
      return res.status(404).json({ error: 'Selected customer does not belong to your store.' });
    }

    const refillDate = addDaysISO(parsed.data.purchaseDate, parsed.data.daysOfSupply);

    const [created] = await db
      .insert(purchases)
      .values({
        storeId,
        customerId: parsed.data.customerId,
        medicineName: parsed.data.medicineName,
        quantity: parsed.data.quantity,
        purchaseDate: parsed.data.purchaseDate,
        daysOfSupply: parsed.data.daysOfSupply,
        refillDate,
        reminderStatus: 'due',
        notes: parsed.data.notes,
      })
      .returning();

    return res.status(201).json({ purchase: created });
  } catch (error) {
    return handleServerError(res, error, 'Failed to record purchase.');
  }
});

router.patch('/purchases/:id/status', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid purchase ID.' });
    }

    const statusParsed = z.enum(['due', 'reminded', 'purchased']).safeParse(req.body?.status);
    if (!statusParsed.success) {
      return res.status(400).json({ error: 'Invalid reminder status.' });
    }

    const [existing] = await db
      .select({
        id: purchases.id,
        customerId: purchases.customerId,
        reminderConsent: customers.reminderConsent,
      })
      .from(purchases)
      .innerJoin(customers, eq(purchases.customerId, customers.id))
      .where(and(eq(purchases.id, id), eq(purchases.storeId, storeId)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Purchase record not found.' });
    }

    if (statusParsed.data === 'reminded' && !existing.reminderConsent) {
      return res.status(403).json({
        error: 'Cannot send reminder: customer has not enabled reminder consent.',
      });
    }

    const updates: Record<string, unknown> = {
      reminderStatus: statusParsed.data,
      updatedAt: new Date(),
    };
    if (statusParsed.data === 'reminded') {
      updates.remindedAt = new Date();
    } else if (statusParsed.data === 'purchased') {
      updates.purchasedAt = new Date();
    }

    const [updated] = await db
      .update(purchases)
      .set(updates)
      .where(and(eq(purchases.id, id), eq(purchases.storeId, storeId)))
      .returning();

    return res.json({ purchase: updated });
  } catch (error) {
    return handleServerError(res, error, 'Failed to update refill status.');
  }
});

router.delete('/purchases/:id', requireAuth, requireStore, sensitiveLimiter, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid purchase ID.' });
    }

    const deleted = await db
      .delete(purchases)
      .where(and(eq(purchases.id, id), eq(purchases.storeId, storeId)))
      .returning({ id: purchases.id });

    if (deleted.length === 0) {
      return res.status(404).json({ error: 'Purchase record not found.' });
    }

    return res.json({ deletedId: deleted[0].id });
  } catch (error) {
    return handleServerError(res, error, 'Failed to delete purchase record.');
  }
});

// 5. Orders & Private Prescriptions
router.get('/orders', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const rows = await db
      .select({
        id: orders.id,
        customerId: orders.customerId,
        itemsJson: orders.itemsJson,
        notes: orders.notes,
        status: orders.status,
        prescriptionFileId: orders.prescriptionFileId,
        createdAt: orders.createdAt,
        updatedAt: orders.updatedAt,
        customerName: customers.fullName,
        customerPhone: customers.phone,
        whatsappNumber: customers.whatsappNumber,
        reminderConsent: customers.reminderConsent,
      })
      .from(orders)
      .innerJoin(customers, eq(orders.customerId, customers.id))
      .where(eq(orders.storeId, storeId))
      .orderBy(desc(orders.createdAt));

    return res.json({
      orders: rows.map((o) => ({
        ...o,
        items: safeParseOrderItems(o.itemsJson),
      })),
    });
  } catch (error) {
    return handleServerError(res, error, 'Failed to load orders.');
  }
});

router.post(
  '/orders',
  requireAuth,
  requireStore,
  sensitiveLimiter,
  (req, res, next) => {
    upload.single('prescription')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ error: err.message || 'Invalid prescription file.' });
      }
      next();
    });
  },
  async (req: AuthRequest, res) => {
    try {
      const storeId = req.storeId!;
      const customerId = Number(req.body?.customerId);
      if (!Number.isInteger(customerId) || customerId <= 0) {
        return res.status(400).json({ error: 'Please select a valid customer.' });
      }

      const [customer] = await db
        .select({ id: customers.id })
        .from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.storeId, storeId)))
        .limit(1);

      if (!customer) {
        return res.status(404).json({ error: 'Customer not found in your store.' });
      }

      let parsedItems: Array<{ medicineName: string; quantity: number }> = [];
      try {
        const rawItems =
          typeof req.body?.items === 'string' ? JSON.parse(req.body.items) : req.body?.items;
        const itemsValidation = z.array(orderItemSchema).min(1).max(50).safeParse(rawItems);
        if (!itemsValidation.success) {
          return res.status(400).json({ error: 'Add at least one medicine item with valid quantity.' });
        }
        parsedItems = itemsValidation.data;
      } catch {
        return res.status(400).json({ error: 'Invalid order items format.' });
      }

      const notes =
        typeof req.body?.notes === 'string' ? sanitizePlainText(req.body.notes, 500) : '';

      let prescriptionFileId: number | null = null;
      if (req.file) {
        if (req.body?.prescriptionConsent !== 'true') {
          return res.status(400).json({
            error: 'Please confirm customer consent before storing a prescription image.',
          });
        }
        if (!verifyImageMagicBytes(req.file.buffer, req.file.mimetype)) {
          return res.status(400).json({
            error: 'Uploaded file signature does not match a valid JPEG, PNG, or WEBP image.',
          });
        }
        const safeFileName = sanitizeFileName(req.file.originalname);
        const [savedFile] = await db
          .insert(prescriptionFiles)
          .values({
            storeId,
            fileName: safeFileName,
            mimeType: req.file.mimetype,
            sizeBytes: req.file.size,
            dataBase64: req.file.buffer.toString('base64'),
          })
          .returning({ id: prescriptionFiles.id });
        prescriptionFileId = savedFile.id;
      }

      const [created] = await db
        .insert(orders)
        .values({
          storeId,
          customerId,
          itemsJson: JSON.stringify(parsedItems),
          notes,
          status: 'new',
          prescriptionFileId,
        })
        .returning();

      return res.status(201).json({
        order: {
          ...created,
          items: parsedItems,
        },
      });
    } catch (error) {
      return handleServerError(res, error, 'Failed to create order.');
    }
  },
);

router.patch('/orders/:id/status', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid order ID.' });
    }

    const parsedStatus = z
      .enum(['new', 'confirmed', 'ready', 'delivered', 'cancelled'])
      .safeParse(req.body?.status);
    if (!parsedStatus.success) {
      return res.status(400).json({ error: 'Invalid order status.' });
    }

    const [updated] = await db
      .update(orders)
      .set({ status: parsedStatus.data, updatedAt: new Date() })
      .where(and(eq(orders.id, id), eq(orders.storeId, storeId)))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    return res.json({ order: updated });
  } catch (error) {
    return handleServerError(res, error, 'Failed to update order status.');
  }
});

router.get('/prescriptions/:id', requireAuth, requireStore, sensitiveLimiter, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid prescription ID.' });
    }

    const [file] = await db
      .select()
      .from(prescriptionFiles)
      .where(and(eq(prescriptionFiles.id, id), eq(prescriptionFiles.storeId, storeId)))
      .limit(1);

    if (!file) {
      return res.status(404).json({ error: 'Prescription file not found.' });
    }

    const buffer = Buffer.from(file.dataBase64, 'base64');
    if (
      !ALLOWED_PRESCRIPTION_MIMES.has(file.mimeType) ||
      !verifyImageMagicBytes(buffer, file.mimeType)
    ) {
      return res.status(415).json({ error: 'Stored prescription failed media integrity verification.' });
    }

    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `inline; filename="${sanitizeFileName(file.fileName)}"`);
    return res.send(buffer);
  } catch (error) {
    return handleServerError(res, error, 'Failed to retrieve private prescription.');
  }
});

// 6. Medicines, Batches & Returns
router.get('/medicines', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const today = todayISO();

    const [settings] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.storeId, storeId))
      .limit(1);

    const soonDays = settings?.expiringSoonDays ?? 30;
    const expDays = settings?.expiringDays ?? 60;

    const [medList, batchList] = await Promise.all([
      db.select().from(medicines).where(eq(medicines.storeId, storeId)).orderBy(asc(medicines.name)),
      db.select().from(batches).where(eq(batches.storeId, storeId)).orderBy(asc(batches.expiryDate)),
    ]);

    const batchesByMed = new Map<number, typeof batchList>();
    for (const b of batchList) {
      const list = batchesByMed.get(b.medicineId) || [];
      list.push(b);
      batchesByMed.set(b.medicineId, list);
    }

    const enrichedMedicines = medList.map((m) => {
      const medBatches = (batchesByMed.get(m.id) || []).map((b) => ({
        ...b,
        expiryCategory: getExpiryCategory(b.expiryDate, soonDays, expDays, today),
        daysUntilExpiry: diffDaysISO(b.expiryDate, today),
      }));

      const activeStock = medBatches
        .filter((b) => b.status === 'active' && b.expiryDate >= today)
        .reduce((acc, b) => acc + b.quantity, 0);

      return {
        ...m,
        activeStock,
        isLowStock: activeStock < m.minStockQty,
        batches: medBatches,
      };
    });

    return res.json({ medicines: enrichedMedicines });
  } catch (error) {
    return handleServerError(res, error, 'Failed to load medicines and batches.');
  }
});

router.post('/medicines', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const parsed = medicineSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid medicine data' });
    }

    const [created] = await db
      .insert(medicines)
      .values({
        storeId,
        name: parsed.data.name,
        barcode: parsed.data.barcode,
        minStockQty: parsed.data.minStockQty,
        unitPrice: parsed.data.unitPrice,
      })
      .returning();

    return res.status(201).json({ medicine: created });
  } catch (error) {
    return handleServerError(res, error, 'Failed to add medicine.');
  }
});

router.put('/medicines/:id', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid medicine ID.' });
    }
    const parsed = medicineSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid medicine data' });
    }

    const [updated] = await db
      .update(medicines)
      .set({
        name: parsed.data.name,
        barcode: parsed.data.barcode,
        minStockQty: parsed.data.minStockQty,
        unitPrice: parsed.data.unitPrice,
        updatedAt: new Date(),
      })
      .where(and(eq(medicines.id, id), eq(medicines.storeId, storeId)))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Medicine not found.' });
    }

    return res.json({ medicine: updated });
  } catch (error) {
    return handleServerError(res, error, 'Failed to update medicine.');
  }
});

router.delete('/medicines/:id', requireAuth, requireStore, sensitiveLimiter, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid medicine ID.' });
    }

    const deleted = await db
      .delete(medicines)
      .where(and(eq(medicines.id, id), eq(medicines.storeId, storeId)))
      .returning({ id: medicines.id });

    if (deleted.length === 0) {
      return res.status(404).json({ error: 'Medicine not found.' });
    }

    return res.json({ deletedId: deleted[0].id });
  } catch (error) {
    return handleServerError(res, error, 'Failed to delete medicine.');
  }
});

router.post('/medicines/import', requireAuth, requireStore, sensitiveLimiter, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    if (rows.length === 0) {
      return res.status(400).json({ error: 'No stock rows provided.' });
    }
    if (rows.length > 500) {
      return res.status(400).json({ error: 'Import is limited to 500 rows per batch.' });
    }

    const importRowSchema = z.object({
      medicineName: cleanRequiredText(2, 160, 'Medicine name is required'),
      barcode: cleanOptionalText(80),
      minStockQty: z.coerce.number().int().min(0).max(100000).default(10),
      unitPrice: z.coerce.number().min(0).max(1000000).default(0),
      batchNumber: cleanRequiredText(1, 80, 'Batch number is required'),
      quantity: z.coerce.number().int().min(0).max(1000000),
      expiryDate: calendarDateSchema,
    });

    const result = await db.transaction(async (tx) => {
      const existingMeds = await tx
        .select()
        .from(medicines)
        .where(eq(medicines.storeId, storeId));
      const existingBatches = await tx
        .select()
        .from(batches)
        .where(eq(batches.storeId, storeId));

      const medMapByName = new Map(existingMeds.map((m) => [m.name.toLowerCase(), m]));
      const batchKeys = new Set(
        existingBatches.map((b) => `${b.medicineId}:${b.batchNumber.toLowerCase()}`),
      );

      let importedCount = 0;
      let duplicateCount = 0;
      const failedRows: Array<{ row: number; reason: string }> = [];

      for (let i = 0; i < rows.length; i++) {
        const parsed = importRowSchema.safeParse(rows[i]);
        if (!parsed.success) {
          failedRows.push({
            row: i + 1,
            reason: parsed.error.issues[0]?.message || 'Invalid stock row',
          });
          continue;
        }

        const keyName = parsed.data.medicineName.toLowerCase();
        let med = medMapByName.get(keyName);
        if (!med) {
          [med] = await tx
            .insert(medicines)
            .values({
              storeId,
              name: parsed.data.medicineName,
              barcode: parsed.data.barcode,
              minStockQty: parsed.data.minStockQty,
              unitPrice: parsed.data.unitPrice,
            })
            .returning();
          medMapByName.set(keyName, med);
        }

        const batchKey = `${med.id}:${parsed.data.batchNumber.toLowerCase()}`;
        if (batchKeys.has(batchKey)) {
          duplicateCount++;
          continue;
        }
        batchKeys.add(batchKey);

        await tx.insert(batches).values({
          storeId,
          medicineId: med.id,
          batchNumber: parsed.data.batchNumber,
          quantity: parsed.data.quantity,
          expiryDate: parsed.data.expiryDate,
          status: 'active',
        });
        importedCount++;
      }

      return { importedCount, duplicateCount, failedRows };
    });

    return res.json(result);
  } catch (error) {
    return handleServerError(res, error, 'Failed to import stock records.');
  }
});

router.post('/batches', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const parsed = batchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid batch payload' });
    }

    const [med] = await db
      .select({ id: medicines.id })
      .from(medicines)
      .where(and(eq(medicines.id, parsed.data.medicineId), eq(medicines.storeId, storeId)))
      .limit(1);

    if (!med) {
      return res.status(404).json({ error: 'Medicine not found in your store.' });
    }

    const [created] = await db
      .insert(batches)
      .values({
        storeId,
        medicineId: parsed.data.medicineId,
        batchNumber: parsed.data.batchNumber,
        quantity: parsed.data.quantity,
        expiryDate: parsed.data.expiryDate,
        status: parsed.data.status || 'active',
      })
      .returning();

    return res.status(201).json({ batch: created });
  } catch (error) {
    return handleServerError(res, error, 'Failed to add batch.');
  }
});

router.put('/batches/:id', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid batch ID.' });
    }
    const parsed = batchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid batch payload' });
    }

    const [med] = await db
      .select({ id: medicines.id })
      .from(medicines)
      .where(and(eq(medicines.id, parsed.data.medicineId), eq(medicines.storeId, storeId)))
      .limit(1);

    if (!med) {
      return res.status(404).json({ error: 'Medicine not found in your store.' });
    }

    const [updated] = await db
      .update(batches)
      .set({
        medicineId: parsed.data.medicineId,
        batchNumber: parsed.data.batchNumber,
        quantity: parsed.data.quantity,
        expiryDate: parsed.data.expiryDate,
        status: parsed.data.status || 'active',
        updatedAt: new Date(),
      })
      .where(and(eq(batches.id, id), eq(batches.storeId, storeId)))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Batch not found.' });
    }

    return res.json({ batch: updated });
  } catch (error) {
    return handleServerError(res, error, 'Failed to update batch.');
  }
});

router.patch('/batches/:id/return-status', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid batch ID.' });
    }

    const statusParsed = z
      .enum(['active', 'return_to_distributor', 'returned', 'discarded'])
      .safeParse(req.body?.status);
    if (!statusParsed.success) {
      return res.status(400).json({ error: 'Invalid return status.' });
    }

    const reason =
      typeof req.body?.reason === 'string' ? sanitizePlainText(req.body.reason, 300) : '';
    const isTerminalReturn =
      statusParsed.data === 'returned' || statusParsed.data === 'discarded';

    const [updated] = await db
      .update(batches)
      .set({
        status: statusParsed.data,
        returnReason: reason,
        returnedAt: isTerminalReturn ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(and(eq(batches.id, id), eq(batches.storeId, storeId)))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Batch not found.' });
    }

    return res.json({ batch: updated });
  } catch (error) {
    return handleServerError(res, error, 'Failed to update batch return status.');
  }
});

router.get('/returns', requireAuth, requireStore, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const today = todayISO();

    const [settings] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.storeId, storeId))
      .limit(1);

    const soonDays = settings?.expiringSoonDays ?? 30;
    const expDays = settings?.expiringDays ?? 60;

    const rows = await db
      .select({
        id: batches.id,
        medicineId: batches.medicineId,
        medicineName: medicines.name,
        batchNumber: batches.batchNumber,
        quantity: batches.quantity,
        expiryDate: batches.expiryDate,
        status: batches.status,
        returnReason: batches.returnReason,
        returnedAt: batches.returnedAt,
        updatedAt: batches.updatedAt,
      })
      .from(batches)
      .innerJoin(medicines, eq(batches.medicineId, medicines.id))
      .where(eq(batches.storeId, storeId))
      .orderBy(asc(batches.expiryDate));

    const returnBatches = rows.filter((b) =>
      ['return_to_distributor', 'returned', 'discarded'].includes(b.status),
    );
    const eligibleBatches = rows
      .filter((b) => b.status === 'active' && getExpiryCategory(b.expiryDate, soonDays, expDays, today) !== 'safe')
      .map((b) => ({
        ...b,
        expiryCategory: getExpiryCategory(b.expiryDate, soonDays, expDays, today),
        daysUntilExpiry: diffDaysISO(b.expiryDate, today),
      }));

    return res.json({ returnBatches, eligibleBatches });
  } catch (error) {
    return handleServerError(res, error, 'Failed to load distributor returns.');
  }
});

// 7. Optional Demo Data Seeding
router.post('/seed-demo', requireAuth, requireStore, sensitiveLimiter, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const [existingCustomer, existingMed] = await Promise.all([
      db.select({ id: customers.id }).from(customers).where(eq(customers.storeId, storeId)).limit(1),
      db.select({ id: medicines.id }).from(medicines).where(eq(medicines.storeId, storeId)).limit(1),
    ]);

    if (existingCustomer.length > 0 || existingMed.length > 0) {
      return res.status(409).json({
        error: 'Sample data can only be loaded into an empty store.',
      });
    }

    const result = await seedDemoStoreData(storeId);
    return res.status(201).json({
      message: 'Sample pharmacy data loaded successfully.',
      ...result,
    });
  } catch (error) {
    return handleServerError(res, error, 'Failed to seed demo data.');
  }
});

// 8. DPDP Data Portability (Export) & Erasure (Delete Store)
router.get('/store/export', requireAuth, requireStore, sensitiveLimiter, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const [
      [store],
      [settings],
      storeCustomers,
      storePurchases,
      storeMedicines,
      storeBatches,
      storeOrders,
    ] = await Promise.all([
      db.select().from(stores).where(eq(stores.id, storeId)).limit(1),
      db.select().from(storeSettings).where(eq(storeSettings.storeId, storeId)).limit(1),
      db.select().from(customers).where(eq(customers.storeId, storeId)),
      db.select().from(purchases).where(eq(purchases.storeId, storeId)),
      db.select().from(medicines).where(eq(medicines.storeId, storeId)),
      db.select().from(batches).where(eq(batches.storeId, storeId)),
      db
        .select({
          id: orders.id,
          customerId: orders.customerId,
          itemsJson: orders.itemsJson,
          notes: orders.notes,
          status: orders.status,
          hasPrescription: orders.prescriptionFileId,
          createdAt: orders.createdAt,
        })
        .from(orders)
        .where(eq(orders.storeId, storeId)),
    ]);

    res.setHeader('Content-Disposition', 'attachment; filename="store-export.json"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.json({
      exportedAt: new Date().toISOString(),
      store,
      settings,
      customers: storeCustomers,
      purchases: storePurchases,
      medicines: storeMedicines,
      batches: storeBatches,
      orders: storeOrders.map((o) => ({
        ...o,
        hasPrescription: Boolean(o.hasPrescription),
      })),
    });
  } catch (error) {
    return handleServerError(res, error, 'Failed to export store data.');
  }
});

router.delete('/store', requireAuth, requireStore, sensitiveLimiter, async (req: AuthRequest, res) => {
  try {
    const storeId = req.storeId!;
    const uid = req.user!.uid;

    const deleted = await db
      .delete(stores)
      .where(and(eq(stores.id, storeId), eq(stores.ownerUid, uid)))
      .returning({ id: stores.id });

    if (deleted.length === 0) {
      return res.status(404).json({ error: 'Store not found.' });
    }

    return res.json({ deletedStoreId: deleted[0].id });
  } catch (error) {
    return handleServerError(res, error, 'Failed to delete store data.');
  }
});

export default router;
