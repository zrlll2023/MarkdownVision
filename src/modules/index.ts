import { moduleRegistry } from './contracts';
import { codeEditorModule } from './extensions/code-editor';

let initialized = false;

/**
 * 模块装配中心（DLC Loader）
 *
 * 在应用启动时统一注册所有拓展模块（DLC）。
 * - 卸载某个 DLC：只需移除对应的 `moduleRegistry.register(...)` 调用即可，默认核心模块零报错。
 * - 新增自定义 DLC：在 `src/modules/extensions/<your-dlc>/` 实现 `ExtensionModule` 契约，并在此处注册。
 */
export function initModules(): void {
  if (initialized) return;
  initialized = true;

  // 注册「代码编辑与阅读拓展模块 (Code Editor DLC)」
  moduleRegistry.register(codeEditorModule);
}

export * from './contracts';
export * from './core-markdown';
