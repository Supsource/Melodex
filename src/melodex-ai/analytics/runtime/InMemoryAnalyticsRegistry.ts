import type { CustomAnalyticsRegistry, CustomMetricModule } from '../registry/types';

/**
 * In-memory custom analytics module registry.
 */
export class InMemoryAnalyticsRegistry implements CustomAnalyticsRegistry {
  private readonly modules = new Map<string, CustomMetricModule>();

  register(module: CustomMetricModule): void {
    this.modules.set(module.id, module);
  }

  unregister(moduleId: string): void {
    this.modules.delete(moduleId);
  }

  list(): readonly CustomMetricModule[] {
    return [...this.modules.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  has(moduleId: string): boolean {
    return this.modules.has(moduleId);
  }

  get(moduleId: string): CustomMetricModule | undefined {
    return this.modules.get(moduleId);
  }
}
