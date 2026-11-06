import { Setting, type ToggleComponent } from 'obsidian';
import type { SettingsAccess, SettingsSection } from './SettingsSection';

export class AutomationSection implements SettingsSection {
	constructor(private readonly settings: SettingsAccess) {}

	render(container: HTMLElement): void {
		let confirmToggle: ToggleComponent | undefined;
		new Setting(container).setName('Automation').setHeading();
		new Setting(container)
			.setName('Allow link actions that change notes')
			.setDesc(
				'Warning: when on, other apps or links can ask the plugin to rename, migrate or create notes. Leave off unless you use automation that needs it.',
			)
			.addToggle((toggle) =>
				toggle.setValue(this.settings.get().allowUriMutations).onChange(async (value) => {
					await this.settings.update({ allowUriMutations: value });
					confirmToggle?.setDisabled(!value);
				}),
			);
		new Setting(container)
			.setName('Confirm before running')
			.setDesc('Ask for confirmation before a link action changes notes. Only applies when those actions are allowed.')
			.addToggle((toggle) => {
				confirmToggle = toggle;
				toggle
					.setValue(this.settings.get().confirmUriMutations)
					.setDisabled(!this.settings.get().allowUriMutations)
					.onChange((value) => this.settings.update({ confirmUriMutations: value }));
			});
		new Setting(container)
			.setName('Always available')
			.setDesc(
				'Link actions that only read, such as showing a schema or picking an entity, are always available. Other plugins can use the public interface exposed on the plugin object.',
			);
	}
}
