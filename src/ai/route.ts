// Every call pins one route (on the device, or the cloud after consent). Firebase AI Logic reports where each answer
// actually came from (the response's inferenceSource); an answer from a route the call did not allow is refused, so a
// line can never be recorded as "on this device" when it was not, or reach the cloud without consent unnoticed.
export type Route = 'on_device' | 'in_cloud';

export class RouteError extends Error {
  constructor(readonly allowed: Route, readonly got: string) {
    super(`the answer came from ${got}, but this call allowed only ${allowed}`);
    this.name = 'RouteError';
  }
}

/** The route the SDK reported, checked against the one the call allowed. A missing report is taken as the allowed
 *  route, since a pinned mode cannot answer from the other. */
export function checkedSource(allowed: Route, reported: unknown): Route {
  const got = reported == null ? allowed : String(reported);
  if (got !== allowed) throw new RouteError(allowed, got);
  return allowed;
}
