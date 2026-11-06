import { Setting } from 'obsidian';
import type { SettingsAccess, SettingsSection } from './SettingsSection';

export class BasesSection implements SettingsSection {
	constructor(private readonly settings: SettingsAccess) {}

	render(container: HTMLElement): void {
		new Setting(container).setName('Bases').setHeading();
		new Setting(container)
			.setName('Regenerate bases when a schema changes')
			.addToggle((toggle) =>
				toggle
					.setValue(this.settings.get().regenerateBasesOnChange)
					.onChange((value) => this.settings.update({ regenerateBasesOnChange: value })),
			);
	}
}
