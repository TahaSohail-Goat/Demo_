import { createContext, use } from 'react';

export type ToastTone = 'ok' | 'error';
export const ToastContext = createContext<(text: string, tone?: ToastTone) => void>(() => {});
export const useToast = () => use(ToastContext);
