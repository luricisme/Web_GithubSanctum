// Reading git's own error text (pure). Matched case-insensitively; the real texts on this machine
// are recorded in specs/005-copilot-cli-spike/evidence.md and the patterns fixed after the live push
// proof (research R9, probe P5).

const CREDENTIAL = [
  /terminal prompts disabled/i,
  /could not read (username|password)/i,
  /authentication failed/i,
  /permission denied \(publickey/i,
  /invalid username or (password|token)/i,
  /returned error: 40[13]/i,
  /http (basic: )?access denied/i,
  /requested url returned error: 40[13]/i,
];

export function isCredentialFailure(text: string): boolean {
  return CREDENTIAL.some((pattern) => pattern.test(text));
}

export function isMissingRemoteRef(text: string): boolean {
  return /couldn't find remote ref|could not find remote ref|not our ref|unadvertised object/i.test(
    text,
  );
}
