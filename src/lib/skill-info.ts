// What each of the five skills is about, in plain language, for the skill
// guide on the Solo Practice map. This is teaching text, not quiz content: it
// holds no questions or answers, so it is safe to ship to the browser.

export interface SkillInfo {
  /** The one question this skill answers. */
  bigQuestion: string;
  /** Three things a student practises in this skill's missions. */
  practise: string[];
  /** An everyday example of the skill at work. */
  realLife: string;
  /** Words a student will meet, each with a one-line meaning. */
  terms: { term: string; meaning: string }[];
  /** Jobs where this skill is used every day. */
  jobs: string[];
}

export const SKILL_INFO: Record<string, SkillInfo> = {
  art_of_defending: {
    bigQuestion: "How do you stop an attack, and limit the damage if one gets through?",
    practise: [
      "Spot the warning signs of an attack",
      "Stack up layers of protection, so one failure isn't the end",
      "Respond calmly: report it, contain it, recover",
    ],
    realLife:
      "A bank doesn't rely on one lock. It has cameras, guards, alarms and a vault. If one fails, the others still protect the money.",
    terms: [
      { term: "Threat", meaning: "Anything that could cause harm, from a hacker to a power outage." },
      { term: "Defense in depth", meaning: "Several layers of protection working together." },
      { term: "Incident response", meaning: "The plan a team follows when something goes wrong." },
    ],
    jobs: ["Security operations (SOC) analyst", "Incident responder", "Security engineer"],
  },
  confidentiality: {
    bigQuestion: "Who is allowed to see this information?",
    practise: [
      "Decide who really needs access, and who doesn't",
      "Protect private data with encryption",
      "Share sensitive information the safe way",
    ],
    realLife:
      "Your medical records are meant for you and the people treating you. Access rules and encryption keep them private, even if a laptop is lost.",
    terms: [
      { term: "Encryption", meaning: "Scrambling data so only someone with the key can read it." },
      { term: "Least privilege", meaning: "Giving people only the access their job needs." },
      { term: "Personal data", meaning: "Information that identifies a person, like a name with a birth date." },
    ],
    jobs: ["Privacy analyst", "Compliance analyst", "Security administrator"],
  },
  integrity: {
    bigQuestion: "Can you trust that this information hasn't been changed?",
    practise: [
      "Notice when data was changed without permission",
      "Check files with hashes and digital signatures",
      "Keep records that show who changed what",
    ],
    realLife:
      "If someone could quietly turn a $50 bank transfer into $5,000, nobody could trust the bank. Integrity checks make sure a change like that gets noticed.",
    terms: [
      { term: "Hash", meaning: "A digital fingerprint of a file. Change the file and the fingerprint changes." },
      { term: "Digital signature", meaning: "Proof of who sent something, and that it wasn't altered." },
      { term: "Audit log", meaning: "A record of who did what, and when." },
    ],
    jobs: ["Digital forensics analyst", "IT auditor", "Database administrator"],
  },
  availability: {
    bigQuestion: "Will it work when people need it?",
    practise: [
      "Plan for outages, storms and attacks",
      "Use backups and spare systems",
      "Get services running again quickly",
    ],
    realLife:
      "A hospital can't wait for its records system to come back. Backup power, spare servers and tested backups keep care going when something breaks.",
    terms: [
      { term: "Backup", meaning: "A separate copy of your data that you can restore from." },
      { term: "Redundancy", meaning: "A spare that takes over when the main system fails." },
      { term: "DDoS attack", meaning: "A distributed denial-of-service attack: flooding a site with junk traffic from many computers so real users can't get in." },
    ],
    jobs: ["Network administrator", "Systems administrator", "Cloud engineer"],
  },
  authentication: {
    bigQuestion: "Are you really who you say you are?",
    practise: [
      "Build strong sign-ins with passwords, passkeys and MFA",
      "Tell real sign-in requests from fake ones",
      "Check that websites and devices are genuine too",
    ],
    realLife:
      "At an ATM your card alone isn't enough: you also need your PIN. Something you have plus something you know is multi-factor authentication.",
    terms: [
      { term: "MFA", meaning: "Multi-factor authentication: two or more different kinds of proof, like a password plus a code from your phone." },
      { term: "Passkey", meaning: "A sign-in kept on your device that replaces a password." },
      { term: "Certificate", meaning: "A digital ID that helps prove a website or server is the real one." },
    ],
    jobs: ["Identity and access administrator", "Help desk technician", "Security analyst"],
  },
};
