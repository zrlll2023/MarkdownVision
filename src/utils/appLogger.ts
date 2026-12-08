import { appendAppLog } from '../api';

export type LogLevel = 'INFO' | 'WARN' | 'ERROR';

export interface AppLogEntry {
  timestamp: string;
  level: LogLevel;
  source: string;
  message: string;
  detail?: string;
}

const MAX_MEMORY_LOGS = 200;
const memoryLogs: AppLogEntry[] = [];

declare global {
  interface Window {
    __MV_LOGS__?: AppLogEntry[];
  }
}

function serializeDetail(detail: unknown): string | undefined {
  if (detail === undefined || detail === null) return undefined;
  if (typeof detail === 'string') return detail;
  if (detail instanceof Error) {
    return detail.stack || `${detail.name}: ${detail.message}`;
  }
  try {
    return JSON.stringify(detail);
  } catch {
    return String(detail);
  }
}

/**
 * 记录应用诊断日志：
 * - 写入内存环形缓冲（window.__MV_LOGS__）便于调试
 * - 在 Tauri 桌面环境下异步持久化到本地 `logs/markdown-vision.log`
 */
export function logDiagnostic(
  level: LogLevel,
  source: string,
  message: string,
  detail?: unknown
): void {
  const detailStr = serializeDetail(detail);
  const entry: AppLogEntry = {
    timestamp: new Date().toISOString(),
    level,
    source,
    message,
    detail: detailStr,
  };

  memoryLogs.push(entry);
  if (memoryLogs.length > MAX_MEMORY_LOGS) {
    memoryLogs.shift();
  }
  if (typeof window !== 'undefined') {
    window.__MV_LOGS__ = memoryLogs;
  }

  if (level === 'ERROR') {
    console.error(`[MV][${source}] ${message}`, detailStr ?? '');
  } else if (level === 'WARN') {
    console.warn(`[MV][${source}] ${message}`, detailStr ?? '');
  }

  void appendAppLog(level, source, message, detailStr);
}

let globalHooksInstalled = false;

/**
 * 安装全局未捕获异常与未处理 Promise 拒绝日志监听器
 */
export function installGlobalErrorLogging(): void {
  if (globalHooksInstalled || typeof window === 'undefined') return;
  globalHooksInstalled = true;

  window.addEventListener('error', (event) => {
    logDiagnostic(
      'ERROR',
      'window-error',
      event.message || '未捕获的运行时错误',
      {
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
        stack: event.error instanceof Error ? event.error.stack : undefined,
      }
    );
  });

  window.addEventListener('unhandledrejection', (event) => {
    logDiagnostic(
      'ERROR',
      'unhandled-rejection',
      '未处理的异步 Promise 异常',
      event.reason
    );
  });
}
