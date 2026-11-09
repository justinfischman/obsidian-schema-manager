import { beforeEach, describe, expect, it } from 'vitest';
import { LogTypeEditing } from '../../src/commands/LogTypeEditing';
import type { LogType } from '../../src/domain/logs/LogType';
import { EventBus } from '../../src/services/EventBus';
import { LogTypeRegistry } from '../../src/services/LogTypeRegistry';
import { LOG_TYPE_FOLDER, LogTypeStore } from '../../src/services/LogTypeStore';
import type { LogTypeEditorDialog } from '../../src/ui/contracts';
import type { LogTypeDraft } from '../../src/ui/state/LogTypeDraft';
import { expenseType, notesType, registry as propertyTypes } from '../domain/logs/fixtures';
import { InMemoryVault } from '../fakes/InMemoryVault';
import { RecordingNotifier } from '../fakes/RecordingNotifier';

class ScriptedEditor implements LogTypeEditorDialog {
	/** Changes the draft the way a user would, then answers like the modal: the built type or cancel. */
	script: (draft: LogTypeDraft) => boolean = () => false;
	drafts: LogTypeDraft[] = [];

	edit(draft: LogTypeDraft): Promise<LogType | undefined> {
		this.drafts.push(draft);
		if (!this.script(draft)) return Promise.resolve(undefined);
		const result = draft.validate();
		return Promise.resolve(result.ok ? result.type : undefined);
	}
}

describe('LogTypeEditing', () => {
	let vault: InMemoryVault;
	let store: LogTypeStore;
	let registry: LogTypeRegistry;
	let editor: ScriptedEditor;
	let notifier: RecordingNotifier;
	let answer: boolean;
	let editing: LogTypeEditing;

	beforeEach(() => {
		vault = new InMemoryVault();
		store = new LogTypeStore(vault.hiddenStore, propertyTypes);
		registry = new LogTypeRegistry(new EventBus());
		editor = new ScriptedEditor();
		notifier = new RecordingNotifier();
		answer = true;
		let n = 0;
		editing = new LogTypeEditing({ store, registry, editor, notifier, confirm: () => Promise.resolve(answer), newId: () => `f${++n}` });
	});

	it('adds a type: writes the file and registers it', async () => {
		editor.script = (draft) => {
			draft.setId('trip');
			draft.setName('Trip');
			draft.fields.add({ key: 'where', typeId: 'text' });
			return true;
		};
		await editing.create();
		expect(registry.get('trip')?.schema.properties.map((p) => p.key)).toEqual(['where']);
		expect(await vault.hiddenStore.exists(`${LOG_TYPE_FOLDER}/trip.json`)).toBe(true);
		expect(notifier.errors).toEqual([]);
	});

	it('refuses an id another type already uses', async () => {
		registry.set(notesType());
		await store.save(notesType());
		editor.script = (draft) => {
			draft.setId('note');
			draft.setName('Again');
			return true;
		};
		await editing.create();
		expect(registry.get('note')?.name).toBe('Note');
		expect(editor.drafts[0]?.validate()).toMatchObject({ ok: false });
	});

	it('edits a type and keeps id and isTask', async () => {
		registry.set(expenseType());
		await store.save(expenseType());
		editor.script = (draft) => {
			draft.setName('Spending');
			draft.setIsTask(false);
			draft.setId('other');
			return true;
		};
		await editing.edit('expense');
		expect(registry.get('expense')).toMatchObject({ name: 'Spending', isTask: true });
		expect(registry.get('other')).toBeUndefined();
		expect(JSON.parse(await vault.hiddenStore.read(`${LOG_TYPE_FOLDER}/expense.json`))).toMatchObject({ name: 'Spending' });
	});

	it('changes nothing when the editor is cancelled', async () => {
		registry.set(expenseType());
		await editing.edit('expense');
		expect(registry.get('expense')?.name).toBe('Expense');
		expect(notifier.infos).toEqual([]);
	});

	it('deletes after confirmation, removing the file', async () => {
		registry.set(expenseType());
		await store.save(expenseType());
		answer = false;
		await editing.remove('expense');
		expect(registry.get('expense')).toBeDefined();
		answer = true;
		await editing.remove('expense');
		expect(registry.get('expense')).toBeUndefined();
		expect(await vault.hiddenStore.exists(`${LOG_TYPE_FOLDER}/expense.json`)).toBe(false);
	});

	it('does not register a type whose file could not be written', async () => {
		await vault.hiddenStore.write(`${LOG_TYPE_FOLDER}/trip.json`, 'not json');
		editor.script = (draft) => {
			draft.setId('trip');
			draft.setName('Trip');
			return true;
		};
		await editing.create();
		expect(registry.get('trip')).toBeUndefined();
		expect(notifier.errors).toHaveLength(1);
	});
});
