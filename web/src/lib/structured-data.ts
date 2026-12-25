const CLOSES_A_SCRIPT = /[<>&\u2028\u2029]/g;

// escaped so that no text in the facts can close the script they sit in
export function structuredData(facts: object): string {
  return JSON.stringify({ "@context": "https://schema.org", ...facts }).replace(
    CLOSES_A_SCRIPT,
    (letter) => `\\u${letter.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}
