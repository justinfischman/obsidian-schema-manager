import { AdvancedSection } from './AdvancedSection';
import { AutomationSection } from './AutomationSection';
import { BasesSection } from './BasesSection';
import { EntityTypesSection, type EntityTypesSource } from './EntityTypesSection';
import { GeneralSection } from './GeneralSection';
import { KeyboardSection } from './KeyboardSection';
import { LinksSection } from './LinksSection';
import { SchemaChangesSection } from './SchemaChangesSection';
import type { SchemaPortActions } from './SchemaPortFlow';
import { SchemaPortSection } from './SchemaPortSection';
import type { SettingsAccess, SettingsSection } from './SettingsSection';
import { StatusSection, type StatusSource } from './StatusSection';
import { TemplatesSection } from './TemplatesSection';

export interface SettingsSectionDeps {
	readonly settings: SettingsAccess;
	readonly status: StatusSource;
	readonly entityTypes: EntityTypesSource;
	readonly schemaPort: SchemaPortActions;
	readonly pluginVersion: string;
	readonly confirm: (message: string) => Promise<boolean>;
	/** Redraws the whole settings page. */
	readonly refresh: () => void;
}

/** The sections of the settings page, top to bottom. */
export function createSettingsSections(deps: SettingsSectionDeps): readonly SettingsSection[] {
	return [
		new StatusSection(deps.status),
		new GeneralSection(deps.pluginVersion),
		new KeyboardSection(deps.settings),
		new EntityTypesSection(deps.entityTypes, deps.settings),
		new SchemaChangesSection(deps.settings),
		new TemplatesSection(deps.settings),
		new BasesSection(deps.settings),
		new LinksSection(deps.settings),
		new SchemaPortSection(deps.schemaPort),
		new AutomationSection(deps.settings),
		new AdvancedSection({ settings: deps.settings, confirm: deps.confirm, refresh: deps.refresh }),
	];
}
