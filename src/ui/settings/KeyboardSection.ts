import { Setting } from 'obsidian';
import { inlineTriggerClash, inlineTriggerProblem, logTriggerProblem } from '../../settings';
import type { SettingsAccess, SettingsSection } from './SettingsSection';

const TRIGGER_HELP =
	'Typing this, a type, a colon and a name starts creating an entity, for example @@book:Dune. 2 to 4 characters, no spaces, and none of [, ] or :.';

const LOG_TRIGGER_HELP =
	'Typing this and a log type opens the Insert log line form, for example !!expense. Text after the type name fills the description. Same rules as the inline trigger, and it cannot match, start or be started by it.';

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
					const problem = inlineTriggerProblem(value) ?? inlineTriggerClash(value, this.settings.get().logTrigger);
					reason.setText(problem === null ? '' : `Not saved. ${problem}`);
					if (problem === null) await this.settings.update({ inlineTrigger: value });
				}),
		);
		const logSetting = new Setting(container).setName('Log trigger').setDesc(LOG_TRIGGER_HELP);
		const logReason = logSetting.descEl.createDiv({ cls: 'mod-warning' });
		logSetting.addText((text) =>
			text
				.setPlaceholder('!!')
				.setValue(this.settings.get().logTrigger)
				.onChange(async (value) => {
					const problem = logTriggerProblem(value, this.settings.get().inlineTrigger);
					logReason.setText(problem === null ? '' : `Not saved. ${problem}`);
					if (problem === null) await this.settings.update({ logTrigger: value });
				}),
		);
		new Setting(container)
			.setName('Quick create')
			.setDesc('Bind a hotkey to the quick create entity command, then type book:dune and press enter.');
	}
}
