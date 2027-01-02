/** The parts of the Liquid Glass script this app calls. */
interface LiquidGlassApi {
  open(sheet: Element | string): Promise<string>;
  close(sheet: Element | string, value?: string): void;
  confirm(options: { title: string; text?: string; action?: string; cancel?: string; danger?: boolean }): Promise<boolean>;
  toast(text: string, options?: { undo?: () => void; action?: string; ms?: number }): () => void;
  act<T>(button: Element, work: () => Promise<T> | T): Promise<T>;
  leave(row: Element): Promise<void>;
  sound: { on: boolean; tick(): void; pop(): void };
}
interface Window {
  LiquidGlass?: LiquidGlassApi;
  applyLook(): void;
}
