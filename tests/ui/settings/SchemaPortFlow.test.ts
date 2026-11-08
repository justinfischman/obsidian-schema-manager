import { describe, expect, it } from 'vitest';
import { SchemaPortFlow, type SchemaPortDeps } from '../../../src/ui/settings/SchemaPortFlow';
import { RecordingNotifier } from '../../fakes/RecordingNotifier';

function flow(entityTypes: number, logTypes: number): { flow: SchemaPortFlow; copied: string[]; notifier: RecordingNotifier } {
	const copied: string[] = [];
	const notifier = new RecordingNotifier();
	const deps: SchemaPortDeps = {
		porter: { exportAll: () => 'EXPORT', prepare: () => Promise.reject(new Error('unused')), apply: () => Promise.reject(new Error('unused')) },
		entityTypeCount: () => entityTypes,
		logTypeCount: () => logTypes,
		copy: (text) => {
			copied.push(text);
			return Promise.resolve();
		},
		textArea: { prompt: () => Promise.resolve(undefined) },
		confirm: () => Promise.resolve(true),
		notifier,
		exclusive: async (work) => {
			await work();
			return true;
		},
	};
	return { flow: new SchemaPortFlow(deps), copied, notifier };
}

describe('SchemaPortFlow export', () => {
	it('exports when only log types exist', async () => {
		const { flow: f, copied, notifier } = flow(0, 1);
		await f.exportToClipboard();
		expect(copied).toEqual(['EXPORT']);
		expect(notifier.errors).toEqual([]);
	});

	it('exports when only entity types exist', async () => {
		const { flow: f, copied } = flow(2, 0);
		await f.exportToClipboard();
		expect(copied).toEqual(['EXPORT']);
	});

	it('says there is nothing to export when both are empty', async () => {
		const { flow: f, copied, notifier } = flow(0, 0);
		await f.exportToClipboard();
		expect(copied).toEqual([]);
		expect(notifier.infos).toEqual(['No entity types or log types to export']);
	});
});
