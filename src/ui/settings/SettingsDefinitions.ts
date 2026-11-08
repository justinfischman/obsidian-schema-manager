import type { SettingDefinitionItem } from 'obsidian';
import type { SettingsSection } from './SettingsSection';

/** A section with the text Obsidian's settings search matches against. */
export interface SettingsSectionEntry {
	readonly title: string;
	/** Names of the settings inside the section, so a search for one finds the section. */
	readonly keywords: readonly string[];
	readonly section: SettingsSection;
}

/** Describes the settings page to Obsidian 1.13+ so its settings search can find each section. */
export class SettingsDefinitions {
	constructor(private readonly entries: () => readonly SettingsSectionEntry[]) {}

	/** One searchable row per section. The row hosts the section's own controls. */
	build(): SettingDefinitionItem[] {
		return this.entries().map(
			({ title, keywords, section }): SettingDefinitionItem => ({
				name: title,
				aliases: [...keywords],
				render: (setting) => {
					setting.settingEl.empty();
					setting.settingEl.addClass('schema-manager-settings-section');
					section.render(setting.settingEl.createDiv());
				},
			}),
		);
	}

	/** Renders every section in order, for Obsidian versions before 1.13. */
	renderAll(container: HTMLElement): void {
		for (const { section } of this.entries()) section.render(container);
	}
}
