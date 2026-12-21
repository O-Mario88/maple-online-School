/**
 * What the Σ panel offers: the keys of a scientific calculator, and the signs a learner writes in Physics, Chemistry
 * and Biology. Each puts in its text, which may carry the marks of solution-text.ts.
 */

export interface SymbolKey {
  /** What the button shows, in the same marks. */
  readonly show: string;
  /** What a screen reader says. */
  readonly name: string;
  /** What it puts in; the same as `show` when left out. */
  readonly put?: string;
}
export interface SymbolGroup {
  readonly title: string;
  readonly keys: readonly SymbolKey[];
}
export interface SymbolSubject {
  readonly name: string;
  readonly groups: readonly SymbolGroup[];
}

/** "×, times; ÷, divided by" as keys: each is what it shows, then its name. */
const keys = (list: string): SymbolKey[] =>
  list.split(';').map((entry) => {
    const text = entry.trim();
    const cut = text.indexOf(', ');
    return { show: text.slice(0, cut), name: text.slice(cut + 2) };
  });

const GREEK = 'α, alpha; β, beta; γ, gamma; δ, delta; ε, epsilon; η, eta; θ, theta; λ, lambda; μ, mu; ν, nu; π, pi; ρ, rho; σ, sigma; τ, tau; φ, phi; ψ, psi; ω, omega; Δ, capital delta; Σ, capital sigma; Φ, capital phi; Ω, capital omega';

export const SYMBOLS: readonly SymbolSubject[] = [
  {
    name: 'Maths',
    groups: [
      { title: 'Calculate', keys: keys('+, plus; −, minus; ×, times; ÷, divided by; ±, plus or minus; =, equals; ≠, is not equal to; ≈, is about; ≡, is identical to; ∝, is proportional to; <, is less than; >, is greater than; ≤, is less than or equal to; ≥, is greater than or equal to; %, per cent; !, factorial; (, open bracket; ), close bracket; |, modulus bar; °, degrees; ′, minutes; ″, seconds; ∞, infinity') },
      { title: 'Powers and roots', keys: [
        { show: 'x^{2}', name: 'squared', put: '^{2}' }, { show: 'x^{3}', name: 'cubed', put: '^{3}' }, { show: 'x^{−1}', name: 'to the power minus one', put: '^{−1}' },
        { show: '√', name: 'square root' }, { show: '∛', name: 'cube root' }, { show: '^{n}√', name: 'nth root' },
        { show: '10^{x}', name: 'ten to the power x' }, { show: '×10^{n}', name: 'times ten to the power n', put: ' × 10^{n}' }, { show: 'e^{x}', name: 'e to the power x' },
      ] },
      { title: 'Functions', keys: [
        ...['sin', 'cos', 'tan', 'log', 'ln'].map((f) => ({ show: f, name: { sin: 'sine', cos: 'cosine', tan: 'tangent', log: 'logarithm', ln: 'natural logarithm' }[f] ?? f, put: `${f} ` })),
        ...['sin', 'cos', 'tan'].map((f) => ({ show: `${f}^{−1}`, name: `inverse ${{ sin: 'sine', cos: 'cosine', tan: 'tangent' }[f] ?? f}`, put: `${f}^{−1} ` })),
        { show: 'log_{a}', name: 'logarithm to a base', put: 'log_{a} ' },
        { show: '^{n}P_{r}', name: 'permutations' }, { show: '^{n}C_{r}', name: 'combinations' },
        ...keys('π, pi; e, Euler’s number; ∑, sum; ∫, integral; ∂, partial derivative; ∇, del; lim, limit'),
        { show: 'f(x)', name: 'function of x', put: '$f(x)$' }, { show: 'dy/dx', name: 'derivative of y', put: '\\frac{$dy$}{$dx$}' },
      ] },
      { title: 'Logic and sets', keys: keys('⇒, implies; ⇔, if and only if; →, tends to; ∴, therefore; ∵, because; ∈, is a member of; ∉, is not a member of; ⊂, is a proper subset of; ⊆, is a subset of; ∪, union; ∩, intersection; ∅, empty set; ξ, universal set; ℕ, natural numbers; ℤ, integers; ℚ, rational numbers; ℝ, real numbers') },
      { title: 'Shapes and vectors', keys: keys('∠, angle; ∟, right angle; △, triangle; ⊥, is perpendicular to; ∥, is parallel to; ≅, is congruent to; ∼, is similar to; ⃗, vector arrow over the letter before; ·, dot product; ½, one half; ¼, one quarter; ¾, three quarters') },
      { title: 'Greek letters', keys: keys(GREEK) },
    ],
  },
  {
    name: 'Physics',
    groups: [
      { title: 'Quantities', keys: keys('Δ, change in; ρ, density; λ, wavelength; μ, friction or micro; θ, angle; ω, angular speed; Ω, ohms; Φ, flux; ε, e.m.f.; η, efficiency; τ, torque or time constant; σ, stress; ∝, is proportional to; ≈, is about; ±, plus or minus; °, degrees; °C, degrees Celsius; ⃗, vector arrow over the letter before; →, to the right; ←, to the left; ↑, upwards; ↓, downwards; ⊙, out of the page; ⊗, into the page') },
      { title: 'Units', keys: [
        { show: 'm/s', name: 'metres per second' }, { show: 'm s^{−1}', name: 'metres per second, index form' }, { show: 'm/s^{2}', name: 'metres per second squared' }, { show: 'm s^{−2}', name: 'metres per second squared, index form' },
        { show: 'm^{2}', name: 'square metres' }, { show: 'm^{3}', name: 'cubic metres' }, { show: 'kg m^{−3}', name: 'kilograms per cubic metre' }, { show: 'N m^{−2}', name: 'newtons per square metre' },
        { show: 'J kg^{−1} K^{−1}', name: 'joules per kilogram per kelvin' }, { show: 'kW h', name: 'kilowatt hours' }, { show: 'μm', name: 'micrometres' }, { show: 'nm', name: 'nanometres' },
      ].map((k) => ({ ...k, put: ` ${k.show}` })) },
      { title: 'Letters with a place', keys: [
        { show: 'v_{0}', name: 'starting speed' }, { show: 'E_{k}', name: 'kinetic energy' }, { show: 'E_{p}', name: 'potential energy' }, { show: 'R_{1}', name: 'resistance one' }, { show: 'R_{2}', name: 'resistance two' },
        { show: 'V_{p}', name: 'primary voltage' }, { show: 'V_{s}', name: 'secondary voltage' }, { show: 'T_{½}', name: 'half-life' }, { show: '×10^{n}', name: 'times ten to the power n', put: ' × 10^{n}' },
      ] },
      { title: 'Nuclear', keys: [
        ...keys('α, alpha particle; β, beta particle; γ, gamma ray'), { show: '^{4}_{2}He', name: 'helium nucleus' }, { show: '^{0}_{−1}e', name: 'electron' }, { show: '^{1}_{0}n', name: 'neutron' }, { show: '^{A}_{Z}X', name: 'nuclide' },
      ] },
      { title: 'Greek letters', keys: keys(GREEK) },
    ],
  },
  {
    name: 'Chemistry',
    groups: [
      { title: 'Reactions', keys: [
        ...keys('→, gives; ⇌, is in equilibrium with; ↑, gas given off; ↓, solid formed; Δ, heat; +, and'),
        { show: '(s)', name: 'solid' }, { show: '(l)', name: 'liquid' }, { show: '(g)', name: 'gas' }, { show: '(aq)', name: 'dissolved in water' }, { show: 'ΔH', name: 'change in enthalpy', put: 'Δ$H$' }, { show: 'E°', name: 'standard electrode potential', put: '$E$°' },
      ] },
      { title: 'Charges and counts', keys: [
        ...['+', '−', '2+', '2−', '3+', '3−'].map((c) => ({ show: `X^{${c}}`, name: `charge ${c.replace('+', ' plus').replace('−', ' minus').trim()}`, put: `^{${c}}` })),
        ...['2', '3', '4', '5', '6', 'n'].map((c) => ({ show: `X_{${c}}`, name: `${c} atoms`, put: `_{${c}}` })),
        { show: 'e^{−}', name: 'electron' }, { show: '•', name: 'unpaired electron' }, { show: '^{A}_{Z}X', name: 'nuclide' },
      ] },
      { title: 'Ions', keys: ['H^{+}', 'OH^{−}', 'NH_{4}^{+}', 'NO_{3}^{−}', 'SO_{4}^{2−}', 'CO_{3}^{2−}', 'HCO_{3}^{−}', 'PO_{4}^{3−}', 'Cl^{−}', 'Na^{+}', 'Ca^{2+}', 'Cu^{2+}', 'Fe^{2+}', 'Fe^{3+}', 'Al^{3+}'].map((show, i) => ({ show, name: ['hydrogen ion', 'hydroxide ion', 'ammonium ion', 'nitrate ion', 'sulphate ion', 'carbonate ion', 'hydrogencarbonate ion', 'phosphate ion', 'chloride ion', 'sodium ion', 'calcium ion', 'copper(II) ion', 'iron(II) ion', 'iron(III) ion', 'aluminium ion'][i] })) },
      { title: 'Substances', keys: ['H_{2}O', 'CO_{2}', 'O_{2}', 'H_{2}', 'N_{2}', 'NH_{3}', 'HCl', 'H_{2}SO_{4}', 'HNO_{3}', 'NaOH', 'CaCO_{3}', 'CH_{4}', 'C_{2}H_{5}OH'].map((show, i) => ({ show, name: ['water', 'carbon dioxide', 'oxygen', 'hydrogen', 'nitrogen', 'ammonia', 'hydrochloric acid', 'sulphuric acid', 'nitric acid', 'sodium hydroxide', 'calcium carbonate', 'methane', 'ethanol'][i] })) },
      { title: 'Bonds and units', keys: [
        ...keys('–, single bond; =, double bond; ≡, triple bond; °C, degrees Celsius; pH, pH'),
        { show: 'mol dm^{−3}', name: 'moles per cubic decimetre' }, { show: 'g mol^{−1}', name: 'grams per mole' }, { show: 'cm^{3}', name: 'cubic centimetres' }, { show: 'dm^{3}', name: 'cubic decimetres' }, { show: 'kJ mol^{−1}', name: 'kilojoules per mole' },
      ].map((k) => (/[a-z]\^/.test(k.show) ? { ...k, put: ` ${k.show}` } : k)) },
    ],
  },
  {
    name: 'Biology',
    groups: [
      { title: 'Genetics', keys: [
        ...keys('♂, male; ♀, female; ×, crossed with; →, gives'),
        { show: 'F_{1}', name: 'first generation' }, { show: 'F_{2}', name: 'second generation' }, { show: 'X^{H}', name: 'X with the dominant allele' }, { show: 'X^{h}', name: 'X with the recessive allele' },
        { show: 'I^{A}', name: 'blood group allele A' }, { show: 'I^{B}', name: 'blood group allele B' }, { show: 'I^{O}', name: 'blood group allele O' }, { show: '2n', name: 'diploid number', put: '2$n$' }, { show: 'χ^{2}', name: 'chi squared' },
      ] },
      { title: 'Life processes', keys: ['CO_{2}', 'O_{2}', 'H_{2}O', 'C_{6}H_{12}O_{6}', 'Ca^{2+}', 'Na^{+}', 'K^{+}', 'NO_{3}^{−}', 'NH_{4}^{+}'].map((show, i) => ({ show, name: ['carbon dioxide', 'oxygen', 'water', 'glucose', 'calcium ion', 'sodium ion', 'potassium ion', 'nitrate ion', 'ammonium ion'][i] })).concat(keys('ATP, ATP; ADP, ADP; ⇌, can go either way; ↑, rises; ↓, falls; Δ, change in; Ψ, water potential')) },
      { title: 'Measuring', keys: [
        ...keys('μm, micrometres; nm, nanometres; mm, millimetres; °C, degrees Celsius; %, per cent; ‰, per thousand; ±, plus or minus; ≈, is about; kJ, kilojoules'),
        { show: '×400', name: 'magnified four hundred times' }, { show: 'cm^{3}', name: 'cubic centimetres', put: ' cm^{3}' }, { show: 'm^{−2}', name: 'per square metre', put: ' m^{−2}' }, { show: 'min^{−1}', name: 'per minute', put: ' min^{−1}' },
        { show: 'x̄', name: 'mean' }, { show: '∑', name: 'sum' }, { show: '√', name: 'square root' },
      ] },
      { title: 'Greek letters', keys: keys('α, alpha; β, beta; γ, gamma; δ, delta; λ, lambda; μ, micro') },
    ],
  },
];
