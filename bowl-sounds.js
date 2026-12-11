/* Editable approximations for the Melt tool's CMU phone alphabet.
 * These are spelling hints for isolated words. English uses the site's dictionary. */
(() => {
  "use strict";

  const spanishVowels = { a:"AA", e:"EH", i:"IY", o:"OW", u:"UW" };
  const spanishConsonants = {
    b:"B", v:"B", d:"D", f:"F", h:"", j:"HH", k:"K", l:"L", m:"M",
    n:"N", ñ:"N Y", p:"P", q:"K", r:"R", s:"S", t:"T", w:"W", x:"K S", z:"S"
  };
  const frenchVowels = {
    a:"AA", à:"AA", â:"AA", e:"EH", é:"EY", è:"EH", ê:"EH", ë:"EH",
    i:"IY", î:"IY", ï:"IY", o:"AO", ô:"OW", u:"UW", ù:"UW", û:"UW", ü:"UW",
    y:"IY", ÿ:"IY", œ:"UH", æ:"EH"
  };
  const frenchConsonants = {
    b:"B", ç:"S", d:"D", f:"F", h:"", j:"ZH", k:"K", l:"L", m:"M", n:"N",
    p:"P", q:"K", r:"R", s:"S", t:"T", v:"V", w:"W", x:"K S", z:"Z"
  };
  const vowelCodes = new Set(["AA","AH","AO","EH","EY","IY","OW","UH","UW"]);

  function pushPhones(list, reading) {
    if (reading) list.push(...reading.split(" "));
  }
  function withStress(phones, stressed) {
    return phones.map((phone, i) => vowelCodes.has(phone) ? phone + (i === stressed ? "1" : "0") : phone);
  }
  function spanish(word) {
    if (!/^[a-záéíóúüñ]+$/.test(word)) return [];
    const phones = [];
    const nuclei = [];
    let accented = -1;
    for (let i = 0; i < word.length;) {
      const c = word[i];
      const next = word[i + 1] || "";
      const pair = c + next;
      if (["ch","ll","rr"].includes(pair)) {
        phones.push({ch:"CH",ll:"Y",rr:"R"}[pair]);
        i += 2;
        continue;
      }
      if ((pair === "qu" || pair === "gu") && /^[eéií]/.test(word.slice(i + 2))) {
        phones.push(c === "q" ? "K" : "G");
        i += 2;
        continue;
      }
      const base = c.normalize("NFD")[0];
      const accentedVowel = /[áéíóú]/.test(c);
      const vowel = Object.hasOwn(spanishVowels, base);
      if (vowel || (c === "y" && i === word.length - 1)) {
        const previous = word[i - 1] || "";
        const value = c === "y" ? "i" : base;
        const weak = (value === "i" || value === "u") && !accentedVowel;
        // Use a glide beside an open vowel. In a weak-weak pair, the second
        // is the nucleus. An accented í or ú starts its own syllable.
        const joinsNext = /[aáeéoóiuü]/.test(next) && next !== c && !/[íú]/.test(next);
        const joinsPrevious = /[aáeéoó]/.test(previous);
        if (weak && (joinsNext || joinsPrevious)) phones.push(value === "i" ? "Y" : "W");
        else {
          if (accentedVowel) accented = phones.length;
          nuclei.push(phones.length);
          phones.push(spanishVowels[value]);
        }
      } else if (c === "c") phones.push(/[eéií]/.test(next) ? "S" : "K");
      else if (c === "g") phones.push(/[eéií]/.test(next) ? "HH" : "G");
      else if (c === "y") phones.push("Y");
      else pushPhones(phones, spanishConsonants[c]);
      i++;
    }
    if (!nuclei.length) return [];
    const endsPlain = /[aeiouáéíóúüns]$/.test(word);
    const stress = accented >= 0 ? accented : nuclei[Math.max(0,nuclei.length - (endsPlain ? 2 : 1))];
    return withStress(phones, stress);
  }

  // Irregular frequent words and short function words whose final e is sounded.
  const frenchCommon = new Map(Object.entries({
    le:"L AH0", de:"D AH0", je:"ZH AH0", ce:"S AH0", me:"M AH0", te:"T AH0",
    se:"S AH0", que:"K AH0", ne:"N AH0", et:"EY1", est:"EH1", les:"L EY1",
    des:"D EY1", mes:"M EY1", tes:"T EY1", ces:"S EY1", ses:"S EY1", es:"EH1",
    aux:"OW1", eau:"OW1", eaux:"OW1", dans:"D AA1 N", sans:"S AA1 N",
    banc:"B AA1 N", blanc:"B L AA1 N", tabac:"T AA0 B AA1", avec:"AA0 V EH1 K",
    mer:"M EH1 R", fer:"F EH1 R", hier:"Y EH1 R", hiver:"IY0 V EH1 R", cher:"SH EH1 R",
    neuf:"N UH1 F", deux:"D UH1", six:"S IY1 S", dix:"D IY1 S",
    fils:"F IY1 S", femme:"F AA1 M", monsieur:"M AH0 S Y UH1",
    ville:"V IY1 L", mille:"M IY1 L", tranquille:"T R AA0 N K IY1 L",
    écho:"EY0 K OW1", échos:"EY0 K OW1"
  }));
  const elided = new Map(Object.entries({
    l:"L", d:"D", j:"ZH", n:"N", m:"M", s:"S", t:"T", c:"S", qu:"K"
  }));
  const frenchRules = [
    [/^eaux?$/, "OW"], [/^aient$/, "EH"], [/^(?:ais|ait)$/, "EH"],
    [/^(?:er|ez)$/, "EY"], [/^tion/, "S Y AO N"], [/^eau/, "OW"],
    [/^oin(?![aeiouyàâéèêëîïôùûünm])/, "W EH N"],
    [/^(?:ain|ein|aim|eim)(?![aeiouyàâéèêëîïôùûünm])/, "EH N"],
    [/^(?:an|en|am|em)(?![aeiouyàâéèêëîïôùûünm])/, "AA N"],
    [/^o[nm](?![aeiouyàâéèêëîïôùûünm])/, "AO N"],
    [/^[iy][nm](?![aeiouyàâéèêëîïôùûünm])/, "EH N"],
    [/^u[nm](?![aeiouyàâéèêëîïôùûünm])/, "UH N"],
    [/^oeu|^œu|^eu/, "UH"], [/^ou/, "UW"], [/^au/, "OW"], [/^oi/, "W AA"],
    [/^(?:ai|ei)/, "EH"], [/^o(?=se(?:s)?$)/, "OW"], [/^ill(?=[aeiouéèê])/, "IY Y"],
    [/^gn/, "N Y"], [/^ch/, "SH"], [/^ph/, "F"], [/^th/, "T"],
    [/^qu/, "K"], [/^gu(?=[eéièêiy])/, "G"], [/^ge(?=[ao])/, "ZH"],
    [/^ss/, "S"], [/^es?$/, ""], [/^[stdxzp]$/, ""]
  ];
  function french(word) {
    if (!/^[a-zàâæçéèêëîïôœùûüyÿ]+(?:'[a-zàâæçéèêëîïôœùûüyÿ]+)?$/.test(word)) return [];
    if (word.includes("'")) {
      const [prefix, rest] = word.split("'");
      if (!elided.has(prefix)) return [];
      const tail = french(rest);
      return tail.length ? [elided.get(prefix), ...tail] : [];
    }
    const common = frenchCommon.get(word);
    if (common) return common.split(" ");
    const phones = [];
    for (let i = 0; i < word.length;) {
      const tail = word.slice(i);
      let consumed = 0;
      for (const [pattern, reading] of frenchRules) {
        const match = tail.match(pattern);
        if (!match) continue;
        pushPhones(phones, reading);
        consumed = match[0].length;
        break;
      }
      if (consumed) {
        i += consumed;
        continue;
      }
      const c = word[i];
      const next = word[i + 1] || "";
      const soft = /[eiéèêëîïy]/.test(next);
      if (c === "c" || c === "g") phones.push(c === "c" ? (soft ? "S" : "K") : (soft ? "ZH" : "G"));
      else if (c === "s" && Object.hasOwn(frenchVowels, word[i - 1]) && Object.hasOwn(frenchVowels, next)) phones.push("Z");
      else if (c === "i" && /[aeéèêoô]/.test(next)) phones.push("Y");
      else if (Object.hasOwn(frenchVowels, c)) phones.push(frenchVowels[c]);
      else pushPhones(phones, frenchConsonants[c]);
      // Double consonants usually describe one sound. The ss rule above keeps
      // it distinct from a single s between vowels.
      i += next === c && !Object.hasOwn(frenchVowels, c) ? 2 : 1;
    }
    let stress = phones.length - 1;
    while (stress >= 0 && !vowelCodes.has(phones[stress])) stress--;
    return stress < 0 ? [] : withStress(phones, stress);
  }

  function suggest(input, locale) {
    if (typeof input !== "string" || input.length > 128 || typeof locale !== "string") return "";
    const word = input.trim().toLowerCase().normalize("NFC").replace(/’/g, "'");
    if (!word || word.length > 64) return "";
    const language = locale.split("-")[0].toLowerCase();
    const phones = language === "es" ? spanish(word) : language === "fr" ? french(word) : [];
    return phones.length <= 80 ? phones.join(" ") : "";
  }
  globalThis.BowlSounds = Object.freeze({ suggest });
})();
