import { Setting } from 'obsidian';
import type { RemovedPropertyPolicy } from '../../settings';
import type { SettingsAccess, SettingsSection } from './SettingsSection';

const POLICIES: Readonly<Record<RemovedPropertyPolicy, string>> = {
	ask: 'Ask each time',
	keep: 'Keep the values in notes',
	delete: 'Delete the values from notes',
};

export class SchemaChangesSection implements SettingsSection {
	constructor(private readonly settings: SettingsAccess) {}

	render(container: HTMLElement): void {
		const current = this.settings.get();
		new Setting(container).setName('Schema changes').setHeading();
		new Setting(container)
			.setName('Removed properties')
			.setDesc('What happens to a property’s values in existing notes when you remove it from a schema.')
			.addDropdown((dropdown) =>
				dropdown
					.addOptions(POLICIES)
					.setValue(current.removedPropertyPolicy)
					.onChange((value) => this.settings.update({ removedPropertyPolicy: value as RemovedPropertyPolicy })),
			);
		new Setting(container)
			.setName('Back up notes before migrating')
			.setDesc('Copy each note to the plugin’s hidden storage before it is changed.')
			.addToggle((toggle) =>
				toggle.setValue(current.backupBeforeMigration).onChange((value) => this.settings.update({ backupBeforeMigration: value })),
			);
		new Setting(container)
			.setName('Notes per migration batch')
			.setDesc('A whole number above zero. Smaller batches use less memory.')
			.addText((text) =>
				text
					.setValue(String(current.migrationBatchSize))
					.onChange(async (value) => {
						const size = Number(value);
						if (Number.isInteger(size) && size > 0) await this.settings.update({ migrationBatchSize: size });
					}),
			);
	}
}
