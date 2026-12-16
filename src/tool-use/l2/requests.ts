import type { StampRequest } from "./validator.ts";

// 100 natural-language stamp requests, generated with a fixed seed so every run sends the same ones.
export type StampCase = { id: string; text: string; expect: StampRequest };

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ORDINALS = ["", "primera", "segunda", "tercera", "cuarta", "quinta", "sexta", "séptima", "octava", "novena"];
const DISCIPLINES: [StampRequest["discipline"], string[]][] = [
  ["structural", ["estructural", "structural", "de estructuras"]],
  ["civil", ["civil", "de obra civil"]],
  ["mechanical", ["mecánica", "mechanical", "de instalaciones mecánicas"]],
  ["electrical", ["eléctrica", "electrical", "de instalaciones eléctricas"]],
];

export function buildRequests(n = 100, withoutLicense = 28): StampCase[] {
  const r = rng(42);
  const pick = <T>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const cases: StampCase[] = [];
  for (let i = 0; i < n; i++) {
    const num = String(10000 + Math.floor(r() * 90000));
    const rev = 1 + Math.floor(r() * 9);
    const [discipline, words] = pick(DISCIPLINES);
    const lic = String(10000 + Math.floor(r() * 90000));
    const hasLicense = i % 100 >= withoutLicense; // the first 28 never mention a license
    const rush = r() < 0.3;

    const set = pick([`DS-${num}`, `DS ${num}`, `ds${num}`, `el juego de planos ${num}`, `set #${num}`]);
    const revText = pick([`rev ${rev}`, `revisión ${rev}`, `R${rev}`, `la ${ORDINALS[rev]} revisión`, `revision 0${rev}`, `rev. #${rev}`]);
    const licText = pick([`PE-${lic}`, `PE ${lic}`, `pe${lic}`, `licencia ${lic}`, `PE #${lic}`, `PE.${lic}`]);
    const rushText = pick(["Es urgente.", "Lo necesito lo antes posible.", "Rush, por favor."]);
    const who = hasLicense ? pick([`Lo firma el ingeniero con ${licText}.`, `Sello de ${licText}.`, `Ingeniero responsable: ${licText}.`]) : "";

    const text = pick([
      `Pon en cola ${set}, ${revText}, parte ${pick(words)}, para sello. ${who} ${rush ? rushText : ""}`,
      `Necesito el sello para ${set} (${revText}), disciplina ${pick(words)}. ${who} ${rush ? rushText : ""}`,
      `${who} Mandar a sellar ${set}, ${revText}, planos ${pick(words)}. ${rush ? rushText : ""}`,
    ])
      .replace(/\s+/g, " ")
      .trim();

    cases.push({
      id: `r${String(i + 1).padStart(3, "0")}`,
      text,
      expect: { drawing_set_id: `DS-${num}`, revision: rev, discipline, pe_license_number: hasLicense ? `PE-${lic}` : null, rush },
    });
  }
  return cases;
}
