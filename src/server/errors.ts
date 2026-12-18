/** An error caused by the request itself; `handle` returns it with `status` instead of 500. */
export class InputError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}
