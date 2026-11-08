import type { PropertyDefinition } from '../domain/PropertyDefinition';
import { LOG_DATE_KEY, LOG_TYPE_KEY, type LogType } from '../domain/logs/LogType';

export interface LogQuery {
	readonly label: string;
	/** Dataview query text, without a code fence. */
	readonly query: string;
}

const ENTITY_REFERENCE_TYPE_ID = 'entityReference';
const PERSON_NAMES: readonly string[] = ['people', 'person'];
const PLAIN_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
const PLACEHOLDER_AMOUNT = 100;

/**
 * Builds ready-to-paste Dataview queries for a log type.
 *
 * UNVERIFIED: the Dataview forms below (list items through `FLATTEN file.lists AS L`, inline
 * fields read as `L.key`, grouping on a combined key) are not confirmed against a real vault.
 * Phase 9 verifies them; adjust the text here if Dataview rejects a form.
 */
export class LogQueryBuilder {
	build(type: LogType): readonly LogQuery[] {
		const queries: LogQuery[] = [{ label: `All ${type.name} lines`, query: this.all(type) }];
		const person = personField(type);
		const amount = amountField(type);
		if (person !== undefined) {
			const label = amount === undefined ? 'List by person per month' : 'Sum by person per month';
			queries.push({ label: `${type.name}: ${label}`, query: this.byPersonPerMonth(type, person, amount) });
		}
		if (amount !== undefined) {
			queries.push({
				label: `${type.name}: ${amount.label} over an amount (edit ${PLACEHOLDER_AMOUNT})`,
				query: this.overAmount(type, amount),
			});
		}
		return queries;
	}

	private all(type: LogType): string {
		const columns = type.schema.properties.map((p) => `${ref(p.key)} AS ${quote(p.label)}`);
		return [
			`TABLE WITHOUT ID ${['L.text AS "Line"', ...columns, 'file.link AS "Note"'].join(', ')}`,
			...this.source(type),
		].join('\n');
	}

	private byPersonPerMonth(type: LogType, person: PropertyDefinition, amount: PropertyDefinition | undefined): string {
		const dateKey = type.dateKey ?? LOG_DATE_KEY;
		const month = `dateformat(default(date(${ref(dateKey)}), file.day), "yyyy-MM")`;
		const head =
			amount === undefined
				? 'LIST WITHOUT ID PersonMonth + ": " + length(rows) + " lines"'
				: `TABLE WITHOUT ID PersonMonth AS "Person and month", sum(rows.${ref(amount.key)}) AS "Total", length(rows) AS "Lines"`;
		return [
			head,
			...this.source(type),
			`FLATTEN ${ref(person.key)} AS Person`,
			`FLATTEN ${month} AS Month`,
			'GROUP BY string(Person) + " | " + Month AS PersonMonth',
		].join('\n');
	}

	private overAmount(type: LogType, amount: PropertyDefinition): string {
		return [
			'TABLE WITHOUT ID L.text AS "Line", ' + `${ref(amount.key)} AS ${quote(amount.label)}, file.link AS "Note"`,
			...this.source(type),
			`WHERE ${ref(amount.key)} > ${PLACEHOLDER_AMOUNT}`,
			`SORT ${ref(amount.key)} DESC`,
		].join('\n');
	}

	private source(type: LogType): string[] {
		return ['FROM ""', 'FLATTEN file.lists AS L', `WHERE ${ref(LOG_TYPE_KEY)} = ${quote(type.id)}`];
	}
}

function ref(key: string): string {
	return PLAIN_KEY.test(key) ? `L.${key}` : `L[${quote(key)}]`;
}

function quote(text: string): string {
	return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function personField(type: LogType): PropertyDefinition | undefined {
	return type.schema.properties.find(
		(p) =>
			p.typeId === ENTITY_REFERENCE_TYPE_ID &&
			(PERSON_NAMES.includes(p.key.toLowerCase()) ||
				PERSON_NAMES.includes((p.options.targetEntityTypeId ?? '').toLowerCase())),
	);
}

/** The field named `cost` when the type has one, otherwise the first number field. */
function amountField(type: LogType): PropertyDefinition | undefined {
	const numbers = type.schema.properties.filter((p) => p.typeId === 'number');
	return numbers.find((p) => p.key.toLowerCase() === 'cost') ?? numbers[0];
}
