import { Setting } from 'obsidian';
import type { SettingsSection } from './SettingsSection';

export interface StatusSource {
	readonly typeCount: () => number;
	readonly templaterEnabled: () => boolean;
}

export class StatusSection implements SettingsSection {
	constructor(private readonly source: StatusSource) {}

	render(container: HTMLElement): void {
		new Setting(container).setName('Status').setHeading();
		const count = this.source.typeCount();
		new Setting(container)
			.setName('Entity types')
			.setDesc(count === 0 ? 'None yet. Use the command Manage entity types to add one.' : `${count} defined.`);
		new Setting(container)
			.setName('Templater')
			.setDesc(this.source.templaterEnabled() ? 'Enabled and available for templates.' : 'Not enabled. Templates use the built-in engine.');
	}
}
