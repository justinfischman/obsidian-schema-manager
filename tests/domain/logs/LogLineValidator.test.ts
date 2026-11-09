import { describe, expect, it } from 'vitest';
import { LogLineParser } from '../../../src/domain/logs/LogLineParser';
import { LogLineValidator } from '../../../src/domain/logs/LogLineValidator';
import { AARON, BIRTHDAY, EXAMPLE_LINE, expenseType, registry } from './fixtures';

const validator = new LogLineValidator(registry);
const parser = new LogLineParser();

function issues(line: string): string[] {
	return validator.validate(parser.parse(line), expenseType()).issues.map((i) => `${i.key}: ${i.message}`);
}

describe('LogLineValidator', () => {
	it('accepts the example line and returns coerced values', () => {
		const result = validator.validate(parser.parse(EXAMPLE_LINE), expenseType());
		expect(result.issues).toEqual([]);
		expect(result.values).toMatchObject({ cost: 42, people: [AARON], event: BIRTHDAY });
	});

	it('reports a missing required field', () => {
		expect(issues('- [ ] d [logType:: expense]')).toEqual(['cost: cost is required']);
	});

	it('reports unknown and duplicate fields but keeps parsing them', () => {
		const parsed = parser.parse('- [ ] d [logType:: expense] [cost:: 1] [mood:: [[Happy|:)]]] [cost:: 2]');
		expect(parsed.get('mood')?.raw).toBe('[[Happy|:)]]');
		expect(issues('- [ ] d [logType:: expense] [cost:: 1] [mood:: ok] [cost:: 2]')).toEqual([
			'mood: Unknown field "mood"',
			'cost: Field "cost" appears more than once',
		]);
	});

	it('reports wrong types, bad choices and the wrong log type', () => {
		expect(issues('- [ ] d [logType:: expense] [cost:: lots]')).toEqual(['cost: Not a number']);
		expect(issues('- [ ] d [logType:: expense] [cost:: 1] [category:: junk]')).toHaveLength(1);
		expect(issues('- [ ] d [logType:: trip] [cost:: 1]')).toEqual(['logType: Expected log type "expense"']);
		expect(issues('- [ ] d [cost:: 1]')).toEqual(['logType: Expected log type "expense"']);
		expect(issues('- [ ] [logType:: expense] [cost:: 1]')).toEqual(['description: Description is required']);
	});

	it('reports broken links in single and list fields', () => {
		expect(issues('- [ ] d [logType:: expense] [cost:: 1] [event:: Birthday]')).toEqual([
			'event: "Birthday" is not a link like [[path|name]]',
		]);
		expect(issues(`- [ ] d [logType:: expense] [cost:: 1] [people:: ${AARON}, Bob]`)).toEqual([
			'people: "Bob" is not a link like [[path|name]]',
		]);
	});

	it('is tolerant of an unterminated field', () => {
		const parsed = parser.parse('- [ ] d [logType:: expense] [cost:: 1');
		expect(parsed.fields.map((f) => f.key)).toEqual(['logType']);
	});

	it('reads checkbox and list values written by hand', () => {
		const result = validator.validate(
			parser.parse('- [x] d [logType:: expense] [cost:: 2.5] [paid:: yes] [labels:: A, c\\,d]'),
			expenseType(),
		);
		expect(result.issues).toEqual([]);
		expect(result.values).toMatchObject({ cost: 2.5, paid: true, labels: ['a', 'c,d'] });
	});
});
