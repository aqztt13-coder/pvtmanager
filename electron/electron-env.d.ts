declare module 'electron' {
  export interface OpenDialogReturnValue {
    canceled: boolean;
    filePaths: string[];
  }

  export interface SaveDialogReturnValue {
    canceled: boolean;
    filePath?: string;
  }

  export interface PrintToPDFOptions {
    landscape?: boolean;
    displayHeaderFooter?: boolean;
    printBackground?: boolean;
    pageSize?: 'A4' | 'Letter' | string;
    margins?: {
      top?: number;
      bottom?: number;
      left?: number;
      right?: number;
    };
  }

  export class WebContents {
    printToPDF(options?: PrintToPDFOptions): Promise<Buffer>;
    print(options?: Record<string, unknown>, callback?: (success: boolean, failureReason: string) => void): void;
  }

  export class BrowserWindow {
    constructor(options?: Record<string, unknown>);
    readonly webContents: WebContents;
    setMenuBarVisibility(visible: boolean): void;
    loadURL(url: string): Promise<void>;
    loadFile(filePath: string): Promise<void>;
    on(event: string, listener: (...args: unknown[]) => void): this;
    close(): void;
    destroy(): void;
    isDestroyed(): boolean;
    static getAllWindows(): BrowserWindow[];
  }

  export interface IpcMain {
    handle(channel: string, listener: (event: unknown, ...args: any[]) => unknown): void;
  }

  export const ipcMain: IpcMain;

  export const app: {
    whenReady(): Promise<void>;
    getPath(name: string): string;
    on(event: string, listener: (...args: unknown[]) => void): void;
    quit(): void;
  };

  export const dialog: {
    showOpenDialog(
      window: BrowserWindow,
      options: Record<string, unknown>
    ): Promise<OpenDialogReturnValue>;
    showSaveDialog(
      window: BrowserWindow,
      options: Record<string, unknown>
    ): Promise<SaveDialogReturnValue>;
  };

  export const contextBridge: {
    exposeInMainWorld(apiKey: string, api: unknown): void;
  };

  export const ipcRenderer: {
    invoke(channel: string, ...args: unknown[]): Promise<unknown>;
  };
}
