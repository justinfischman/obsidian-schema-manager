import { CheckboxPropertyType } from './CheckboxPropertyType';
import { DatePropertyType } from './DatePropertyType';
import { DateTimePropertyType } from './DateTimePropertyType';
import { EntityReferencePropertyType } from './EntityReferencePropertyType';
import { LongTextPropertyType } from './LongTextPropertyType';
import { MultiSelectPropertyType } from './MultiSelectPropertyType';
import { NumberPropertyType } from './NumberPropertyType';
import { PropertyTypeRegistry } from './PropertyTypeRegistry';
import { SelectPropertyType } from './SelectPropertyType';
import { TextPropertyType } from './TextPropertyType';
import { UrlPropertyType } from './UrlPropertyType';

/** A registry holding every built-in property type. */
export function createDefaultPropertyTypes(): PropertyTypeRegistry {
	const registry = new PropertyTypeRegistry();
	registry.register(new TextPropertyType());
	registry.register(new LongTextPropertyType());
	registry.register(new NumberPropertyType());
	registry.register(new CheckboxPropertyType());
	registry.register(new DatePropertyType());
	registry.register(new DateTimePropertyType());
	registry.register(new SelectPropertyType());
	registry.register(new MultiSelectPropertyType());
	registry.register(new UrlPropertyType());
	registry.register(new EntityReferencePropertyType());
	return registry;
}
