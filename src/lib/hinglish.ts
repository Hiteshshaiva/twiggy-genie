/**
 * Hinglish support.
 *
 * Indian users mix Hindi and English freely: "kuch teekha chahiye 300 ke andar,
 * peanut nahi". Rather than duplicating every parser, a request is rewritten
 * into the equivalent English constraint phrasing before parsing, and the reply
 * language is mirrored back so the answer matches how the user wrote.
 */

/** Hinglish terms mapped to the English the constraint parsers already handle. */
const PHRASES: [RegExp, string][] = [
  // Affirmation first, so the order gate recognises a Hinglish yes before the
  // filler rules below strip the "hai" out of "theek hai".
  [
    /\b(?:haan\s*ji|haanji|haan|haa|ha\s*ji|theek\s*hai|thik\s*hai|bilkul|confirm\s*kar\s*do)\b/gi,
    'yes',
  ],
  // Budget: "300 ke andar", "300 tak", "300 se kam", "300 ke under"
  [
    /(\d[\d,]*)\s*(?:rupees?|rs\.?|₹)?\s*(?:ke\s+)?(?:andar|under|tak|se\s+kam|ke\s+neeche)\b/gi,
    'under $1',
  ],
  [/(?:sirf|bas)\s*(?:₹|rs\.?)?\s*(\d[\d,]*)\s*(?:rupees?|rs\.?)?/gi, 'under $1'],
  // Timing: "30 minute me", "20 min mein", "jaldi"
  [/(\d+)\s*(?:minute|minutes|min|mins)\s*(?:me|mein|ke andar|tak)\b/gi, 'in $1 minutes'],
  [/\b(?:jaldi|turant|fatafat)\b/gi, 'quick'],
  // Diet
  [/\b(?:shaakahari|shakahari|veg\s*hi|sirf\s*veg)\b/gi, 'vegetarian'],
  [/\b(?:maans|maas|non\s*veg\s*hi)\b/gi, 'non-veg'],
  // Spice
  [/\b(?:teekha|tikha|tikkha|masaledar|chatpata|jhaal)\b/gi, 'spicy'],
  [/\b(?:halka|kam\s+teekha|kam\s+tikha|mild)\b/gi, 'less spicy'],
  // Exclusions: "peanut nahi", "bina pyaaz", "X mat dena"
  [/\bbina\s+([a-z_]+)/gi, 'without $1'],
  [/\b([a-z_]+)\s+(?:nahi|nahin|mat|na)\b(?:\s+(?:chahiye|chaiye|dena|daalna|do))?/gi, 'no $1'],
  // Quantity: "do", "teen", "char", "paanch"
  [/\b(?:do|2)\s+(?:plate|plates|serving|servings|piece|pieces)\b/gi, 'order 2'],
  [/\bteen\s+(?:plate|plates|serving|servings)\b/gi, 'order 3'],
  [/\bchaar\s+(?:plate|plates|serving|servings)\b/gi, 'order 4'],
  [/\bdo\s+logon?\s+(?:ke\s+liye|keliye)\b/gi, 'for two'],
  // Intent verbs and filler that must not survive as a dish name
  [
    /\b(?:mangao|mangwao|bhejo|bhej\s*do|order\s*kar\s*do|de\s*do|dedo|chahiye|chaiye|chahie)\b/gi,
    'order',
  ],
  [/\b(?:kuch|koi|thoda|zara|please|plz)\b/gi, ' '],
  [/\b(?:khana|khane|bhook|bhookh|bhuk)\b/gi, 'food'],
  [/\b(?:sasta|sasti)\b/gi, 'cheap'],
  [/\b(?:acha|accha|achha|badhiya|best)\b/gi, ' '],
  [/\b(?:mujhe|mere\s+liye|hume|humein|main|mai)\b/gi, ' '],
  [/\b(?:hai|hain|ho|hoga|karo|kar\s*do|dijiye|do)\b/gi, ' '],
  [/\b(?:lagi|lagi\s*hai|lag\s*rahi|rahi|raha|rahe|wala|wali|hi|bhi|toh|to|aur|ya)\b/gi, ' '],
]

/** Words that mark a message as Hinglish rather than English. */
const MARKERS =
  /\b(kuch|chahiye|chaiye|chahie|khana|khane|bhook|bhookh|teekha|tikha|masaledar|jaldi|sasta|sasti|bina|nahi|nahin|andar|tak|mujhe|mere|hume|haan|theek|thik|mangao|mangwao|bhejo|dedo|de\s*do|logon|plate|shaakahari|shakahari|achha|accha|badhiya|zara|thoda)\b/i

export const looksHinglish = (text: string): boolean => MARKERS.test(text)

/**
 * Rewrite Hinglish into the English phrasing the parsers understand. English
 * input passes through untouched, so this is safe to apply to every request.
 */
export function toParsableEnglish(text: string): string {
  let out = text
  for (const [pattern, replacement] of PHRASES) out = out.replace(pattern, replacement)
  return out.replace(/\s+/g, ' ').trim()
}

/** A short Hinglish note appended to a reply when the user wrote in Hinglish. */
export const hinglishSuffix = (needsConfirmation: boolean) =>
  needsConfirmation ? ' Confirm karne ke liye "haan" bolein.' : ''
