// What the check does, shown while it runs. The server reports no steps, so these follow the clock, never go back,
// and the last one holds however long the check takes.
const WITH_BID: [number, string][] = [
  [0, "Reading the tender…"],
  [10, "Pulling out the requirements…"],
  [20, "Checking your bid against each one…"],
  [40, "Writing up the results…"],
  [90, "Big tender, still working…"],
];
const TENDER_ONLY: [number, string][] = [
  [0, "Reading the tender…"],
  [10, "Pulling out the requirements…"],
  [30, "Writing up the results…"],
  [90, "Big tender, still working…"],
];

export function loaderMessage(elapsed: number, hasBid: boolean): string {
  const steps = hasBid ? WITH_BID : TENDER_ONLY;
  let text = steps[0][1];
  for (const [from, t] of steps) if (elapsed >= from) text = t;
  return text;
}
