import { Setting } from 'obsidian';
import type { TemplateEngine } from '../../settings';
import type { SettingsAccess, SettingsSection } from './SettingsSection';

const ENGINES: Readonly<Record<TemplateEngine, string>> = {
	auto: 'Use Templater when it is enabled',
	templater: 'Always use Templater',
	builtin: 'Always use the built-in engine',
};

export class TemplatesSection implements SettingsSection {
	constructor(private readonly settings: SettingsAccess) {}

	render(container: HTMLElement): void {
		const current = this.settings.get();
		new Setting(container).setName('Templates').setHeading();
		new Setting(container)
			.setName('Template engine')
			.addDropdown((dropdown) =>
				dropdown
					.addOptions(ENGINES)
					.setValue(current.templateEngine)
					.onChange((value) => this.settings.update({ templateEngine: value as TemplateEngine })),
			);
		new Setting(container)
			.setName('Update templates when a schema changes')
			.addToggle((toggle) =>
				toggle.setValue(current.syncTemplatesOnChange).onChange((value) => this.settings.update({ syncTemplatesOnChange: value })),
			);
	}
}
