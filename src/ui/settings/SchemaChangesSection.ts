import { Notice, Setting } from 'obsidian';
import type { RemovedPropertyPolicy } from '../../settings';
import type { SettingsAccess, SettingsSection } from './SettingsSection';

const POLICIES: Readonly<Record<RemovedPropertyPolicy, string>> = {
	ask: 'Ask each time',
	keep: 'Keep the values in notes',
	delete: 'Delete the values from notes',
};

/** Deletes the stored undo records. */
export interface MigrationHistoryActions {
	clear(): Promise<void>;
}

export interface SchemaChangesDeps {
	readonly settings: SettingsAccess;
	readonly history: MigrationHistoryActions;
	readonly confirm: (message: string) => Promise<boolean>;
}

export class SchemaChangesSection implements SettingsSection {
	constructor(private readonly deps: SchemaChangesDeps) {}

	render(container: HTMLElement): void {
		const { settings, history, confirm } = this.deps;
		const current = settings.get();
		new Setting(container).setName('Schema changes').setHeading();
		new Setting(container)
			.setName('Removed properties')
			.setDesc('What happens to a property’s values in existing notes when you remove it from a schema.')
			.addDropdown((dropdown) =>
				dropdown
					.addOptions(POLICIES)
					.setValue(current.removedPropertyPolicy)
					.onChange((value) => settings.update({ removedPropertyPolicy: value as RemovedPropertyPolicy })),
			);
		new Setting(container)
			.setName('Notes per migration batch')
			.setDesc('A whole number above zero. Smaller batches use less memory.')
			.addText((text) =>
				text
					.setValue(String(current.migrationBatchSize))
					.onChange(async (value) => {
						const size = Number(value);
						if (Number.isInteger(size) && size > 0) await settings.update({ migrationBatchSize: size });
					}),
			);
		new Setting(container)
			.setName('Clear migration history')
			.setDesc('Deletes the undo record kept for the last migration. Notes are not changed, but that migration can no longer be undone.')
			.addButton((button) =>
				button
					.setButtonText('Clear')
					.setWarning()
					.onClick(async () => {
						if (!(await confirm('Delete the stored migration history? The last migration can no longer be undone.'))) return;
						await history.clear();
						new Notice('Migration history cleared.');
					}),
			);
	}
}
