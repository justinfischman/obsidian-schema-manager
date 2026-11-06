import type { EntityType } from '../domain/EntityType';

/** Renders an entity type's template into note content. */
export interface TemplateEngine {
	render(entityType: EntityType, name: string, template: string): Promise<string>;
}
