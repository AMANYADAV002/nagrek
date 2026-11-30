export type RelayCall = {
  userId: string;
  callerId: string;
  calleeId: string;
  status: string;
  callerVerified: boolean;
  calleeVerified: boolean;
  /** True when `matches.status` is `live` for this pair. That is the mutually accepted match. */
  matchLive: boolean;
  /** True when `connections.status` is `accepted` for this pair. */
  connectionAccepted?: boolean;
  /** When false, identity verification is not switched on, so it does not block the call. */
  kycRequired?: boolean;
};

/**
 * TURN credentials are issued only to a person on an open call when the pair has a
 * live match or an accepted connection, and both people have a verified KYC record.
 */
export function callMayRelay(call: RelayCall): boolean {
  const participant = call.userId === call.callerId || call.userId === call.calleeId;
  const open = call.status === "ringing" || call.status === "accepted";
  const related = call.matchLive || call.connectionAccepted === true;
  const verified = call.kycRequired === false || (call.callerVerified && call.calleeVerified);
  return participant && open && related && verified && call.callerId !== call.calleeId;
}
