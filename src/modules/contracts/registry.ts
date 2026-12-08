import { useSyncExternalStore } from 'react';
import type React from 'react';
import type { Extension } from '@codemirror/state';
import type { AppSettings } from '../../types';
import type {
  ExtensionEditorHeaderProps,
  ExtensionFileDescriptor,
  ExtensionFileFilter,
  ExtensionModule,
  ExtensionSettingsContribution,
  ExtensionThemeMenuContribution,
  ExtensionViewerProps,
  RegisteredModuleInfo,
} from './types';

type RegistryListener = () => void;

/**
 * MarkdownVision 模块注册中心（Host <-> DLC 调度桥梁）
 *
 * 默认核心模块（core-markdown）通过此注册中心统一发现并调用所有拓展模块（DLC），
 * 无需直接 import 任何具体拓展模块的内部实现。
 */
export class ModuleRegistry {
  private readonly modules = new Map<string, ExtensionModule>();
  private readonly enabledMap = new Map<string, boolean>();
  private readonly listeners = new Set<RegistryListener>();
  private version = 0;

  private emitChange() {
    this.version += 1;
    for (const listener of this.listeners) {
      listener();
    }
  }

  subscribe = (listener: RegistryListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getVersion = (): number => this.version;

  /** 注册一个拓展模块（DLC） */
  register(mod: ExtensionModule): void {
    this.modules.set(mod.id, mod);
    if (!this.enabledMap.has(mod.id)) {
      this.enabledMap.set(mod.id, mod.defaultEnabled ?? true);
    }
    this.emitChange();
  }

  /** 注销一个拓展模块 */
  unregister(moduleId: string): void {
    const mod = this.modules.get(moduleId);
    if (!mod) return;
    if (typeof document !== 'undefined') {
      mod.cleanupRootAttributes?.(document.documentElement);
    }
    this.modules.delete(moduleId);
    this.enabledMap.delete(moduleId);
    this.emitChange();
  }

  /** 启用或禁用指定拓展模块 */
  setEnabled(moduleId: string, enabled: boolean): void {
    if (!this.modules.has(moduleId)) return;
    if (this.enabledMap.get(moduleId) === enabled) return;
    this.enabledMap.set(moduleId, enabled);
    if (!enabled && typeof document !== 'undefined') {
      this.modules.get(moduleId)?.cleanupRootAttributes?.(document.documentElement);
    }
    this.emitChange();
  }

  /** 从持久化设置同步各模块的启用/禁用状态 */
  syncDisabledModules(disabledModuleIds: string[] | undefined): void {
    const disabledSet = new Set(disabledModuleIds ?? []);
    let changed = false;
    for (const [id, mod] of this.modules.entries()) {
      const nextEnabled = !disabledSet.has(id);
      if (this.enabledMap.get(id) !== nextEnabled) {
        this.enabledMap.set(id, nextEnabled);
        if (!nextEnabled && typeof document !== 'undefined') {
          mod.cleanupRootAttributes?.(document.documentElement);
        }
        changed = true;
      }
    }
    if (changed) {
      this.emitChange();
    }
  }

  isEnabled(moduleId: string): boolean {
    return this.modules.has(moduleId) && (this.enabledMap.get(moduleId) ?? false);
  }

  getModule(moduleId: string): ExtensionModule | undefined {
    return this.modules.get(moduleId);
  }

  getAllModules(): RegisteredModuleInfo[] {
    return Array.from(this.modules.values()).map((module) => ({
      module,
      enabled: this.enabledMap.get(module.id) ?? true,
    }));
  }

  getEnabledModules(): ExtensionModule[] {
    return Array.from(this.modules.values()).filter(
      (mod) => this.enabledMap.get(mod.id) ?? true
    );
  }

  /** 询问所有已启用的拓展模块，找到第一个可接管指定文件的模块 */
  matchFile(fileName: string): ExtensionFileDescriptor | null {
    for (const mod of this.getEnabledModules()) {
      if (!mod.matchFile) continue;
      const matched = mod.matchFile(fileName);
      if (matched) {
        return { ...matched, moduleId: mod.id };
      }
    }
    return null;
  }

  /** 汇总所有已启用拓展模块贡献的文件选择器扩展名 */
  getFileFilters(): ExtensionFileFilter[] {
    const filters: ExtensionFileFilter[] = [];
    for (const mod of this.getEnabledModules()) {
      if (mod.getFileFilters) {
        filters.push(...mod.getFileFilters());
      }
    }
    return filters;
  }

  /** 调用文件归属拓展模块，异步加载 CodeMirror 6 编辑器扩展 */
  async loadEditorExtensions(
    fileName: string,
    descriptor: ExtensionFileDescriptor
  ): Promise<Extension[]> {
    const mod = this.modules.get(descriptor.moduleId);
    if (!mod || !this.isEnabled(mod.id) || !mod.loadEditorExtensions) {
      return [];
    }
    return mod.loadEditorExtensions(fileName, descriptor);
  }

  /** 调用文件归属拓展模块，渲染编辑器顶部工具栏 */
  renderEditorHeader(props: ExtensionEditorHeaderProps): React.ReactNode {
    const mod = this.modules.get(props.descriptor.moduleId);
    if (!mod || !this.isEnabled(mod.id) || !mod.renderEditorHeader) {
      return null;
    }
    return mod.renderEditorHeader(props);
  }

  /** 调用文件归属拓展模块，渲染专属文档阅读器 */
  renderDocumentViewer(props: ExtensionViewerProps): React.ReactNode {
    const mod = this.modules.get(props.descriptor.moduleId);
    if (!mod || !this.isEnabled(mod.id) || !mod.renderDocumentViewer) {
      return null;
    }
    return mod.renderDocumentViewer(props);
  }

  /** 收集已启用拓展模块向设置面板贡献的区块 */
  getSettingsContributions(
    placement?: ExtensionSettingsContribution['placement']
  ): Array<ExtensionSettingsContribution & { moduleId: string }> {
    const list: Array<ExtensionSettingsContribution & { moduleId: string }> = [];
    for (const mod of this.getEnabledModules()) {
      for (const item of mod.settingsContributions ?? []) {
        if (!placement || item.placement === placement) {
          list.push({ ...item, moduleId: mod.id });
        }
      }
    }
    return list;
  }

  /** 收集已启用拓展模块向顶部主题下拉菜单贡献的快捷项 */
  getThemeMenuContributions(): Array<
    ExtensionThemeMenuContribution & { moduleId: string }
  > {
    const list: Array<ExtensionThemeMenuContribution & { moduleId: string }> = [];
    for (const mod of this.getEnabledModules()) {
      for (const item of mod.themeMenuContributions ?? []) {
        list.push({ ...item, moduleId: mod.id });
      }
    }
    return list;
  }

  /** 统一同步所有模块的根节点 DOM 属性（启用时应用，禁用时清理） */
  syncRootAttributes(root: HTMLElement, settings: AppSettings): void {
    for (const mod of this.modules.values()) {
      if (this.isEnabled(mod.id)) {
        mod.applyRootAttributes?.(root, settings);
      } else {
        mod.cleanupRootAttributes?.(root);
      }
    }
  }

  /** 收集导出 HTML 时所有已启用拓展模块需要附加到 <html> 的属性 */
  getExportHtmlAttributes(settings: AppSettings): Record<string, string> {
    const attrs: Record<string, string> = {};
    for (const mod of this.getEnabledModules()) {
      if (mod.getExportHtmlAttributes) {
        Object.assign(attrs, mod.getExportHtmlAttributes(settings));
      }
    }
    return attrs;
  }
}

/** 全局模块注册中心单例 */
export const moduleRegistry = new ModuleRegistry();

/** React Hook：在模块注册/启停变化时自动触发组件重渲染 */
export function useModuleRegistry(): ModuleRegistry {
  useSyncExternalStore(moduleRegistry.subscribe, moduleRegistry.getVersion);
  return moduleRegistry;
}
