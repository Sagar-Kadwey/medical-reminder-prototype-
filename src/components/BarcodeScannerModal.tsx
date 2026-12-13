// Medical Reminder — Firebase Edition (v2.0.0)
import React, { useEffect, useRef, useState } from 'react';
import { Camera, Keyboard, X } from 'lucide-react';
import { BrowserMultiFormatReader } from '@zxing/browser';

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (barcode: string) => void;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  open,
  onClose,
  onDetected,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onCloseRef = useRef(onClose);
  const onDetectedRef = useRef(onDetected);
  const [error, setError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);

  useEffect(() => {
    onCloseRef.current = onClose;
    onDetectedRef.current = onDetected;
  }, [onClose, onDetected]);

  useEffect(() => {
    if (!open) {
      setManualCode('');
      setError(null);
      setCameraActive(false);
      return;
    }

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', handleEsc);

    let stopped = false;
    let controls: { stop: () => void } | null = null;
    const reader = new BrowserMultiFormatReader();

    async function startScan() {
      setError(null);
      setCameraActive(false);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('Camera API is unavailable in this browser. Enter the barcode manually below.');
        return;
      }

      try {
        if (!videoRef.current) return;
        const resultControls = await reader.decodeFromConstraints(
          {
            video: {
              facingMode: { ideal: 'environment' },
            },
          },
          videoRef.current,
          (result) => {
            if (stopped) return;
            if (result) {
              const code = result.getText().trim();
              if (code) {
                stopped = true;
                controls?.stop();
                onDetectedRef.current(code);
                onCloseRef.current();
              }
            }
          },
        );
        controls = resultControls;
        if (!stopped) {
          setCameraActive(true);
        } else {
          resultControls.stop();
        }
      } catch (err: unknown) {
        if (!stopped) {
          const msg =
            err instanceof Error
              ? err.message
              : 'Camera permission denied or no camera detected.';
          setError(`${msg} You can still enter the barcode manually below.`);
        }
      }
    }

    startScan();

    return () => {
      stopped = true;
      controls?.stop();
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  if (!open) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    onDetected(manualCode.trim());
    setManualCode('');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="barcode-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-[2px]"
    >
      <div className="bg-white border border-zinc-200 rounded-2xl max-w-md w-full p-5 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange-50 text-orange-700 flex items-center justify-center">
              <Camera className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h3 id="barcode-modal-title" className="font-display text-base font-bold text-zinc-900">
                Scan Medicine Barcode
              </h3>
              <p className="text-xs text-zinc-600">
                Point your camera at the strip or box barcode
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close barcode scanner"
            onClick={onClose}
            className="p-2 text-zinc-600 hover:text-zinc-900 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="relative rounded-xl overflow-hidden bg-zinc-950 aspect-[4/3] flex items-center justify-center">
          <video
            ref={videoRef}
            aria-label="Live camera viewfinder for medicine barcode scanning"
            className="w-full h-full object-cover"
            playsInline
            muted
          />
          {cameraActive && (
            <div className="absolute inset-6 border-2 border-orange-400/80 rounded-xl pointer-events-none" />
          )}
          {!cameraActive && !error && (
            <p className="absolute text-xs text-zinc-200">Requesting camera permission...</p>
          )}
        </div>

        {error && (
          <div role="alert" className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900">
            {error}
          </div>
        )}

        <form onSubmit={handleManualSubmit} className="mt-4 pt-4 border-t border-zinc-100">
          <label
            htmlFor="manual-barcode-input"
            className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800 mb-1.5"
          >
            <Keyboard className="w-3.5 h-3.5 text-zinc-600" aria-hidden="true" />
            Manual Barcode Fallback
          </label>
          <div className="flex items-center gap-2">
            <input
              id="manual-barcode-input"
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="e.g. 8901234500012"
              className="flex-1 min-h-[42px] px-3 py-2 text-sm font-mono text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
            />
            <button
              type="submit"
              className="min-h-[42px] px-4 py-2 bg-orange-700 hover:bg-orange-800 text-white text-sm font-semibold rounded-xl cursor-pointer whitespace-nowrap"
            >
              Apply Barcode
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
