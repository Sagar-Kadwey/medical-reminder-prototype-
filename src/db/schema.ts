// Medical Reminder — Firebase Edition (v2.0.0)
import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').default('').notNull(),
  passwordHash: text('password_hash'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: serial('id').primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    uid: text('uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('auth_sessions_uid_idx').on(table.uid),
    uniqueIndex('auth_sessions_token_hash_idx').on(table.tokenHash),
  ],
);

export const stores = pgTable(
  'stores',
  {
    id: serial('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    address: text('address').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('stores_owner_uid_idx').on(table.ownerUid)],
);

export const storeSettings = pgTable(
  'store_settings',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    reminderLeadDays: integer('reminder_lead_days').default(5).notNull(),
    expiringSoonDays: integer('expiring_soon_days').default(30).notNull(),
    expiringDays: integer('expiring_days').default(60).notNull(),
    whatsappRefillTemplate: text('whatsapp_refill_template')
      .default(
        'Hello {customer_name}, this is a friendly reminder from {store_name}. Your refill for {medicine_name} is due around {refill_date}. Reply to let us know if you would like us to keep it ready for pickup.',
      )
      .notNull(),
    whatsappOrderReadyTemplate: text('whatsapp_order_ready_template')
      .default(
        'Hello {customer_name}, your order at {store_name} is now ready for pickup. Please visit us at your convenience or reply if you need assistance.',
      )
      .notNull(),
    language: text('language').default('en').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('store_settings_store_id_idx').on(table.storeId)],
);

export const customers = pgTable(
  'customers',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull(),
    whatsappNumber: text('whatsapp_number').default('').notNull(),
    reminderConsent: boolean('reminder_consent').default(false).notNull(),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('customers_store_id_idx').on(table.storeId),
    index('customers_store_phone_idx').on(table.storeId, table.phone),
  ],
);

export const purchases = pgTable(
  'purchases',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    medicineName: text('medicine_name').notNull(),
    quantity: integer('quantity').default(1).notNull(),
    purchaseDate: text('purchase_date').notNull(), // YYYY-MM-DD
    daysOfSupply: integer('days_of_supply').notNull(),
    refillDate: text('refill_date').notNull(), // YYYY-MM-DD = purchaseDate + daysOfSupply
    reminderStatus: text('reminder_status').default('due').notNull(), // 'due' | 'reminded' | 'purchased'
    remindedAt: timestamp('reminded_at'),
    purchasedAt: timestamp('purchased_at'),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('purchases_store_id_idx').on(table.storeId),
    index('purchases_store_refill_idx').on(table.storeId, table.refillDate),
    index('purchases_customer_idx').on(table.customerId),
  ],
);

export const medicines = pgTable(
  'medicines',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    barcode: text('barcode').default('').notNull(),
    minStockQty: integer('min_stock_qty').default(10).notNull(),
    unitPrice: doublePrecision('unit_price').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('medicines_store_id_idx').on(table.storeId),
    index('medicines_store_barcode_idx').on(table.storeId, table.barcode),
  ],
);

export const batches = pgTable(
  'batches',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    medicineId: integer('medicine_id')
      .notNull()
      .references(() => medicines.id, { onDelete: 'cascade' }),
    batchNumber: text('batch_number').notNull(),
    quantity: integer('quantity').default(0).notNull(),
    expiryDate: text('expiry_date').notNull(), // YYYY-MM-DD
    status: text('status').default('active').notNull(), // 'active' | 'return_to_distributor' | 'returned' | 'discarded'
    returnReason: text('return_reason').default('').notNull(),
    returnedAt: timestamp('returned_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('batches_store_id_idx').on(table.storeId),
    index('batches_medicine_id_idx').on(table.medicineId),
    index('batches_store_expiry_idx').on(table.storeId, table.expiryDate),
  ],
);

export const prescriptionFiles = pgTable(
  'prescription_files',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    dataBase64: text('data_base64').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('prescription_files_store_idx').on(table.storeId)],
);

export const orders = pgTable(
  'orders',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    itemsJson: text('items_json').notNull(),
    notes: text('notes').default('').notNull(),
    status: text('status').default('new').notNull(), // 'new' | 'confirmed' | 'ready' | 'delivered' | 'cancelled'
    prescriptionFileId: integer('prescription_file_id').references(
      () => prescriptionFiles.id,
      { onDelete: 'set null' },
    ),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('orders_store_id_idx').on(table.storeId),
    index('orders_customer_id_idx').on(table.customerId),
    index('orders_store_status_idx').on(table.storeId, table.status),
  ],
);

export const usersRelations = relations(users, ({ one }) => ({
  store: one(stores, {
    fields: [users.uid],
    references: [stores.ownerUid],
  }),
}));

export const storesRelations = relations(stores, ({ one, many }) => ({
  owner: one(users, {
    fields: [stores.ownerUid],
    references: [users.uid],
  }),
  settings: one(storeSettings, {
    fields: [stores.id],
    references: [storeSettings.storeId],
  }),
  customers: many(customers),
  purchases: many(purchases),
  medicines: many(medicines),
  batches: many(batches),
  orders: many(orders),
}));

export const customersRelations = relations(customers, ({ one, many }) => ({
  store: one(stores, {
    fields: [customers.storeId],
    references: [stores.id],
  }),
  purchases: many(purchases),
  orders: many(orders),
}));

export const purchasesRelations = relations(purchases, ({ one }) => ({
  store: one(stores, {
    fields: [purchases.storeId],
    references: [stores.id],
  }),
  customer: one(customers, {
    fields: [purchases.customerId],
    references: [customers.id],
  }),
}));

export const medicinesRelations = relations(medicines, ({ one, many }) => ({
  store: one(stores, {
    fields: [medicines.storeId],
    references: [stores.id],
  }),
  batches: many(batches),
}));

export const batchesRelations = relations(batches, ({ one }) => ({
  store: one(stores, {
    fields: [batches.storeId],
    references: [stores.id],
  }),
  medicine: one(medicines, {
    fields: [batches.medicineId],
    references: [medicines.id],
  }),
}));

export const ordersRelations = relations(orders, ({ one }) => ({
  store: one(stores, {
    fields: [orders.storeId],
    references: [stores.id],
  }),
  customer: one(customers, {
    fields: [orders.customerId],
    references: [customers.id],
  }),
  prescriptionFile: one(prescriptionFiles, {
    fields: [orders.prescriptionFileId],
    references: [prescriptionFiles.id],
  }),
}));
