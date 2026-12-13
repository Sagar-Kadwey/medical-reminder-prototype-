// Medical Reminder — Firebase Edition (v2.0.0)
import React, { useEffect, useState } from 'react';
import Papa from 'papaparse';
import { CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import { importCustomersCsv, importMedicinesCsv } from '../lib/firestoreStore';

interface CsvImportModalProps {
  open: boolean;
  mode: 'customers' | 'medicines';
  onClose: () => void;
  onSuccess: () => void;
}

interface ParsedPreviewRow {
  rowIndex: number;
  valid: boolean;
  error?: string;
  raw: Record<string, string>;
  payload: Record<string, unknown>;
}

const CUSTOMER_SAMPLE = `full_name,phone,whatsapp_number,reminder_consent,notes
Ramesh Patel,9820111222,919820111222,true,Monthly diabetes refill
Sneha Gupta,9820333444,919820333444,false,Prefers evening pickup`;

const MEDICINE_SAMPLE = `medicine_name,barcode,min_stock_qty,unit_price,batch_number,quantity,expiry_date
Metformin 500mg SR,8901234500012,25,48,MF-2501A,40,2027-06-30
Paracetamol 650mg,8901234500074,40,32,PC-2502B,85,2027-11-15`;

export const CsvImportModal: React.FC<CsvImportModalProps> = ({
  open,
  mode,
  onClose,
  onSuccess,
}) => {
  const { firebaseUser } = useAuth();
  const [rows, setRows] = useState<ParsedPreviewRow[]>([]);
  const [columnError, setColumnError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{
    importedCount: number;
    duplicateCount: number;
    failedRows: Array<{ row: number; reason: string }>;
  } | null>(null);

  useEffect(() => {
    setRows([]);
    setColumnError(null);
    setResult(null);
  }, [open, mode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const downloadTemplate = () => {
    const content = mode === 'customers' ? CUSTOMER_SAMPLE : MEDICINE_SAMPLE;
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      mode === 'customers'
        ? 'medical_reminder_customers_template.csv'
        : 'medical_reminder_stock_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setColumnError(null);
    setResult(null);

    if (file.size > 2 * 1024 * 1024) {
      setColumnError('CSV file size must be 2 MB or smaller.');
      setRows([]);
      return;
    }

    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, '_'),
      complete: (parsed) => {
        if (parsed.data.length > 500) {
          setColumnError('CSV import is limited to 500 rows per batch. Please split the file.');
          setRows([]);
          return;
        }
        const fields = parsed.meta.fields || [];
        if (mode === 'customers') {
          if (!fields.includes('full_name') || !fields.includes('phone')) {
            setColumnError(
              'CSV must include required columns: full_name, phone (optional: whatsapp_number, reminder_consent, notes).',
            );
            setRows([]);
            return;
          }
          const mapped: ParsedPreviewRow[] = parsed.data.map((r, idx) => {
            const fullName = (r.full_name || '').trim();
            const phone = (r.phone || '').trim();
            const consentStr = (r.reminder_consent || '').trim().toLowerCase();
            const reminderConsent = ['true', '1', 'yes', 'y'].includes(consentStr);
            const valid = fullName.length >= 2 && phone.length >= 6;
            return {
              rowIndex: idx + 1,
              valid,
              error: valid ? undefined : 'Requires valid full_name and phone (min 6 digits)',
              raw: r,
              payload: {
                fullName,
                phone,
                whatsappNumber: (r.whatsapp_number || phone).trim(),
                reminderConsent,
                notes: (r.notes || '').trim(),
              },
            };
          });
          setRows(mapped);
        } else {
          const required = ['medicine_name', 'batch_number', 'quantity', 'expiry_date'];
          const missing = required.filter((col) => !fields.includes(col));
          if (missing.length > 0) {
            setColumnError(
              `CSV is missing required columns: ${missing.join(', ')}. Download the sample template for reference.`,
            );
            setRows([]);
            return;
          }
          const mapped: ParsedPreviewRow[] = parsed.data.map((r, idx) => {
            const medicineName = (r.medicine_name || '').trim();
            const batchNumber = (r.batch_number || '').trim();
            const quantity = Number(r.quantity);
            const expiryDate = (r.expiry_date || '').trim();
            const minStockQty = r.min_stock_qty ? Number(r.min_stock_qty) : 10;
            const unitPrice = r.unit_price ? Number(r.unit_price) : 0;

            let err = '';
            if (medicineName.length < 2) err = 'Invalid medicine_name';
            else if (!batchNumber) err = 'Missing batch_number';
            else if (!Number.isInteger(quantity) || quantity < 0) err = 'Invalid quantity';
            else if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate))
              err = 'expiry_date must be YYYY-MM-DD';

            return {
              rowIndex: idx + 1,
              valid: !err,
              error: err || undefined,
              raw: r,
              payload: {
                medicineName,
                barcode: (r.barcode || '').trim(),
                minStockQty: Number.isFinite(minStockQty) ? minStockQty : 10,
                unitPrice: Number.isFinite(unitPrice) ? unitPrice : 0,
                batchNumber,
                quantity,
                expiryDate,
              },
            };
          });
          setRows(mapped);
        }
      },
      error: (err) => {
        setColumnError(err.message || 'Failed to read CSV file.');
      },
    });
  };

  const handleImport = async () => {
    if (!firebaseUser) return;
    const validPayloads = rows.filter((r) => r.valid).map((r) => r.payload);
    if (validPayloads.length === 0) return;

    setImporting(true);
    setColumnError(null);
    try {
      const res =
        mode === 'customers'
          ? await importCustomersCsv(
              firebaseUser.uid,
              validPayloads as Array<{
                fullName: string;
                phone: string;
                whatsappNumber?: string;
                reminderConsent?: boolean;
                notes?: string;
              }>,
            )
          : await importMedicinesCsv(
              firebaseUser.uid,
              validPayloads as Array<{
                medicineName: string;
                barcode?: string;
                minStockQty?: number;
                unitPrice?: number;
                batchNumber: string;
                quantity: number;
                expiryDate: string;
              }>,
            );
      setResult(res);
      onSuccess();
    } catch (err: unknown) {
      setColumnError(formatFirestoreErrorMessage(err, 'Import failed.'));
    } finally {
      setImporting(false);
    }
  };

  const validCount = rows.filter((r) => r.valid).length;
  const invalidCount = rows.length - validCount;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/45 backdrop-blur-[2px]"
    >
      <div className="bg-white border border-zinc-200 rounded-2xl max-w-3xl w-full p-6 shadow-xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between pb-4 border-b border-zinc-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-700 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h3 id="csv-modal-title" className="font-display text-base font-bold text-zinc-900">
                {mode === 'customers' ? 'Import Customers from CSV' : 'Import Medicine Stock from CSV'}
              </h3>
              <p className="text-xs text-zinc-600">
                Preview records, validate columns, and skip existing duplicates automatically.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close CSV import dialog"
            onClick={onClose}
            className="p-2 text-zinc-600 hover:text-zinc-900 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="py-4 flex-1 overflow-y-auto space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-zinc-50 border border-zinc-200">
            <label
              htmlFor="csv-file-upload"
              className="flex items-center gap-2.5 px-4 py-2.5 bg-white border border-zinc-300 hover:border-orange-700 rounded-xl text-sm font-medium text-zinc-800 cursor-pointer transition-colors"
            >
              <Upload className="w-4 h-4 text-orange-700" aria-hidden="true" />
              <span>Choose CSV File</span>
              <input
                id="csv-file-upload"
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              onClick={downloadTemplate}
              className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:text-zinc-900 bg-white border border-zinc-300 rounded-xl cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Download Sample CSV Template
            </button>
          </div>

          {columnError && (
            <div role="alert" className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
              {columnError}
            </div>
          )}

          {result && (
            <div role="status" className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  Import complete: {result.importedCount} imported · {result.duplicateCount} duplicates skipped · {result.failedRows.length} failed
                </p>
              </div>
            </div>
          )}

          {rows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-700">
                <span>
                  Previewing {rows.length} rows · <strong className="text-emerald-800">{validCount} valid</strong> ·{' '}
                  <strong className={invalidCount > 0 ? 'text-red-700' : 'text-zinc-600'}>
                    {invalidCount} invalid
                  </strong>
                </span>
              </div>
              <div className="border border-zinc-200 rounded-xl overflow-x-auto max-h-64">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-700">
                    <tr>
                      <th className="px-3 py-2 font-medium">#</th>
                      <th className="px-3 py-2 font-medium">
                        {mode === 'customers' ? 'Name' : 'Medicine'}
                      </th>
                      <th className="px-3 py-2 font-medium">
                        {mode === 'customers' ? 'Phone' : 'Batch & Expiry'}
                      </th>
                      <th className="px-3 py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {rows.slice(0, 50).map((r) => (
                      <tr key={r.rowIndex} className={r.valid ? 'bg-white' : 'bg-red-50/40'}>
                        <td className="px-3 py-2 font-mono tabular-nums text-zinc-600">
                          {r.rowIndex}
                        </td>
                        <td className="px-3 py-2 font-medium text-zinc-900">
                          {String(
                            mode === 'customers' ? r.payload.fullName : r.payload.medicineName,
                          ) || '—'}
                        </td>
                        <td className="px-3 py-2 font-mono text-zinc-700">
                          {mode === 'customers'
                            ? String(r.payload.phone || '—')
                            : `${String(r.payload.batchNumber || '—')} · ${String(r.payload.expiryDate || '—')} (${String(r.payload.quantity ?? 0)})`}
                        </td>
                        <td className="px-3 py-2">
                          {r.valid ? (
                            <span className="text-emerald-800 font-semibold">Ready</span>
                          ) : (
                            <span className="text-red-700 font-semibold">{r.error}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="pt-4 border-t border-zinc-100 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 text-sm font-medium text-zinc-800 bg-zinc-100 hover:bg-zinc-200 rounded-xl cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            disabled={importing || validCount === 0}
            onClick={handleImport}
            className="min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-orange-700 hover:bg-orange-800 disabled:opacity-50 rounded-xl cursor-pointer"
          >
            {importing ? 'Importing...' : `Import ${validCount} Valid Rows`}
          </button>
        </div>
      </div>
    </div>
  );
};
