import { Setting } from 'obsidian';
import { DEFAULT_SETTINGS } from '../../settings';
import type { SettingsAccess, SettingsSection } from './SettingsSection';

export interface AdvancedDeps {
	readonly settings: SettingsAccess;
	readonly confirm: (message: string) => Promise<boolean>;
	/** Called after a reset so the page shows the new values. */
	readonly refresh: () => void;
}

export class AdvancedSection implements SettingsSection {
	constructor(private readonly deps: AdvancedDeps) {}

	render(container: HTMLElement): void {
		new Setting(container).setName('Advanced').setHeading();
		new Setting(container)
			.setName('Reset settings to defaults')
			.setDesc('Restores every option on this page. Entity types, schemas and notes are not touched.')
			.addButton((button) =>
				button
					.setButtonText('Reset')
					.setWarning()
					.onClick(async () => {
						if (!(await this.deps.confirm('Reset all Schema Manager settings to their defaults?'))) return;
						await this.deps.settings.update({ ...DEFAULT_SETTINGS });
						this.deps.refresh();
					}),
			);
	}
}
