import type { Question } from "../constants";

// The built-in question bank, WITH its answer key.
//
// Server-only. Nothing that ships to the browser may import this file: the
// answers would be bundled into the JavaScript every student downloads. The
// client gets questions from the API, stripped by `toPublicQuestion`. A test
// (tests/answer-key-exposure.test.ts) fails if client code imports it.

export const CYBER_QUESTIONS: Question[] = [
  // 1. Art of Defending (Defense in Depth)
  {
    id: '1',
    concept: 'art_of_defending',
    type: 'mcq',
    question: 'You are a junior admin for an online store. It is black Friday and you suspect hackers might try to breach the network. To protect customer data, what is your first step?',
    options: [
      'Enable multiple layers: a firewall, intrusion detection, and encrypted backups.',
      'Deploy just a very expensive, brand new firewall.',
      'Hide the servers under a desk so no one finds them.',
      'Unplug the main server to ensure it cannot be hacked.'
    ],
    correctAnswer: 'Enable multiple layers: a firewall, intrusion detection, and encrypted backups.',
    explanation: 'Defense-in-depth uses multiple layers of security so if one fails, others are still able to protect you.',
    difficulty: 'easy'
  },
  {
    id: '2',
    concept: 'art_of_defending',
    type: 'mcq',
    question: 'You notice a suspicious login attempt on the CEO\'s email account from an unrecognized location. Following the "Art of Defending" principles, what should you do immediately?',
    options: [
      'Trigger an alert, temporarily block the login, and require the CEO to use their physical security key.',
      'Ignore it, the password was probably typed incorrectly.',
      'Email the hacker asking them to stop.',
      'Delete the CEO\'s email account permanently to be safe.'
    ],
    correctAnswer: 'Trigger an alert, temporarily block the login, and require the CEO to use their physical security key.',
    explanation: 'The Art of Defending involves continuous monitoring and proactive measures like Multi-Factor Authentication to prevent incidents.',
    difficulty: 'medium'
  },
  {
    id: '3',
    concept: 'art_of_defending',
    type: 'mcq',
    question: 'Your company just bought a new cloud server. The vendor says it is "unhackable." As an analyst practicing the Art of Defending, how do you handle this?',
    options: [
      'Assume it can be compromised and install anti-malware, setup network monitoring, and isolate sensitive data.',
      'Trust the vendor completely and put all confidential data on it immediately.',
      'Refuse to use the cloud server because all clouds are dangerous.',
      'Only use the server on weekends when hackers are asleep.'
    ],
    correctAnswer: 'Assume it can be compromised and install anti-malware, setup network monitoring, and isolate sensitive data.',
    explanation: 'Relying on a single security claim is risky. You must layer your own controls (Defense-in-Depth).',
    difficulty: 'hard'
  },

  // 2. Confidentiality
  {
    id: '4',
    concept: 'confidentiality',
    type: 'mcq',
    question: 'You are working at a hospital processing patient records. A doctor urgently asks you to email a patient\'s medical file to their personal Gmail. How do you maintain Confidentiality?',
    options: [
      'Send it through the hospital\'s encrypted secure portal and require a password.',
      'Attach it to a regular email but tell them not to share it.',
      'Print it out and leave it on the receptionist\'s desk.',
      'Send it via a text message.'
    ],
    correctAnswer: 'Send it through the hospital\'s encrypted secure portal and require a password.',
    explanation: 'Confidentiality is about hiding sensitive information from unauthorized access, ensuring only the right people can read it.',
    difficulty: 'easy'
  },
  {
    id: '5',
    concept: 'confidentiality',
    type: 'mcq',
    question: 'You are setting up a database for HR containing employee salaries. To protect this data if the server is physically stolen, what must you do?',
    options: [
      'Encrypt the database at rest so the data is unreadable without the decryption key.',
      'Change the database file name to "vacation_photos.zip".',
      'Make sure the server room has a lock on the door.',
      'Make backups of the database every day.'
    ],
    correctAnswer: 'Encrypt the database at rest so the data is unreadable without the decryption key.',
    explanation: 'Encryption protects the privacy of the data even if the physical storage falls into the wrong hands.',
    difficulty: 'medium'
  },
  {
    id: '6',
    concept: 'confidentiality',
    type: 'mcq',
    question: 'You are presenting a highly confidential quarterly earnings report in a glass-walled conference room. People are walking by. How do you protect confidentiality?',
    options: [
      'Apply a privacy screen to the monitor and close the blinds.',
      'Speak very quietly so no one hears you.',
      'Make the font size much smaller.',
      'Lock the conference room door but leave the screens visible.'
    ],
    correctAnswer: 'Apply a privacy screen to the monitor and close the blinds.',
    explanation: 'Visual data breaches are a real threat. Physical controls like blinds and privacy screens protect confidentiality.',
    difficulty: 'hard'
  },

  // 3. Integrity
  {
    id: '7',
    concept: 'integrity',
    type: 'mcq',
    question: 'You manage the payroll system. An employee calls saying their direct deposit routing number was mysteriously changed. Which security concept has been violated?',
    options: [
      'Integrity',
      'Confidentiality',
      'Availability',
      'Defense-in-Depth'
    ],
    correctAnswer: 'Integrity',
    explanation: 'Integrity ensures data hasn\'t been maliciously altered. Unauthorized changes to payroll data tamper with data integrity.',
    difficulty: 'easy'
  },
  {
    id: '8',
    concept: 'integrity',
    type: 'mcq',
    question: 'You are sending a software update to millions of users. How can you prove to their computers that the update hasn\'t been tampered with by a hacker?',
    options: [
      'Sign the update with a cryptographic digital signature (a hash).',
      'Send an email to everyone promising it is safe.',
      'Zip the file with a password.',
      'Send the file over an unencrypted FTP connection.'
    ],
    correctAnswer: 'Sign the update with a cryptographic digital signature (a hash).',
    explanation: 'Digital signatures and hashes act as a tamper-evident seal, verifying that data remains unchanged and accurate.',
    difficulty: 'medium'
  },
  {
    id: '9',
    concept: 'integrity',
    type: 'mcq',
    question: 'A malicious insider tries to quietly alter the logs of a server to hide the fact they downloaded sensitive files. What mechanism ensures Integrity of the logs?',
    options: [
      'Write-once-read-many (WORM) storage and hash-chaining the log entries.',
      'Storing the logs in a hidden folder on the C: drive.',
      'Renaming the log files every 24 hours.',
      'Relying on the Honor System.'
    ],
    correctAnswer: 'Write-once-read-many (WORM) storage and hash-chaining the log entries.',
    explanation: 'WORM storage prevents anyone, even admins, from altering historical records, preserving perfect integrity.',
    difficulty: 'hard'
  },

  // 4. Availability
  {
    id: '10',
    concept: 'availability',
    type: 'mcq',
    question: 'It’s launch day for your new video game. Suddenly, millions of fake requests flood your servers, causing them to crash. Legitimate players cannot log in. What concept failed?',
    options: [
      'Availability',
      'Authentication',
      'Confidentiality',
      'Integrity'
    ],
    correctAnswer: 'Availability',
    explanation: 'Availability means that systems and data are accessible to authorized users. A Denial of Service (DoS) attack makes the system unavailable.',
    difficulty: 'easy'
  },
  {
    id: '11',
    concept: 'availability',
    type: 'mcq',
    question: 'A severe thunderstorm knocks out power to your company\'s primary data center. How do you ensure Availability of your customer-facing website?',
    options: [
      'Failover to a backup server located in a different geographical region.',
      'Wait for the power company to fix the lines.',
      'Post a message on Twitter apologizing for the outage.',
      'Turn off the firewall to let traffic in faster.'
    ],
    correctAnswer: 'Failover to a backup server located in a different geographical region.',
    explanation: 'Redundancy and disaster recovery plans ensure the system remains available even during physical disasters.',
    difficulty: 'medium'
  },
  {
    id: '12',
    concept: 'availability',
    type: 'mcq',
    question: 'Ransomware has encrypted your company\'s main file server. The hackers demand Bitcoin for the decryption key. How do you restore Availability without paying?',
    options: [
      'Wipe the infected servers and restore the data from isolated, offline backups.',
      'Pay the ransom and hope they give you the key.',
      'Try to guess the decryption password.',
      'Abandon the server and start a brand new company.'
    ],
    correctAnswer: 'Wipe the infected servers and restore the data from isolated, offline backups.',
    explanation: 'Having offline, immutable backups guarantees you can recover your data and restore availability without giving in to extortion.',
    difficulty: 'hard'
  },

  // 5. Authentication
  {
    id: '13',
    concept: 'authentication',
    type: 'mcq',
    question: 'You are setting up a secure portal for remote workers. Users keep using weak passwords like "password123". How do you strengthen Authentication?',
    options: [
      'Require them to enter a code sent to their phone in addition to their password.',
      'Make them type the weak password twice to be sure.',
      'Ban passwords completely and let anyone log in.',
      'Ask them nicely to use longer passwords.'
    ],
    correctAnswer: 'Require them to enter a code sent to their phone in addition to their password.',
    explanation: 'Adding Multi-Factor Authentication (MFA) requires "something they have" (a phone) alongside "something they know" (password).',
    difficulty: 'easy'
  },
  {
    id: '14',
    concept: 'authentication',
    type: 'mcq',
    question: 'An employee lost their badge, which they use to tap into the building. A stranger picks it up and tries to enter. How do you enforce Authentication to stop them?',
    options: [
      'Require a PIN code or biometric scan after tapping the badge.',
      'Rely entirely on the badge tap for entry.',
      'Put up a sign saying "Authorized Personnel Only".',
      'Leave the door unlocked so they don\'t need the badge.'
    ],
    correctAnswer: 'Require a PIN code or biometric scan after tapping the badge.',
    explanation: 'Combining "something you have" (a badge) with "something you know" (a PIN) or "are" (biometric scan) creating multi-factor authentication.',
    difficulty: 'medium'
  },
  {
    id: '15',
    concept: 'authentication',
    type: 'mcq',
    question: 'A hacker is trying to impersonate the company\'s database server by returning a fake IP address to client requests. How does the client Authenticate the real server?',
    options: [
      'By verifying the server\'s digital certificate issued by a trusted Certificate Authority (CA).',
      'By asking the server if it is a hacker.',
      'By checking if the server replies quickly enough.',
      'By sending a ping request.'
    ],
    correctAnswer: 'By verifying the server\'s digital certificate issued by a trusted Certificate Authority (CA).',
    explanation: 'Digital certificates verify the identity of servers (Authentication) using cryptography to prevent impersonation.',
    difficulty: 'hard'
  },

  // ---------------------------------------------------------------------
  // Added so each skill has three questions at every level (nine in all).
  // DRAFT: written for curriculum review; check wording and accuracy before
  // relying on these with a class. Standards come from each question's
  // concept (see lib/standards.ts), so none are listed here.
  // ---------------------------------------------------------------------

  // Art of Defending
  {
    id: "16",
    concept: "art_of_defending",
    type: "mcq",
    question: "A classmate gets a text: \"Your school account is locked. Tap this link in 10 minutes or lose your files.\" What is the best first move?",
    options: [
      "Don't tap the link. Report the message to the school's IT help desk.",
      "Tap the link quickly, before the 10 minutes run out.",
      "Reply to the text and ask who sent it.",
      "Forward it to all your friends so they can help you work out whether it is real.",
    ],
    correctAnswer: "Don't tap the link. Report the message to the school's IT help desk.",
    explanation: "Urgent messages with links are a common phishing trick. Stopping, not tapping and reporting it lets the defenders warn everyone else.",
    difficulty: "easy",
  },
  {
    id: "17",
    concept: "art_of_defending",
    type: "mcq",
    question: "Which of these is the best example of defense in depth for a home laptop?",
    options: [
      "A screen lock, automatic updates and antivirus, all turned on.",
      "One very long password and nothing else.",
      "Keeping the laptop in a locked drawer whenever it is not being used.",
      "Buying the most expensive laptop in the store.",
    ],
    correctAnswer: "A screen lock, automatic updates and antivirus, all turned on.",
    explanation: "Defense in depth means several protections working together. If one fails, the others are still in the way.",
    difficulty: "easy",
  },
  {
    id: "18",
    concept: "art_of_defending",
    type: "mcq",
    question: "Your team finds one office computer infected with malware. It is still connected to the network. What should happen first?",
    options: [
      "Disconnect that computer from the network so the malware cannot spread.",
      "Keep using it until the end of the day, then ask someone to look into it.",
      "Delete every file on the shared drive, to be safe.",
      "Turn off the antivirus so it stops showing alerts.",
    ],
    correctAnswer: "Disconnect that computer from the network so the malware cannot spread.",
    explanation: "Containment comes first when responding to an incident. Isolating the machine limits the damage while the team investigates and recovers.",
    difficulty: "medium",
  },
  {
    id: "19",
    concept: "art_of_defending",
    type: "mcq",
    question: "A company has a strong firewall, but an attacker gets in by tricking an employee into sharing a password. What does this show?",
    options: [
      "Technology alone is not enough. Trained people are one of the layers.",
      "Firewalls never work and should be removed.",
      "The employee's computer must have been too old.",
      "Attackers can only be stopped by a faster internet connection.",
    ],
    correctAnswer: "Technology alone is not enough. Trained people are one of the layers.",
    explanation: "Attackers often go around technical controls by targeting people. Security awareness training is one of the layers in a good defense.",
    difficulty: "medium",
  },
  {
    id: "20",
    concept: "art_of_defending",
    type: "mcq",
    question: "After a break-in, the security team learns the attacker spent three weeks inside the network before anyone noticed. Which change would most directly shorten that time?",
    options: [
      "Collect logs in one place and alert on unusual activity.",
      "Make every password in the company two characters longer.",
      "Buy a second firewall of the same model.",
      "Move the servers to a different room.",
    ],
    correctAnswer: "Collect logs in one place and alert on unusual activity.",
    explanation: "Prevention sometimes fails, so defenders also need detection. Central logging and alerts help a team spot an intruder in hours instead of weeks.",
    difficulty: "hard",
  },
  {
    id: "21",
    concept: "art_of_defending",
    type: "mcq",
    question: "A hospital puts its patient-records servers on a separate network segment from the guest Wi-Fi. What is the main defensive benefit?",
    options: [
      "Someone who gets onto the guest Wi-Fi cannot reach the records servers directly.",
      "The guest Wi-Fi becomes faster for visitors, because fewer devices share it.",
      "The patient records no longer need passwords.",
      "The hospital no longer needs to keep backups.",
    ],
    correctAnswer: "Someone who gets onto the guest Wi-Fi cannot reach the records servers directly.",
    explanation: "Network segmentation limits how far an attacker can move. Breaking into one area does not hand over the rest.",
    difficulty: "hard",
  },

  // Confidentiality
  {
    id: "22",
    concept: "confidentiality",
    type: "mcq",
    question: "You are checking your grades on a laptop in a coffee shop. A stranger behind you is reading your screen too. Which security idea is at risk?",
    options: [
      "Confidentiality",
      "Integrity",
      "Availability",
      "Defense in depth",
    ],
    correctAnswer: "Confidentiality",
    explanation: "Confidentiality means only the right people can see information. Someone reading over your shoulder (called shoulder surfing) breaks it.",
    difficulty: "easy",
  },
  {
    id: "23",
    concept: "confidentiality",
    type: "mcq",
    question: "A teacher has a spreadsheet with every student's grades and home address. What should the teacher do so students can see their grades while confidentiality is protected?",
    options: [
      "Send each student only their own information.",
      "Email the full spreadsheet to the whole class.",
      "Pin a printed copy of the spreadsheet to the classroom door.",
      "Put the spreadsheet on a public website with a long web address.",
    ],
    correctAnswer: "Send each student only their own information.",
    explanation: "Confidentiality means people see only what they are meant to see. Sharing everyone's details with the whole class exposes private information.",
    difficulty: "easy",
  },
  {
    id: "24",
    concept: "confidentiality",
    type: "mcq",
    question: "A new intern on the marketing team asks for access to the payroll system \"just in case\". What should the administrator do?",
    options: [
      "Say no, and give access only to what the intern's job needs.",
      "Give full access now so the intern never has to ask again later.",
      "Share an administrator's login with the intern.",
      "Give access, but ask the intern not to look at anything.",
    ],
    correctAnswer: "Say no, and give access only to what the intern's job needs.",
    explanation: "Least privilege means each person gets only the access their job needs. The fewer people who can open private data, the fewer ways it can leak.",
    difficulty: "medium",
  },
  {
    id: "25",
    concept: "confidentiality",
    type: "mcq",
    question: "You need to check your school email on public Wi-Fi at an airport. What best keeps what you send private?",
    options: [
      "Check that the site uses HTTPS, or connect through a VPN first.",
      "Turn the screen brightness down.",
      "Pick the Wi-Fi network with the strongest signal in the terminal.",
      "Type quickly so there is less time to be seen.",
    ],
    correctAnswer: "Check that the site uses HTTPS, or connect through a VPN first.",
    explanation: "HTTPS and VPNs encrypt data while it travels. On shared Wi-Fi, encryption stops other people on the network from reading it.",
    difficulty: "medium",
  },
  {
    id: "26",
    concept: "confidentiality",
    type: "mcq",
    question: "A company is getting rid of old laptops that held customer records. What must happen before the laptops leave the building?",
    options: [
      "Securely wipe the drives, or physically destroy them.",
      "Delete the customer files and then empty the recycle bin.",
      "Peel off the stickers that show the company name.",
      "Rename the folders so they look unimportant.",
    ],
    correctAnswer: "Securely wipe the drives, or physically destroy them.",
    explanation: "Deleting a file usually removes only the pointer to it, and the data can often be recovered. Secure wiping or destroying the drive keeps the records confidential.",
    difficulty: "hard",
  },
  {
    id: "27",
    concept: "confidentiality",
    type: "mcq",
    question: "A researcher wants to share a data set of patient visits with a university. Which step best protects patient confidentiality while keeping the data useful?",
    options: [
      "Remove names and other identifying details before sharing it.",
      "Share everything, and ask the university to promise to keep it secret.",
      "Change the file name to hide what the file contains.",
      "Send the data in two emails instead of one.",
    ],
    correctAnswer: "Remove names and other identifying details before sharing it.",
    explanation: "De-identifying data removes the details that point to a person, so the data can be studied without exposing who it is about.",
    difficulty: "hard",
  },

  // Integrity
  {
    id: "28",
    concept: "integrity",
    type: "mcq",
    question: "You download a homework file, but it was damaged on the way and half the text is scrambled. Which security idea is about data staying correct and complete?",
    options: [
      "Integrity",
      "Confidentiality",
      "Availability",
      "Authentication",
    ],
    correctAnswer: "Integrity",
    explanation: "Integrity means data stays accurate and complete. Data can lose integrity through an attack, and also through an accident such as a damaged download.",
    difficulty: "easy",
  },
  {
    id: "29",
    concept: "integrity",
    type: "mcq",
    question: "Which of these is an integrity problem?",
    options: [
      "Someone without permission changes the prices on a store's website.",
      "A store's website is offline for an hour.",
      "A stranger reads a private message.",
      "A shopper forgets their password.",
    ],
    correctAnswer: "Someone without permission changes the prices on a store's website.",
    explanation: "Integrity is about data staying accurate, and changing only when an authorized person changes it. Changed prices are altered data.",
    difficulty: "easy",
  },
  {
    id: "30",
    concept: "integrity",
    type: "mcq",
    question: "You download a program. The publisher's website lists a checksum (a hash) for the file. Why would you compare it with the hash of the file you downloaded?",
    options: [
      "To confirm the file was not changed or damaged on the way.",
      "To make the download faster next time.",
      "To hide the file from other people who use the same computer.",
      "To find out who else has downloaded it.",
    ],
    correctAnswer: "To confirm the file was not changed or damaged on the way.",
    explanation: "A hash works like a fingerprint for a file. If even a tiny part of the file changes, the hash changes, so a match shows the file is intact.",
    difficulty: "medium",
  },
  {
    id: "31",
    concept: "integrity",
    type: "mcq",
    question: "A bank requires two different employees to approve any transfer over $10,000. How does this protect integrity?",
    options: [
      "One person alone cannot make a false or mistaken change.",
      "It keeps the details of the transfer secret from customers.",
      "It makes the bank's website load faster.",
      "It lets the two employees share one password.",
    ],
    correctAnswer: "One person alone cannot make a false or mistaken change.",
    explanation: "This is called separation of duties. No single person can make a risky change alone, which guards against both fraud and honest mistakes.",
    difficulty: "medium",
  },
  {
    id: "32",
    concept: "integrity",
    type: "mcq",
    question: "A software team wants to be sure nobody secretly changes the company's source code. Which control gives the best record of every change and who made it?",
    options: [
      "Version control with signed commits and required code review.",
      "Keeping one copy of the code on a shared USB drive.",
      "Emailing the code to the whole team every Friday.",
      "Letting everyone edit the live code directly.",
    ],
    correctAnswer: "Version control with signed commits and required code review.",
    explanation: "Version control records every change, signatures show who made it, and review means a second person checks it. Together they make tampering hard to hide.",
    difficulty: "hard",
  },
  {
    id: "33",
    concept: "integrity",
    type: "mcq",
    question: "An attacker intercepts a message between two offices and changes the delivery address inside it. What lets the receiver detect that the message was altered?",
    options: [
      "A digital signature or message authentication code (MAC) on the message.",
      "A longer Wi-Fi password at both offices.",
      "Compressing the message into a zip file.",
      "Marking the message as urgent.",
    ],
    correctAnswer: "A digital signature or message authentication code (MAC) on the message.",
    explanation: "A signature or MAC is calculated from the message and a secret key. If the message is changed on the way, the check fails and the receiver knows.",
    difficulty: "hard",
  },

  // Availability
  {
    id: "34",
    concept: "availability",
    type: "mcq",
    question: "The school's online homework site goes down the night before a deadline, and nobody can reach it. Which security idea is this about?",
    options: [
      "Availability",
      "Confidentiality",
      "Integrity",
      "Authentication",
    ],
    correctAnswer: "Availability",
    explanation: "Availability means systems and data are there when people need them. A site that is down is not available, whatever the cause.",
    difficulty: "easy",
  },
  {
    id: "35",
    concept: "availability",
    type: "mcq",
    question: "Which habit best protects your school project if your laptop breaks?",
    options: [
      "Keeping a backup copy somewhere else, such as cloud storage.",
      "Giving the file a very long name.",
      "Keeping the screen brightness low.",
      "Saving the project only on the laptop's desktop, where it is easy to find.",
    ],
    correctAnswer: "Keeping a backup copy somewhere else, such as cloud storage.",
    explanation: "Backups keep your work available even when a device fails, is lost or is stolen.",
    difficulty: "easy",
  },
  {
    id: "36",
    concept: "availability",
    type: "mcq",
    question: "A clinic's only internet connection fails, and staff cannot reach patient schedules for hours. What would best prevent this next time?",
    options: [
      "A second internet connection from a different provider.",
      "A stronger password on the system that holds the schedules.",
      "Encrypting the patient schedules.",
      "A newer keyboard at every desk.",
    ],
    correctAnswer: "A second internet connection from a different provider.",
    explanation: "Anything a service depends on with no spare is a single point of failure. Redundancy, such as a second connection, keeps the service available.",
    difficulty: "medium",
  },
  {
    id: "37",
    concept: "availability",
    type: "mcq",
    question: "A server room loses power for a few seconds during a storm, and every server shuts off. Which equipment would keep the servers running through short outages?",
    options: [
      "An uninterruptible power supply (UPS).",
      "A faster network switch.",
      "A larger monitor.",
      "A privacy screen.",
    ],
    correctAnswer: "An uninterruptible power supply (UPS).",
    explanation: "A UPS has batteries that take over the moment power drops. It keeps systems available until power returns or a generator starts.",
    difficulty: "medium",
  },
  {
    id: "38",
    concept: "availability",
    type: "mcq",
    question: "A company backs up its data every night but has never tried restoring from the backups. What is the biggest risk?",
    options: [
      "The backups may not work when they are needed.",
      "The backups use slightly more electricity.",
      "The backups make the network a little slower at night.",
      "The backup files take up storage space.",
    ],
    correctAnswer: "The backups may not work when they are needed.",
    explanation: "A backup that has never been tested is only a hope. Regular restore tests prove the data can really be brought back, and how long it takes.",
    difficulty: "hard",
  },
  {
    id: "39",
    concept: "availability",
    type: "mcq",
    question: "An online store expects ten times its normal traffic on a sale day. Which design best keeps the site available?",
    options: [
      "Several servers behind a load balancer, with more added as traffic grows.",
      "One very powerful server with no spare.",
      "Turning off logging to save disk space.",
      "Asking customers to shop at different times.",
    ],
    correctAnswer: "Several servers behind a load balancer, with more added as traffic grows.",
    explanation: "A load balancer spreads visitors across servers, and scaling adds capacity when demand rises, so no single machine becomes a bottleneck or a single point of failure.",
    difficulty: "hard",
  },

  // Authentication
  {
    id: "40",
    concept: "authentication",
    type: "mcq",
    question: "Which of these makes the strongest password?",
    options: [
      "A long passphrase of several unrelated words, used for one account only.",
      "Your pet's name followed by 123.",
      "The word \"password\" with a capital P.",
      "Your birthday.",
    ],
    correctAnswer: "A long passphrase of several unrelated words, used for one account only.",
    explanation: "Length and uniqueness make a password hard to guess. A long passphrase that you do not reuse is much stronger than a short or personal one.",
    difficulty: "easy",
  },
  {
    id: "41",
    concept: "authentication",
    type: "mcq",
    question: "A website asks for your password, then for a code from an app on your phone. What is this called?",
    options: [
      "Multi-factor authentication (MFA)",
      "Encryption",
      "A firewall",
      "A backup",
    ],
    correctAnswer: "Multi-factor authentication (MFA)",
    explanation: "Multi-factor authentication asks for two different kinds of proof, such as something you know (a password) and something you have (your phone).",
    difficulty: "easy",
  },
  {
    id: "42",
    concept: "authentication",
    type: "mcq",
    question: "Someone phones you, says they are from IT, and asks for the six-digit code that was just texted to you. What should you do?",
    options: [
      "Refuse. Nobody genuine needs your code. Then report the call.",
      "Read out the code, since they already know your name and number.",
      "Send the code by text instead of saying it aloud.",
      "Give them only the first three digits.",
    ],
    correctAnswer: "Refuse. Nobody genuine needs your code. Then report the call.",
    explanation: "That code is a second factor that proves it is you. Anyone asking for it is trying to sign in as you.",
    difficulty: "medium",
  },
  {
    id: "43",
    concept: "authentication",
    type: "mcq",
    question: "You use the same password for your email, your games and your school account. One game site is breached. Why is this a problem?",
    options: [
      "Attackers can try the stolen password on your other accounts.",
      "The game site will delete your other accounts.",
      "Your password becomes shorter.",
      "Your computer will run more slowly.",
    ],
    correctAnswer: "Attackers can try the stolen password on your other accounts.",
    explanation: "Reusing a password lets one breach unlock many accounts. A password manager helps you use a different password everywhere.",
    difficulty: "medium",
  },
  {
    id: "44",
    concept: "authentication",
    type: "mcq",
    question: "Which of these combinations is true multi-factor authentication?",
    options: [
      "A password and a fingerprint scan.",
      "A password and a security question.",
      "A PIN and a password.",
      "Two different passwords.",
    ],
    correctAnswer: "A password and a fingerprint scan.",
    explanation: "The factors are something you know, something you have and something you are. A password plus a security question is two things you know, so it is still one factor.",
    difficulty: "hard",
  },
  {
    id: "45",
    concept: "authentication",
    type: "mcq",
    question: "A fake sign-in page copies a bank's site perfectly and even asks for the code texted to you. Which sign-in method resists this kind of phishing best?",
    options: [
      "A hardware security key or passkey, which checks the real site's address.",
      "A longer password.",
      "A code sent by text message.",
      "A security question about your first pet.",
    ],
    correctAnswer: "A hardware security key or passkey, which checks the real site's address.",
    explanation: "Security keys and passkeys are tied to the real website's address. On a fake site they will not work, so there is nothing for the attacker to steal.",
    difficulty: "hard",
  },
];
