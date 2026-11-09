import { describe, expect, it } from 'vitest';
import { LogLineInserter } from '../../src/services/LogLineInserter';
import { RecordingNotifier } from '../fakes/RecordingNotifier';

function setup(hasEditor: boolean, clipboardFails = false) {
	const inserted: string[] = [];
	const copied: string[] = [];
	const notifier = new RecordingNotifier();
	const inserter = new LogLineInserter(
		{
			insertAtCursor: (text) => (hasEditor ? (inserted.push(text), true) : false),
			insertLineAtCursor: (text) => (hasEditor ? (inserted.push(text), true) : false),
			appendToNote: async () => undefined,
		},
		{
			writeText: async (text) => {
				if (clipboardFails) throw new Error('denied');
				copied.push(text);
			},
		},
		notifier,
	);
	return { inserter, inserted, copied, notifier };
}

describe('LogLineInserter', () => {
	it('inserts at the cursor and leaves the clipboard alone', async () => {
		const s = setup(true);
		await s.inserter.insert('- a [logType:: x]');
		expect(s.inserted).toEqual(['- a [logType:: x]']);
		expect(s.copied).toEqual([]);
		expect(s.notifier.infos).toEqual([]);
	});

	it('copies to the clipboard and says so without an editor', async () => {
		const s = setup(false);
		await s.inserter.insert('- a [logType:: x]');
		expect(s.copied).toEqual(['- a [logType:: x]']);
		expect(s.notifier.infos).toEqual(['No active editor. Log line copied to the clipboard.']);
	});

	it('reports an error when the clipboard is unavailable', async () => {
		const s = setup(false, true);
		await s.inserter.insert('x');
		expect(s.notifier.errors).toEqual(['Could not insert or copy the log line.']);
	});
});
