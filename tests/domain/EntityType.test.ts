import { describe, expect, it } from 'vitest';
import { EntityType } from '../../src/domain/EntityType';
import { Schema } from '../../src/domain/Schema';

function make(folder: string): EntityType {
	return new EntityType({ id: 'person', name: 'Person', folder, schema: new Schema(1, []) });
}

describe('EntityType.folderFor', () => {
	it('returns the plain folder when there is no placeholder', () => {
		expect(make('People').folderFor('Ada')).toBe('People');
	});

	it('substitutes the placeholder with the sanitised, trimmed name', () => {
		expect(make('People/{name}').folderFor('  Ada: "L"/B?  ')).toBe('People/Ada- -L--B-');
	});

	it('throws on empty or blank name', () => {
		expect(() => make('People/{name}').folderFor('   ')).toThrow();
	});
});

describe('EntityType.owns', () => {
	it('matches on frontmatter entity type', () => {
		expect(make('People').owns('Elsewhere/a.md', { entityType: 'person' })).toBe(true);
		expect(make('People').owns('Elsewhere/a.md', { kind: 'person' }, 'kind')).toBe(true);
		expect(make('People').owns('Elsewhere/a.md', { entityType: 'other' })).toBe(false);
	});

	it('matches on folder, including sub-folders, not siblings', () => {
		const t = make('People');
		expect(t.owns('People/a.md', {})).toBe(true);
		expect(t.owns('People/Sub/a.md', {})).toBe(true);
		expect(t.owns('PeopleX/a.md', {})).toBe(false);
	});

	it('uses the folder prefix before a placeholder', () => {
		expect(make('People/{name}').owns('People/Ada/Ada.md', {})).toBe(true);
		expect(make('People/{name}').owns('Other/a.md', {})).toBe(false);
	});
});
