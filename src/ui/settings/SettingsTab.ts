import { PluginSettingTab, type App, type Plugin } from 'obsidian';
import type { SettingsSection } from './SettingsSection';

/** The plugin's settings page. Sections are built fresh on each open so the status stays current. */
export class SettingsTab extends PluginSettingTab {
	constructor(
		app: App,
		plugin: Plugin,
		private readonly sections: () => readonly SettingsSection[],
	) {
		super(app, plugin);
	}

	display(): void {
		this.containerEl.empty();
		for (const section of this.sections()) section.render(this.containerEl);
	}
}
