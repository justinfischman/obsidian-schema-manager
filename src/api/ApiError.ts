/** Thrown when the API is asked about an entity type, log type or entity that does not exist, or for an invalid line. */
export class ApiError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'ApiError';
	}
}
