const VOWEL_SPELLINGS = {
  AA: "ah", AE: "a", AH: "uh", AO: "aw", AW: "ow", AY: "ai",
  EH: "eh", ER: "urr", EY: "ay", IH: "ih", IY: "ee", OW: "oh",
  OY: "oy", UH: "uu", UW: "oo",
};

const CONSONANT_SPELLINGS = {
  B: "buh", CH: "ch", D: "duh", DH: "dh", F: "ff", G: "guh",
  HH: "h", JH: "juh", K: "kuh", L: "ll", M: "mm", N: "nn",
  NG: "ng", P: "puh", R: "rr", S: "ss", SH: "sh", T: "tuh",
  TH: "th", V: "vv", W: "wuh", Y: "yuh", Z: "zz", ZH: "zh",
};

function rotateLeft(items, amount) {
  if (items.length === 0) return [];
  const offset = ((amount % items.length) + items.length) % items.length;
  return items.slice(offset).concat(items.slice(0, offset));
}

function lookupKey(word) {
  return word.toLowerCase().replace(/[\u2018\u2019]/g, "'");
}

function vowelDetails(phone) {
  const match = /^([A-Z]+)([012])$/.exec(phone);
  if (!match || !VOWEL_SPELLINGS[match[1]]) return undefined;
  return { phone: match[1], stress: Number(match[2]) };
}

function divideIntoSyllables(phones, nuclei) {
  const boundaries = [0];
  for (let index = 1; index < nuclei.length; index += 1) {
    const previous = nuclei[index - 1];
    const next = nuclei[index];
    boundaries.push(next - previous > 1 ? next - 1 : next);
  }
  boundaries.push(phones.length);

  return nuclei.map((nucleus, index) => ({
    phones: phones.slice(boundaries[index], boundaries[index + 1]),
    stress: vowelDetails(phones[nucleus]).stress,
  }));
}

function spellPhone(phone) {
  const vowel = vowelDetails(phone);
  if (!vowel) return CONSONANT_SPELLINGS[phone];

  const spelling = VOWEL_SPELLINGS[vowel.phone];
  if (vowel.stress === 1) return spelling.toUpperCase();
  if (vowel.stress === 2) return spelling[0].toUpperCase() + spelling.slice(1);
  return spelling;
}

function spellSyllable(syllable) {
  return syllable.phones.map(spellPhone).join(" ");
}

export function makeSoundChant(words, lookup, keep, seed = 7) {
  if (!Number.isInteger(keep) || keep < 0 || keep > 2) return { error: "keep" };
  if (words.length === 0) return { error: "empty" };
  if (keep > words.length) return { error: "keep" };
  if (words.length > 64) return { error: "bounds" };

  const parsedWords = [];
  let syllableTotal = 0;

  for (const word of words) {
    const pronunciation = lookup(lookupKey(word));
    if (typeof pronunciation !== "string" || pronunciation.trim() === "") {
      return { error: "unknown", word };
    }

    const phones = pronunciation.trim().split(/\s+/);
    if (phones.some((phone) => !vowelDetails(phone) && !CONSONANT_SPELLINGS[phone])) {
      return { error: "unknown", word };
    }

    const nuclei = [];
    phones.forEach((phone, index) => {
      if (vowelDetails(phone)) nuclei.push(index);
    });
    if (nuclei.length === 0) return { error: "unknown", word };
    if (nuclei.length > 8) return { error: "bounds", word };

    syllableTotal += nuclei.length;
    if (syllableTotal > 128) return { error: "bounds" };
    parsedWords.push({ word, syllables: divideIntoSyllables(phones, nuclei) });
  }

  const stressed = parsedWords.flatMap(({ syllables }) =>
    syllables.filter((syllable) => syllable.stress > 0),
  );
  if (stressed.length === 0) return { error: "unstressed" };

  const preferred = parsedWords.flatMap(({ syllables }) => {
    if (syllables.length < 2) return [];
    return syllables.filter((syllable) =>
      syllable.stress > 0 && vowelDetails(syllable.phones.at(-1)),
    );
  });
  const pool = rotateLeft(preferred.length > 0 ? preferred : stressed, Math.floor(seed / 3));

  const chosenWords = rotateLeft(parsedWords, seed).slice(0, keep);
  const wholeSyllables = chosenWords.reduce((sum, item) => sum + item.syllables.length, 0);
  let partialCount;
  for (let count = 3; count <= 8; count += 1) {
    const candidate = count - keep;
    if (candidate >= 1 && wholeSyllables + candidate >= 3 && wholeSyllables + candidate <= 12) {
      partialCount = candidate;
      break;
    }
  }
  if (partialCount === undefined) return { error: "bounds" };

  const partials = Array.from(
    { length: partialCount },
    (_, index) => spellSyllable(pool[index % pool.length]),
  );
  const wholes = chosenWords.map(({ word }) => word);
  return { tokens: seed % 2 !== 0 ? partials.concat(wholes) : wholes.concat(partials) };
}
