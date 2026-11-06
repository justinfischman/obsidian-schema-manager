import { describe, expect, it } from 'vitest';
import { filterFolders } from '../../../src/ui/state/folderSuggestions';

describe('filterFolders', () => {
	const paths = ['Books', 'Archive/Books', 'People', '.hidden-root', 'Notes/.hidden', '/', 'bookshelf'];

	it('hides dot folders and the root', () => {
		expect(filterFolders(paths, '')).toEqual(['Archive/Books', 'Books', 'People', 'bookshelf']);
	});

	it('ranks prefix matches first and ignores case', () => {
		expect(filterFolders(paths, 'book')).toEqual(['Books', 'bookshelf', 'Archive/Books']);
	});

	it('honours the limit', () => {
		expect(filterFolders(paths, '', 2)).toHaveLength(2);
	});
});
