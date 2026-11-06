import { describe, expect, it } from 'vitest';
import { FolderField } from '../../../src/ui/state/FolderField';

const others = [{ name: 'Book', folder: 'Books' }];

describe('FolderField', () => {
	it('accepts a free folder, trimming the input', () => {
		const field = new FolderField('People', others);
		field.set('  Authors ');
		expect(field.value).toBe('Authors');
		expect(field.problem()).toBeUndefined();
	});

	it.each(['', '../x', '/abs', 'a//b', '.schema-manager/x'])('rejects unsafe folder %j', (value) => {
		const field = new FolderField(value, others);
		expect(field.problem()).toMatch(/^The folder /);
	});

	it('rejects a folder that overlaps another type', () => {
		expect(new FolderField('Books/Old', others).problem()).toContain('overlaps the folder of Book');
		expect(new FolderField('books', others).problem()).toContain('overlaps');
	});

	it('allows a name placeholder in a later segment', () => {
		expect(new FolderField('Series/{name}', others).problem()).toBeUndefined();
	});
});
