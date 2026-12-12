// Anyone can write any From: line. It counts as the sender only when our own mail
// server checked it (DKIM or SPF passing for that domain) and said so in the
// Authentication-Results header it adds on top. Headers further down could have
// been written by the sender, so they never count.

/**
 * `headers` are the Authentication-Results values, top first. Only the top one, and
 * only if our server wrote it.
 */
export function senderVerified(
  headers: readonly string[],
  authservId: string,
  fromDomain: string,
): boolean {
  const top = headers[0];
  if (top === undefined) return false;
  const [server, ...results] = top.split(';').map((part) => part.trim());
  if (server?.split(/\s+/)[0]?.toLowerCase() !== authservId.toLowerCase()) return false;
  const domain = fromDomain.toLowerCase();
  return results.some((result) => {
    const dkim = /^dkim=pass\b.*\bheader\.d=([^\s;]+)/i.exec(result);
    if (dkim?.[1] !== undefined) return dkim[1].toLowerCase() === domain;
    const spf = /^spf=pass\b.*\bsmtp\.mailfrom=(?:[^\s@;]+@)?([^\s;]+)/i.exec(result);
    return spf?.[1]?.toLowerCase() === domain;
  });
}
