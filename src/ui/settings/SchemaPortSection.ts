import { Setting } from 'obsidian';
import { NO_MIGRATION_NOTE, type SchemaPortActions } from './SchemaPortFlow';
import type { SettingsSection } from './SettingsSection';

export class SchemaPortSection implements SettingsSection {
	constructor(private readonly actions: SchemaPortActions) {}

	render(container: HTMLElement): void {
		new Setting(container).setName('Import and export').setHeading();
		new Setting(container)
			.setName('Export entity types')
			.setDesc('Copy every entity type and its schema to the clipboard as JSON.')
			.addButton((button) => button.setButtonText('Copy').onClick(() => this.actions.exportToClipboard()));
		new Setting(container)
			.setName('Import entity types')
			.setDesc(`Paste an export to add or overwrite entity types. ${NO_MIGRATION_NOTE}`)
			.addButton((button) => button.setButtonText('Import').onClick(() => this.actions.importFromDialog()));
	}
}
