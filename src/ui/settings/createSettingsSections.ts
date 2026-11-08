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
import type { SettingsAccess } from './SettingsSection';
import type { SettingsSectionEntry } from './SettingsDefinitions';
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

/** The sections of the settings page, top to bottom, with their search text. */
export function createSettingsSections(deps: SettingsSectionDeps): readonly SettingsSectionEntry[] {
	return [
		{ title: 'Status', keywords: ['Entity types', 'Templater'], section: new StatusSection(deps.status) },
		{ title: 'General', keywords: ['Version', 'Entity type key'], section: new GeneralSection(deps.pluginVersion) },
		{ title: 'Keyboard entry', keywords: ['Inline trigger', 'Quick create'], section: new KeyboardSection(deps.settings) },
		{ title: 'Entity types', keywords: ['Add a create command', 'Edit'], section: new EntityTypesSection(deps.entityTypes, deps.settings) },
		{
			title: 'Schema changes',
			keywords: ['Removed properties', 'Back up notes before migrating', 'Notes per migration batch'],
			section: new SchemaChangesSection(deps.settings),
		},
		{
			title: 'Templates',
			keywords: ['Template engine', 'Update templates when a schema changes'],
			section: new TemplatesSection(deps.settings),
		},
		{ title: 'Bases', keywords: ['Regenerate bases when a schema changes'], section: new BasesSection(deps.settings) },
		{ title: 'Picker and links', keywords: ['Inserted link style'], section: new LinksSection(deps.settings) },
		{ title: 'Import and export', keywords: ['Export entity types', 'Import entity types'], section: new SchemaPortSection(deps.schemaPort) },
		{
			title: 'Automation',
			keywords: ['Allow link actions that change notes', 'Confirm before running'],
			section: new AutomationSection(deps.settings),
		},
		{
			title: 'Advanced',
			keywords: ['Reset settings to defaults'],
			section: new AdvancedSection({ settings: deps.settings, confirm: deps.confirm, refresh: deps.refresh }),
		},
	];
}
