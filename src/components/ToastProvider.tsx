import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';

export type ToastVariant = 'success' | 'error';

export interface ToastOptions {
  title?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export interface ShowToastInput extends ToastOptions {
  type: ToastVariant;
  message: string;
}

interface ActiveToast extends ShowToastInput {
  id: number;
}

interface ToastContextValue {
  showToast: (input: ShowToastInput) => void;
  dismissToast: () => void;
  toast: {
    success: (message: string, options?: ToastOptions) => void;
    error: (message: string, options?: ToastOptions) => void;
  };
}

const TOAST_DURATION_MS = 3000;

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeToast, setActiveToast] = useState<ActiveToast | null>(null);
  const timerRef = useRef<number | null>(null);
  const idSeqRef = useRef(0);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const dismissToast = useCallback(() => {
    clearTimer();
    setActiveToast(null);
  }, [clearTimer]);

  const showToast = useCallback(
    (input: ShowToastInput) => {
      const trimmed = input.message.trim();
      if (!trimmed) return;

      // Limpa qualquer timeout anterior para garantir que a nova mensagem fique visível pelos 3s completos
      clearTimer();
      idSeqRef.current += 1;

      setActiveToast({
        ...input,
        message: trimmed,
        id: idSeqRef.current,
      });

      timerRef.current = window.setTimeout(() => {
        setActiveToast(null);
        timerRef.current = null;
      }, TOAST_DURATION_MS);
    },
    [clearTimer]
  );

  useEffect(() => {
    return () => {
      clearTimer();
    };
  }, [clearTimer]);

  const contextValue = useMemo<ToastContextValue>(
    () => ({
      showToast,
      dismissToast,
      toast: {
        success: (message, options) =>
          showToast({ type: 'success', message, ...options }),
        error: (message, options) =>
          showToast({ type: 'error', message, ...options }),
      },
    }),
    [showToast, dismissToast]
  );

  const portalTarget = typeof document !== 'undefined' ? document.body : null;

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      {portalTarget &&
        createPortal(
          <div
            aria-live={activeToast?.type === 'error' ? 'assertive' : 'polite'}
            aria-atomic="true"
            className="no-print fixed bottom-5 left-1/2 -translate-x-1/2 sm:left-auto sm:right-6 sm:translate-x-0 z-[9999] w-[92vw] max-w-md pointer-events-none"
          >
            {activeToast && (
              <div
                key={activeToast.id}
                role={activeToast.type === 'error' ? 'alert' : 'status'}
                className={`pointer-events-auto relative overflow-hidden rounded-lg bg-[#0D1F38] border shadow-2xl px-4 py-3.5 flex items-start gap-3 animate-toast-in ${
                  activeToast.type === 'success'
                    ? 'border-[#10B981] shadow-[0_20px_50px_rgba(2,8,20,0.9),0_0_0_1px_rgba(16,185,129,0.2)]'
                    : 'border-red-500 shadow-[0_20px_50px_rgba(2,8,20,0.9),0_0_0_1px_rgba(239,68,68,0.2)]'
                }`}
              >
                {activeToast.type === 'success' ? (
                  <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                )}

                <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                  {activeToast.title && (
                    <span
                      className={`font-label text-[11px] font-bold uppercase tracking-wider ${
                        activeToast.type === 'success' ? 'text-[#10B981]' : 'text-red-400'
                      }`}
                    >
                      {activeToast.title}
                    </span>
                  )}

                  <p className="font-body text-sm text-[#F8FAFC] leading-snug break-words">
                    {activeToast.message}
                  </p>

                  {activeToast.actionLabel && activeToast.onAction && (
                    <button
                      type="button"
                      onClick={() => {
                        const handler = activeToast.onAction;
                        dismissToast();
                        handler?.();
                      }}
                      className={`self-start mt-0.5 px-3 py-1 rounded-md font-label text-xs font-bold uppercase tracking-wide transition-colors ${
                        activeToast.type === 'success'
                          ? 'bg-[#10B981] text-[#042F2E] hover:bg-[#059669]'
                          : 'bg-red-500/20 border border-red-400/50 text-red-200 hover:bg-red-500/30'
                      }`}
                    >
                      {activeToast.actionLabel}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={dismissToast}
                  aria-label="Fechar notificação"
                  className="p-1 rounded-md text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-white/10 transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>

                {/* Barra de progresso de 3 segundos */}
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[3px] bg-white/10"
                >
                  <div
                    className={`h-full animate-toast-progress ${
                      activeToast.type === 'success' ? 'bg-[#10B981]' : 'bg-red-500'
                    }`}
                  />
                </div>
              </div>
            )}
          </div>,
          portalTarget
        )}
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast deve ser usado dentro de ToastProvider.');
  }
  return ctx;
}
