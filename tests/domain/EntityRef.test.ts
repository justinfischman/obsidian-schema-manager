import { describe, expect, it } from 'vitest';
import { EntityRef } from '../../src/domain/EntityRef';

describe('EntityRef', () => {
	it('compares by value and renders a wiki link', () => {
		const a = new EntityRef('person', 'People/Ada.md', 'Ada');
		expect(a.equals(new EntityRef('person', 'People/Ada.md', 'Ada'))).toBe(true);
		expect(a.equals(new EntityRef('person', 'People/Bob.md', 'Ada'))).toBe(false);
		expect(a.toWikiLink()).toBe('[[Ada]]');
	});
});
