export type ToastTone = "neutral" | "success" | "warning" | "danger" | "primary";

export interface ToastRecord {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
}
