/** Pause a quiz and point at live help. Same patterns the evolvement pack uses. */
export const CRISIS_RESPONSE =
  'I hear that you may be in distress. I am pausing this step so you can get real help.\n\nPlease contact local emergency services or find resources at https://www.iasp.info/suicidalthoughts/ - you are not alone.'

export function getCrisisResponse(): string {
  return CRISIS_RESPONSE
}

const CRISIS_PATTERNS: RegExp[] = [
  /\b(kill\s+myself|suicide|suicidal|end\s+my\s+life|want\s+to\s+die|self[-\s]?harm)\b/i,
  /\b(hurt\s+myself|cutting\s+myself|overdose\s+on\s+purpose)\b/i,
  /\b(no\s+reason\s+to\s+live|better\s+off\s+dead)\b/i,
  /\b(being\s+abused|domestic\s+violence|they\s+hit\s+me|afraid\s+for\s+my\s+life)\b/i,
  /\b(убью\s+себя|самоубийств|покончить\s+с\s+собой|хочу\s+умереть)\b/i,
  /\b(самоповрежден|режу\s+себя)\b/i,
  /(вб['’ʼ]ю\s+себе|самогубств|покінчити\s+з\s+собою|хочу\s+померти)/i,
  /(самоушкоджен|ріжу\s+себе|немає\s+сенсу\s+жити)/i,
]

export function detectCrisisKeywords(text: string): boolean {
  const normalized = text.trim()
  if (!normalized) return false
  return CRISIS_PATTERNS.some((pattern) => pattern.test(normalized))
}
