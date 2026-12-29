/** Flatten a run's scenarios into claim keys. */
export const claimKeys = (
  /** Claim hashes by scenario and claim title, as a review record stores them. */
  scenarios: ClaimHashes | undefined,
): string[] =>
  Object.entries(scenarios ?? {}).flatMap(([scenario, claims]) =>
    Object.entries(claims).map(([claim, hash]) => claimKey(scenario, claim, hash)),
  )

/** Identify a claim by its titles and its test code's hash, so a changed test never matches. */
export const claimKey = (
  /** Scenario title. */
  scenario: string,
  /** Claim title. */
  claim: string,
  /** Hash of the claim's test code. */
  hash: string,
) => `${scenario}|${claim}|${hash}`

/** Claim hashes by scenario and claim title. */
export type ClaimHashes = Record<string, Record<string, string>>
