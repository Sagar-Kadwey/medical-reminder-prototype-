// Medical Reminder — Firebase Edition (v2.0.0)
import { db } from '../db/index.ts';
import { batches, customers, medicines, orders, purchases } from '../db/schema.ts';
import { addDaysISO, todayISO } from '../utils/date.ts';

export async function seedDemoStoreData(storeId: number) {
  const today = todayISO();

  const insertedCustomers = await db
    .insert(customers)
    .values([
      {
        storeId,
        fullName: 'Rajesh Sharma',
        phone: '9820145678',
        whatsappNumber: '919820145678',
        reminderConsent: true,
        notes: 'Monthly chronic refill customer, prefers evening pickup.',
      },
      {
        storeId,
        fullName: 'Sunita Deshmukh',
        phone: '9820234561',
        whatsappNumber: '919820234561',
        reminderConsent: true,
        notes: 'Prefers WhatsApp notification before delivery.',
      },
      {
        storeId,
        fullName: 'Arvind Kulkarni',
        phone: '9765432109',
        whatsappNumber: '919765432109',
        reminderConsent: true,
        notes: 'Regular thyroid & blood pressure refills.',
      },
      {
        storeId,
        fullName: 'Meena Nair',
        phone: '9819876543',
        whatsappNumber: '919819876543',
        reminderConsent: false,
        notes: 'Walk-in customer, opted out of reminders.',
      },
      {
        storeId,
        fullName: 'Vikram Joshi',
        phone: '9892112233',
        whatsappNumber: '919892112233',
        reminderConsent: true,
        notes: 'Senior citizen discount applicable.',
      },
      {
        storeId,
        fullName: 'Kavita Verma',
        phone: '9920556677',
        whatsappNumber: '919920556677',
        reminderConsent: true,
        notes: 'Prefers morning pickup.',
      },
    ])
    .returning();

  const insertedMedicines = await db
    .insert(medicines)
    .values([
      {
        storeId,
        name: 'Metformin 500mg SR (Strip of 15)',
        barcode: '8901234500012',
        minStockQty: 25,
        unitPrice: 48,
      },
      {
        storeId,
        name: 'Amlodipine 5mg (Strip of 15)',
        barcode: '8901234500029',
        minStockQty: 20,
        unitPrice: 36,
      },
      {
        storeId,
        name: 'Atorvastatin 10mg (Strip of 15)',
        barcode: '8901234500036',
        minStockQty: 20,
        unitPrice: 74,
      },
      {
        storeId,
        name: 'Thyroxine 50mcg (Bottle of 100)',
        barcode: '8901234500043',
        minStockQty: 12,
        unitPrice: 135,
      },
      {
        storeId,
        name: 'Pantoprazole 40mg (Strip of 15)',
        barcode: '8901234500050',
        minStockQty: 30,
        unitPrice: 92,
      },
      {
        storeId,
        name: 'Azithromycin 500mg (Strip of 5)',
        barcode: '8901234500067',
        minStockQty: 15,
        unitPrice: 118,
      },
      {
        storeId,
        name: 'Paracetamol 650mg (Strip of 15)',
        barcode: '8901234500074',
        minStockQty: 40,
        unitPrice: 32,
      },
      {
        storeId,
        name: 'Telmisartan 40mg (Strip of 15)',
        barcode: '8901234500081',
        minStockQty: 18,
        unitPrice: 112,
      },
    ])
    .returning();

  const medByName = new Map(insertedMedicines.map((m) => [m.name, m.id]));

  await db.insert(batches).values([
    {
      storeId,
      medicineId: medByName.get('Metformin 500mg SR (Strip of 15)')!,
      batchNumber: 'MF-2409A',
      quantity: 42,
      expiryDate: addDaysISO(today, 180),
      status: 'active',
    },
    {
      storeId,
      medicineId: medByName.get('Metformin 500mg SR (Strip of 15)')!,
      batchNumber: 'MF-2311X',
      quantity: 8,
      expiryDate: addDaysISO(today, 14),
      status: 'active',
    },
    {
      storeId,
      medicineId: medByName.get('Amlodipine 5mg (Strip of 15)')!,
      batchNumber: 'AM-2408B',
      quantity: 12,
      expiryDate: addDaysISO(today, 95),
      status: 'active',
    },
    {
      storeId,
      medicineId: medByName.get('Atorvastatin 10mg (Strip of 15)')!,
      batchNumber: 'AT-2404C',
      quantity: 14,
      expiryDate: addDaysISO(today, 22),
      status: 'active',
    },
    {
      storeId,
      medicineId: medByName.get('Thyroxine 50mcg (Bottle of 100)')!,
      batchNumber: 'TH-2402D',
      quantity: 6,
      expiryDate: addDaysISO(today, 45),
      status: 'active',
    },
    {
      storeId,
      medicineId: medByName.get('Pantoprazole 40mg (Strip of 15)')!,
      batchNumber: 'PP-2309E',
      quantity: 11,
      expiryDate: addDaysISO(today, -12),
      status: 'active',
    },
    {
      storeId,
      medicineId: medByName.get('Pantoprazole 40mg (Strip of 15)')!,
      batchNumber: 'PP-2410F',
      quantity: 22,
      expiryDate: addDaysISO(today, 210),
      status: 'active',
    },
    {
      storeId,
      medicineId: medByName.get('Azithromycin 500mg (Strip of 5)')!,
      batchNumber: 'AZ-2310G',
      quantity: 10,
      expiryDate: addDaysISO(today, 12),
      status: 'return_to_distributor',
      returnReason: 'Near expiry - distributor credit memo requested',
    },
    {
      storeId,
      medicineId: medByName.get('Azithromycin 500mg (Strip of 5)')!,
      batchNumber: 'AZ-2411H',
      quantity: 19,
      expiryDate: addDaysISO(today, 270),
      status: 'active',
    },
    {
      storeId,
      medicineId: medByName.get('Paracetamol 650mg (Strip of 15)')!,
      batchNumber: 'PC-2412J',
      quantity: 65,
      expiryDate: addDaysISO(today, 320),
      status: 'active',
    },
    {
      storeId,
      medicineId: medByName.get('Telmisartan 40mg (Strip of 15)')!,
      batchNumber: 'TM-2308K',
      quantity: 5,
      expiryDate: addDaysISO(today, -28),
      status: 'returned',
      returnReason: 'Expired stock returned to Medico Distributors',
      returnedAt: new Date(Date.now() - 86400000 * 5),
    },
    {
      storeId,
      medicineId: medByName.get('Telmisartan 40mg (Strip of 15)')!,
      batchNumber: 'TM-2410L',
      quantity: 9,
      expiryDate: addDaysISO(today, 52),
      status: 'active',
    },
  ]);

  const c = insertedCustomers;
  await db.insert(purchases).values([
    {
      storeId,
      customerId: c[0].id,
      medicineName: 'Metformin 500mg SR (Strip of 15)',
      quantity: 2,
      purchaseDate: addDaysISO(today, -32),
      daysOfSupply: 30,
      refillDate: addDaysISO(today, -2), // Overdue by 2 days
      reminderStatus: 'due',
      notes: 'Twice daily after meals',
    },
    {
      storeId,
      customerId: c[1].id,
      medicineName: 'Amlodipine 5mg (Strip of 15)',
      quantity: 2,
      purchaseDate: addDaysISO(today, -27),
      daysOfSupply: 30,
      refillDate: addDaysISO(today, 3), // Due in 3 days
      reminderStatus: 'due',
      notes: '30-day supply',
    },
    {
      storeId,
      customerId: c[2].id,
      medicineName: 'Thyroxine 50mcg (Bottle of 100)',
      quantity: 1,
      purchaseDate: addDaysISO(today, -96),
      daysOfSupply: 100,
      refillDate: addDaysISO(today, 4), // Due in 4 days
      reminderStatus: 'reminded',
      remindedAt: new Date(Date.now() - 86400000),
      notes: 'Bottle of 100 tablets',
    },
    {
      storeId,
      customerId: c[3].id,
      medicineName: 'Atorvastatin 10mg (Strip of 15)',
      quantity: 2,
      purchaseDate: addDaysISO(today, -29),
      daysOfSupply: 30,
      refillDate: addDaysISO(today, 1), // Due tomorrow (no consent)
      reminderStatus: 'due',
      notes: 'Customer prefers in-store reminder only',
    },
    {
      storeId,
      customerId: c[4].id,
      medicineName: 'Telmisartan 40mg (Strip of 15)',
      quantity: 2,
      purchaseDate: addDaysISO(today, -35),
      daysOfSupply: 30,
      refillDate: addDaysISO(today, -5), // Overdue 5 days
      reminderStatus: 'reminded',
      remindedAt: new Date(Date.now() - 86400000 * 2),
      notes: '',
    },
    {
      storeId,
      customerId: c[5].id,
      medicineName: 'Metformin 500mg SR (Strip of 15)',
      quantity: 2,
      purchaseDate: addDaysISO(today, -14),
      daysOfSupply: 30,
      refillDate: addDaysISO(today, 16), // Future
      reminderStatus: 'due',
      notes: '',
    },
    {
      storeId,
      customerId: c[0].id,
      medicineName: 'Atorvastatin 10mg (Strip of 15)',
      quantity: 2,
      purchaseDate: addDaysISO(today, -31),
      daysOfSupply: 30,
      refillDate: addDaysISO(today, -1),
      reminderStatus: 'purchased',
      remindedAt: new Date(Date.now() - 86400000 * 3),
      purchasedAt: new Date(Date.now() - 86400000),
      notes: 'Refill completed',
    },
    {
      storeId,
      customerId: c[1].id,
      medicineName: 'Pantoprazole 40mg (Strip of 15)',
      quantity: 1,
      purchaseDate: addDaysISO(today, -20),
      daysOfSupply: 15,
      refillDate: addDaysISO(today, -5),
      reminderStatus: 'purchased',
      remindedAt: new Date(Date.now() - 86400000 * 6),
      purchasedAt: new Date(Date.now() - 86400000 * 4),
      notes: '',
    },
  ]);

  const daysAgo = (n: number) => new Date(Date.now() - n * 86400000);
  await db.insert(orders).values([
    {
      storeId,
      customerId: c[0].id,
      itemsJson: JSON.stringify([
        { medicineName: 'Metformin 500mg SR (Strip of 15)', quantity: 2 },
        { medicineName: 'Atorvastatin 10mg (Strip of 15)', quantity: 1 },
      ]),
      notes: 'Evening pickup requested',
      status: 'new',
      createdAt: daysAgo(0),
      updatedAt: daysAgo(0),
    },
    {
      storeId,
      customerId: c[1].id,
      itemsJson: JSON.stringify([
        { medicineName: 'Amlodipine 5mg (Strip of 15)', quantity: 2 },
      ]),
      notes: 'Pack separately',
      status: 'confirmed',
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
    {
      storeId,
      customerId: c[4].id,
      itemsJson: JSON.stringify([
        { medicineName: 'Telmisartan 40mg (Strip of 15)', quantity: 2 },
        { medicineName: 'Paracetamol 650mg (Strip of 15)', quantity: 1 },
      ]),
      notes: 'Ready at counter #1',
      status: 'ready',
      createdAt: daysAgo(2),
      updatedAt: daysAgo(1),
    },
    {
      storeId,
      customerId: c[2].id,
      itemsJson: JSON.stringify([
        { medicineName: 'Thyroxine 50mcg (Bottle of 100)', quantity: 1 },
      ]),
      notes: '',
      status: 'delivered',
      createdAt: daysAgo(6),
      updatedAt: daysAgo(5),
    },
    {
      storeId,
      customerId: c[5].id,
      itemsJson: JSON.stringify([
        { medicineName: 'Pantoprazole 40mg (Strip of 15)', quantity: 2 },
      ]),
      notes: '',
      status: 'delivered',
      createdAt: daysAgo(12),
      updatedAt: daysAgo(11),
    },
    {
      storeId,
      customerId: c[0].id,
      itemsJson: JSON.stringify([
        { medicineName: 'Metformin 500mg SR (Strip of 15)', quantity: 2 },
      ]),
      notes: '',
      status: 'delivered',
      createdAt: daysAgo(20),
      updatedAt: daysAgo(19),
    },
    {
      storeId,
      customerId: c[1].id,
      itemsJson: JSON.stringify([
        { medicineName: 'Azithromycin 500mg (Strip of 5)', quantity: 1 },
      ]),
      notes: '',
      status: 'delivered',
      createdAt: daysAgo(27),
      updatedAt: daysAgo(26),
    },
  ]);

  return {
    customers: insertedCustomers.length,
    medicines: insertedMedicines.length,
  };
}
