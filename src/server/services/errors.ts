/** An expected, user-facing failure (bad state, not found). Actions show `message` as-is. */
export class ServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ServiceError";
  }
}
