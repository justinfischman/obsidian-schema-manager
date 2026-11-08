import { PluginSettingTab, requireApiVersion, type App, type Plugin, type SettingDefinitionItem } from 'obsidian';
import { SettingsDefinitions, type SettingsSectionEntry } from './SettingsDefinitions';

/** The plugin's settings page. Sections are built fresh on each open so the status stays current. */
export class SettingsTab extends PluginSettingTab {
	private readonly definitions: SettingsDefinitions;

	constructor(
		app: App,
		plugin: Plugin,
		entries: () => readonly SettingsSectionEntry[],
	) {
		super(app, plugin);
		this.definitions = new SettingsDefinitions(entries);
	}

	/** Used by Obsidian 1.13+, which also indexes it for settings search. */
	getSettingDefinitions(): SettingDefinitionItem[] {
		return this.definitions.build();
	}

	/** Fallback for Obsidian before 1.13, which never calls getSettingDefinitions. */
	display(): void {
		this.renderLegacy();
	}

	/** Redraws the page after a change that affects other sections. */
	refresh(): void {
		if (requireApiVersion('1.13.0')) this.update();
		else this.renderLegacy();
	}

	private renderLegacy(): void {
		this.containerEl.empty();
		this.definitions.renderAll(this.containerEl);
	}
}
