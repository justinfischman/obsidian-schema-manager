import { Setting } from 'obsidian';
import { inlineTriggerProblem } from '../../settings';
import type { SettingsAccess, SettingsSection } from './SettingsSection';

const TRIGGER_HELP =
	'Typing this, a type, a colon and a name starts creating an entity, for example @@book:Dune. 2 to 4 characters, no spaces, and none of [, ] or :.';

export class KeyboardSection implements SettingsSection {
	constructor(private readonly settings: SettingsAccess) {}

	render(container: HTMLElement): void {
		new Setting(container).setName('Keyboard entry').setHeading();
		const setting = new Setting(container).setName('Inline trigger').setDesc(TRIGGER_HELP);
		const reason = setting.descEl.createDiv({ cls: 'mod-warning' });
		setting.addText((text) =>
			text
				.setPlaceholder('@@')
				.setValue(this.settings.get().inlineTrigger)
				.onChange(async (value) => {
					const problem = inlineTriggerProblem(value);
					reason.setText(problem === null ? '' : `Not saved. ${problem}`);
					if (problem === null) await this.settings.update({ inlineTrigger: value });
				}),
		);
		new Setting(container)
			.setName('Quick create')
			.setDesc('Bind a hotkey to the quick create entity command, then type book:dune and press enter.');
	}
}
