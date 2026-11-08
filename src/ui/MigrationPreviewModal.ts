import { ButtonComponent, Modal, Setting, type App } from 'obsidian';
import type { SchemaDiff } from '../domain/SchemaDiff';
import type { MigrationPlan } from '../services/migration/types';
import type { MigrationConfirmation, MigrationPreviewDialog } from './contracts';
import { ModalKeyboard } from './ModalKeyboard';
import { describeOperation, isDestructiveOperation } from './state/OperationDescription';

/** What the settings say to do with values of removed properties. */
export type RemovedPolicySetting = 'keep' | 'delete' | 'ask';

/** Per-operation preview of a migration. Use once per `confirm` call. */
export class MigrationPreviewModal extends Modal implements MigrationPreviewDialog {
	private outcome: MigrationConfirmation = { confirmed: false };
	private settle: ((result: MigrationConfirmation) => void) | undefined;

	constructor(
		app: App,
		private readonly policy: RemovedPolicySetting,
	) {
		super(app);
	}

	confirm(plan: MigrationPlan, diff: SchemaDiff): Promise<MigrationConfirmation> {
		this.render(plan, diff);
		return new Promise((resolve) => {
			this.settle = resolve;
			this.open();
		});
	}

	onClose(): void {
		this.contentEl.empty();
		this.settle?.(this.outcome);
	}

	private render(plan: MigrationPlan, diff: SchemaDiff): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl('h3', { text: 'Review schema changes' });
		contentEl.createEl('p', { text: `${plan.notes.length} notes will change.` });
		for (const preview of plan.operations) {
			const block = contentEl.createDiv({ cls: 'schema-manager-preview-op' });
			if (isDestructiveOperation(preview.operation)) block.addClass('is-destructive');
			block.createEl('strong', { text: describeOperation(preview.operation) });
			block.createDiv({ text: `Affected notes: ${preview.affected}` });
			if (preview.conflicts > 0) block.createDiv({ cls: 'schema-manager-preview-conflicts', text: `Conflicts (skipped): ${preview.conflicts}` });
			if (preview.samples.length > 0) {
				const list = block.createEl('ul');
				for (const path of preview.samples) list.createEl('li', { text: path });
			}
		}

		const removes = diff.operations.some((op) => op.kind === 'remove');
		let removedPolicy: 'keep' | 'delete' | undefined = this.policy === 'ask' ? 'keep' : this.policy;
		if (removes && this.policy === 'ask') {
			new Setting(contentEl)
				.setName('Values of removed properties')
				.setDesc('Keep the values in notes, or delete them. The counts above assume the values are deleted.')
				.addDropdown((dropdown) =>
					dropdown
						.addOption('keep', 'Keep values')
						.addOption('delete', 'Delete values')
						.setValue('keep')
						.onChange((value) => {
							removedPolicy = value === 'delete' ? 'delete' : 'keep';
						}),
				);
		}

		const footer = contentEl.createDiv({ cls: 'modal-button-container' });
		const destructive = diff.isDestructive();
		let acknowledged = !destructive;
		const apply = new ButtonComponent(footer).setButtonText('Apply changes').setCta();
		apply.setDisabled(!acknowledged);
		if (destructive) apply.setWarning();
		if (destructive) {
			new Setting(contentEl)
				.setName('Confirm destructive changes')
				.setDesc('Removing or retyping properties can lose data. Undo is available afterwards.')
				.addToggle((toggle) =>
					toggle.setValue(false).onChange((value) => {
						acknowledged = value;
						apply.setDisabled(!acknowledged);
					}),
				);
			contentEl.appendChild(footer);
		}
		apply.onClick(() => {
			this.outcome = removes && removedPolicy ? { confirmed: true, removedPolicy } : { confirmed: true };
			this.close();
		});
		new ButtonComponent(footer).setButtonText('Cancel').onClick(() => this.close());
		new ModalKeyboard(contentEl).hint(
			destructive
				? 'Press Tab to reach the confirmation switch, then Space to turn it on and Enter on Apply changes. Esc cancels.'
				: 'Press Tab to move between buttons and Enter to apply. Esc cancels.',
		);
		if (destructive) contentEl.querySelector<HTMLElement>('.checkbox-container')?.focus();
		else apply.buttonEl.focus();
	}
}
