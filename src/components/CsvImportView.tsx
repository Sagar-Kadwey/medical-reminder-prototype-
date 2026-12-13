// Medical Reminder — Firebase Edition (v2.0.0)
import React, { useState } from 'react';
import { motion } from 'motion/react';
import { FileSpreadsheet, Package, Upload, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CsvImportModal } from './CsvImportModal';

export const CsvImportView: React.FC = () => {
  const { t } = useAuth();
  const [modalMode, setModalMode] = useState<'customers' | 'medicines' | null>(null);

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-900">
          {t.nav.import}
        </h1>
        <p className="text-sm text-zinc-600 mt-0.5">
          Upload a CSV spreadsheet to add customers or medicine batches in bulk without typing each one.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <motion.div
          whileHover={{ y: -2 }}
          transition={{ duration: 0.16 }}
          className="bg-white border border-zinc-200 rounded-2xl p-6 flex flex-col justify-between gap-5 shadow-xs hover:shadow-sm transition-shadow"
        >
          <div className="space-y-3">
            <div className="w-11 h-11 rounded-xl bg-orange-50 text-orange-700 flex items-center justify-center">
              <Users className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-zinc-900">
                Import Customers CSV
              </h2>
              <p className="text-sm text-zinc-600 mt-1 leading-relaxed">
                Bulk-add customer names, mobile numbers, WhatsApp numbers, and reminder consent from a spreadsheet.
              </p>
            </div>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={() => setModalMode('customers')}
            className="min-h-[44px] px-4 py-2.5 bg-orange-700 hover:bg-orange-800 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            <span>Upload Customers CSV</span>
          </motion.button>
        </motion.div>

        <motion.div
          whileHover={{ y: -2 }}
          transition={{ duration: 0.16 }}
          className="bg-white border border-zinc-200 rounded-2xl p-6 flex flex-col justify-between gap-5 shadow-xs hover:shadow-sm transition-shadow"
        >
          <div className="space-y-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Package className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-zinc-900">
                Import Medicine Stock CSV
              </h2>
              <p className="text-sm text-zinc-600 mt-1 leading-relaxed">
                Import medicines along with batch numbers, quantities, expiry dates, and minimum stock levels.
              </p>
            </div>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={() => setModalMode('medicines')}
            className="min-h-[44px] px-4 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
            <span>Upload Stock CSV</span>
          </motion.button>
        </motion.div>
      </div>

      <CsvImportModal
        open={Boolean(modalMode)}
        mode={modalMode || 'customers'}
        onClose={() => setModalMode(null)}
        onSuccess={() => {}}
      />
    </div>
  );
};
