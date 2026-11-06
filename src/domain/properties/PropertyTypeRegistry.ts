import type { PropertyType } from './PropertyType';

export class UnknownPropertyTypeError extends Error {
	constructor(readonly typeId: string) {
		super(`Unknown property type "${typeId}"`);
		this.name = 'UnknownPropertyTypeError';
	}
}

export class PropertyTypeRegistry {
	private readonly types = new Map<string, PropertyType>();

	register(type: PropertyType): void {
		if (this.types.has(type.id)) {
			throw new Error(`Property type "${type.id}" is already registered`);
		}
		this.types.set(type.id, type);
	}

	has(id: string): boolean {
		return this.types.has(id);
	}

	get(id: string): PropertyType {
		const type = this.types.get(id);
		if (!type) throw new UnknownPropertyTypeError(id);
		return type;
	}

	list(): readonly PropertyType[] {
		return [...this.types.values()];
	}
}
