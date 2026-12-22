/** Anatomy and cell-biology explorer, diagnostic cases, and spaced quiz engine. */

export const BODY_LAYERS = [
  "skeletal",
  "muscular",
  "cardiovascular",
  "nervous",
  "respiratory",
  "digestive",
] as const;

export type BodyLayer = (typeof BODY_LAYERS)[number];

export type BodyStructure = {
  id: string;
  name: string;
  layer: BodyLayer;
  x: number;
  y: number;
  structure: string;
  function: string;
  clinical: string;
  pathways: string;
};

export type Organelle = {
  id: string;
  name: string;
  x: number;
  y: number;
  structure: string;
  function: string;
  clinical: string;
  pathways: string;
};

export type DiagnosticCase = {
  id: string;
  title: string;
  clues: string[];
  question: string;
  choices: string[];
  answer: number;
  reasoning: string[];
  systemOrOrganelle: string;
};

export type RecallCard = {
  id: string;
  prompt: string;
  answer: string;
  hint: string;
};

export type LeitnerState = {
  box: Record<string, number>;
  streak: number;
  xp: number;
  reviewedIds: string[];
  nextReviewAt: Record<string, number>;
};

export const BODY_LAYER_LABELS: Record<BodyLayer, string> = {
  skeletal: "Bones",
  muscular: "Muscles",
  cardiovascular: "Heart & blood",
  nervous: "Nerves & brain",
  respiratory: "Breathing",
  digestive: "Digestion",
};

export function bodyLayerLabel(layer: BodyLayer) {
  return BODY_LAYER_LABELS[layer];
}

export function caseSafetyNote(caseId: string): string | null {
  if (caseId === "chest-pain") return "This is for learning only. Real chest pain needs emergency help.";
  if (caseId === "one-sided-weakness") return "This is for learning only. If you see these signs, call emergency services.";
  return null;
}

export const BODY_STRUCTURES: BodyStructure[] = [
  { id: "skull", name: "Skull", layer: "skeletal", x: 50, y: 10, structure: "Fused cranial bones around the brain, with the mandible hinged below.", function: "Protects the brain and anchors the muscles of chewing and facial expression.", clinical: "A skull fracture can raise intracranial pressure. Helmets spread impact over a wider area.", pathways: "Cranial nerves leave through foramina; the spinal cord continues through the foramen magnum." },
  { id: "spine", name: "Vertebral column", layer: "skeletal", x: 50, y: 38, structure: "33 vertebrae stacked with discs, from cervical lordosis to the sacrum.", function: "Protects the spinal cord and lets the trunk bend and rotate.", clinical: "A herniated disc can press a nerve root and send pain down a limb.", pathways: "Spinal nerves exit between vertebrae; the cord itself usually ends near L1–L2." },
  { id: "ribs", name: "Rib cage", layer: "skeletal", x: 50, y: 32, structure: "Twelve pairs of ribs, most joining the sternum through cartilage.", function: "Shields the heart and lungs and changes volume during breathing.", clinical: "A flail segment from multiple fractures can move opposite the rest of the chest.", pathways: "Intercostal nerves and vessels run in the costal groove under each rib." },
  { id: "pelvis", name: "Pelvis", layer: "skeletal", x: 50, y: 54, structure: "Two hip bones plus the sacrum, forming a basin.", function: "Transfers weight from the spine to the legs and protects pelvic organs.", clinical: "High-energy pelvic fractures can bleed heavily because large vessels run nearby.", pathways: "The sciatic nerve leaves the pelvis through the greater sciatic foramen." },
  { id: "femur", name: "Femur", layer: "skeletal", x: 42, y: 74, structure: "The longest bone, with a ball-shaped head and distal condyles.", function: "Carries body weight and provides leverage for walking.", clinical: "A femoral neck fracture in older adults threatens the blood supply to the head of the femur.", pathways: "The femoral artery runs in the anterior thigh; the sciatic nerve runs posteriorly." },
  { id: "humerus", name: "Humerus", layer: "skeletal", x: 28, y: 36, structure: "Upper-arm bone from the shoulder joint to the elbow.", function: "Levers the arm for reaching, lifting, and throwing.", clinical: "A mid-shaft humeral fracture can injure the radial nerve and cause wrist drop.", pathways: "The radial nerve spirals in the radial groove of the humerus." },
  { id: "biceps", name: "Biceps brachii", layer: "muscular", x: 28, y: 34, structure: "Two-headed muscle on the front of the upper arm.", function: "Flexes the elbow and supinates the forearm.", clinical: "A distal biceps rupture weakens supination, the motion of turning a screwdriver.", pathways: "Musculocutaneous nerve; the tendon inserts on the radial tuberosity." },
  { id: "quadriceps", name: "Quadriceps", layer: "muscular", x: 42, y: 68, structure: "Four muscles on the front of the thigh sharing the patellar tendon.", function: "Extends the knee and stabilizes the patella.", clinical: "A quadriceps tendon tear makes active knee extension fail.", pathways: "Femoral nerve; the patellar ligament continues to the tibial tuberosity." },
  { id: "diaphragm-m", name: "Diaphragm", layer: "muscular", x: 50, y: 42, structure: "A dome of skeletal muscle separating thorax and abdomen.", function: "The main muscle of quiet inspiration: it flattens and drops.", clinical: "Phrenic-nerve injury can paralyze one dome and cause shortness of breath.", pathways: "Phrenic nerve C3–C5; the vena cava and esophagus pierce the diaphragm." },
  { id: "heart-m", name: "Cardiac muscle", layer: "muscular", x: 52, y: 32, structure: "Branching striated cells joined by intercalated discs.", function: "Contracts as a coordinated pump without tiring like skeletal muscle.", clinical: "Ischemia can kill cardiac muscle; those cells do not regenerate well.", pathways: "Coronary arteries feed the myocardium; the conduction system times the beat." },
  { id: "heart", name: "Heart", layer: "cardiovascular", x: 52, y: 32, structure: "Four chambers: two atria receive, two ventricles eject.", function: "Pumps deoxygenated blood to the lungs and oxygenated blood to the body.", clinical: "A blocked coronary artery can cause a myocardial infarction.", pathways: "Right heart → lungs → left heart → aorta → body → vena cava." },
  { id: "aorta", name: "Aorta", layer: "cardiovascular", x: 50, y: 28, structure: "The largest artery, arching out of the left ventricle.", function: "Distributes oxygenated blood to systemic arteries.", clinical: "An aortic aneurysm can rupture; sudden tearing chest or back pain is an emergency.", pathways: "Coronary arteries branch first, then the arch vessels to head and arms." },
  { id: "vena-cava", name: "Venae cavae", layer: "cardiovascular", x: 46, y: 34, structure: "Superior and inferior vena cava empty into the right atrium.", function: "Return deoxygenated blood from the body.", clinical: "Obstruction of the superior vena cava swells the face and arms.", pathways: "Body veins → vena cava → right atrium → right ventricle → pulmonary trunk." },
  { id: "pulmonary", name: "Pulmonary circuit", layer: "cardiovascular", x: 58, y: 32, structure: "Pulmonary arteries carry blood to the lungs; veins return it to the left atrium.", function: "Loads oxygen and unloads carbon dioxide.", clinical: "A pulmonary embolus blocks a pulmonary artery and strains the right heart.", pathways: "Right ventricle → pulmonary arteries → lung capillaries → pulmonary veins → left atrium." },
  { id: "brain", name: "Brain", layer: "nervous", x: 50, y: 10, structure: "Cerebrum, cerebellum, and brainstem inside the skull.", function: "Integrates sensation, movement, memory, and autonomic control.", clinical: "A stroke is a sudden loss of brain blood flow; time-critical treatment saves tissue.", pathways: "Corticospinal tracts cross and descend; cranial nerves leave the brainstem." },
  { id: "spinal-cord", name: "Spinal cord", layer: "nervous", x: 50, y: 36, structure: "A cable of tracts and gray-matter horns inside the vertebral canal.", function: "Carries signals between brain and body and runs some reflexes.", clinical: "Cord injury above C5 can stop the diaphragm, because the phrenic roots sit at C3–C5.", pathways: "Dorsal roots bring sensation in; ventral roots send motor commands out." },
  { id: "nerves", name: "Peripheral nerves", layer: "nervous", x: 34, y: 48, structure: "Bundles of axons with Schwann-cell myelin in the PNS.", function: "Deliver motor commands and bring sensation home.", clinical: "Diabetic neuropathy often starts in the longest nerves, the feet.", pathways: "A reflex arc can act at the cord before the brain has finished noticing." },
  { id: "trachea", name: "Trachea", layer: "respiratory", x: 50, y: 22, structure: "A cartilage-ringed tube from larynx to bronchi.", function: "Keeps the airway open and conducts air.", clinical: "A swallowed object that lodges here is a choking emergency.", pathways: "Air → trachea → bronchi → bronchioles → alveoli." },
  { id: "lungs", name: "Lungs", layer: "respiratory", x: 58, y: 32, structure: "Spongy organs of bronchi, alveoli, and a rich capillary bed.", function: "Exchange oxygen and carbon dioxide across a huge thin surface.", clinical: "Asthma narrows bronchioles; pneumonia fills alveoli with fluid and cells.", pathways: "Oxygen binds hemoglobin in pulmonary capillaries and rides to the left heart." },
  { id: "diaphragm-r", name: "Diaphragm in breathing", layer: "respiratory", x: 50, y: 42, structure: "The muscular floor of the thorax.", function: "Inspiration increases thoracic volume so air flows in.", clinical: "Abdominal pain or obesity can limit diaphragm travel and reduce deep breaths.", pathways: "Brainstem rhythm → phrenic nerve → diaphragm → pressure drop → airflow." },
  { id: "esophagus", name: "Esophagus", layer: "digestive", x: 50, y: 26, structure: "A muscular tube from pharynx to stomach.", function: "Moves a swallowed bolus by peristalsis.", clinical: "GERD is stomach acid irritating the esophageal lining.", pathways: "Mouth → esophagus → stomach; the lower sphincter should stay closed between swallows." },
  { id: "stomach", name: "Stomach", layer: "digestive", x: 46, y: 44, structure: "A J-shaped chamber with acid, enzymes, and a churning wall.", function: "Stores food, starts protein digestion, and releases chyme slowly.", clinical: "An ulcer is a sore in the lining, often linked to H. pylori or NSAIDs.", pathways: "Pepsin begins protein breakdown; intrinsic factor is needed to absorb vitamin B12 later." },
  { id: "liver", name: "Liver", layer: "digestive", x: 56, y: 42, structure: "A large lobed organ under the right diaphragm.", function: "Processes nutrients, makes bile, and detoxifies many chemicals.", clinical: "Hepatitis inflames the liver; jaundice means bilirubin is not being cleared.", pathways: "Portal vein brings gut blood; bile leaves through ducts toward the intestine." },
  { id: "intestines", name: "Intestines", layer: "digestive", x: 50, y: 52, structure: "Small intestine for absorption, large intestine for water recovery.", function: "Finish digestion and absorb nutrients, then compact waste.", clinical: "Appendicitis is inflammation of a pouch off the cecum and needs urgent care.", pathways: "Villi increase surface area; gut microbes help ferment leftover fiber." },
];

export const ORGANELLES: Organelle[] = [
  { id: "membrane", name: "Plasma membrane", x: 50, y: 12, structure: "A phospholipid bilayer with proteins, cholesterol, and glycocalyx sugars.", function: "Selective barrier: it controls what enters and leaves and holds receptors.", clinical: "Some antibiotics and toxins punch or clog membranes. Cystic fibrosis is a chloride-channel membrane disease.", pathways: "Transport, endocytosis, and signal reception all start at the membrane." },
  { id: "nucleus", name: "Nucleus", x: 50, y: 48, structure: "A double membrane with pores, enclosing chromatin and the nucleolus.", function: "Stores DNA and is the site of transcription.", clinical: "Many cancers show abnormal nuclear shape. Nuclear pore traffic is tightly regulated.", pathways: "DNA → RNA in the nucleus; mRNA leaves through pores to ribosomes." },
  { id: "mitochondria", name: "Mitochondrion", x: 28, y: 40, structure: "Double membrane with folded cristae and its own circular DNA.", function: "Runs the citric-acid cycle and oxidative phosphorylation to make most ATP.", clinical: "Mitochondrial diseases often hit high-energy tissues: nerve, muscle, heart. Cyanide blocks the electron-transport chain.", pathways: "Pyruvate → acetyl-CoA → NADH/FADH2 → electron transport → ATP synthase." },
  { id: "ribosome", name: "Ribosome", x: 68, y: 36, structure: "rRNA plus proteins, free in cytosol or bound to rough ER.", function: "Translates mRNA into a polypeptide.", clinical: "Many antibiotics bind bacterial ribosomes and spare eukaryotic cytosolic ribosomes.", pathways: "mRNA codon + tRNA anticodon → peptide bond → growing protein." },
  { id: "er", name: "Endoplasmic reticulum", x: 70, y: 58, structure: "A membrane network: rough ER studded with ribosomes, smooth ER without.", function: "Rough ER folds secreted and membrane proteins; smooth ER makes lipids and stores calcium.", clinical: "Unfolded-protein stress in the ER can trigger apoptosis if it cannot be resolved.", pathways: "Rough ER → transport vesicle → Golgi." },
  { id: "golgi", name: "Golgi apparatus", x: 34, y: 64, structure: "A stack of flattened cisternae with cis and trans faces.", function: "Modifies, sorts, and ships proteins and lipids.", clinical: "Some congenital disorders of glycosylation start in the Golgi.", pathways: "ER cargo enters cis Golgi, is edited, and leaves trans Golgi for membrane, lysosome, or secretion." },
  { id: "lysosome", name: "Lysosome", x: 62, y: 74, structure: "An acidic vesicle packed with hydrolytic enzymes.", function: "Digests worn organelles, food particles, and some pathogens.", clinical: "Tay-Sachs is a lysosomal storage disease: a missing enzyme lets lipids accumulate in neurons.", pathways: "Autophagy and phagocytosis both finish in the lysosome." },
];

export const DIAGNOSTIC_CASES: DiagnosticCase[] = [
  {
    id: "wheeze",
    title: "Night wheeze after a run",
    clues: ["Tight chest after cold air", "High-pitched wheeze on the way out", "No fever"],
    question: "Which system is the first teaching target?",
    choices: ["Digestive", "Respiratory", "Skeletal", "Integumentary"],
    answer: 1,
    reasoning: [
      "Wheeze is turbulent airflow in narrowed bronchioles.",
      "Cold air and exercise are classic asthma triggers.",
      "The first system to inspect is respiratory, then ask what narrowed the tubes.",
    ],
    systemOrOrganelle: "respiratory",
  },
  {
    id: "chest-pain",
    title: "Crushing chest pain",
    clues: ["Pressure behind the sternum", "Pain into the left arm", "Sweating"],
    question: "Which structure is the emergency focus?",
    choices: ["Stomach", "Heart / coronary arteries", "Femur", "Golgi apparatus"],
    answer: 1,
    reasoning: [
      "Visceral heart pain is often felt as pressure, not a sharp poke.",
      "Radiation to the arm follows shared spinal segments.",
      "Coronary blockage starves cardiac muscle: a cardiovascular emergency.",
    ],
    systemOrOrganelle: "cardiovascular",
  },
  {
    id: "one-sided-weakness",
    title: "Sudden one-sided weakness",
    clues: ["Face droop on the right", "Right arm drifts down", "Speech is slurred"],
    question: "Which system failed first?",
    choices: ["Muscular only", "Nervous", "Digestive", "Lysosome"],
    answer: 1,
    reasoning: [
      "Sudden face, arm, and speech change is a brain-blood-flow pattern.",
      "Muscles are the victims; the command pathway is nervous.",
      "Time matters because neurons die without oxygen.",
    ],
    systemOrOrganelle: "nervous",
  },
  {
    id: "fatigue-lactate",
    title: "Exercise fatigue with lactic acid",
    clues: ["Muscles tire quickly", "Lactate rises after mild work", "Family history of similar weakness"],
    question: "Which organelle is the best first suspect?",
    choices: ["Lysosome", "Mitochondrion", "Golgi", "Plasma membrane"],
    answer: 1,
    reasoning: [
      "ATP for sustained work comes mainly from mitochondria.",
      "If oxidative phosphorylation fails, cells lean on anaerobic glycolysis and make lactate.",
      "High-energy tissues such as muscle show the deficit first.",
    ],
    systemOrOrganelle: "mitochondria",
  },
  {
    id: "protein-export",
    title: "A cell that cannot ship enzymes",
    clues: ["Secreted enzymes never leave the cell", "Rough ER looks swollen", "Nucleus and DNA look intact"],
    question: "Which pathway is interrupted?",
    choices: ["DNA replication only", "Rough ER to Golgi shipping", "Sarcomere contraction", "Alveolar gas exchange"],
    answer: 1,
    reasoning: [
      "Secreted proteins are made on rough-ER ribosomes.",
      "They travel in vesicles to the Golgi for sorting.",
      "If shipping fails, product piles up even though the gene was read.",
    ],
    systemOrOrganelle: "er",
  },
];

export const RECALL_CARDS: RecallCard[] = [
  { id: "mito", prompt: "Which organelle makes most of the cell's ATP?", answer: "Mitochondrion", hint: "It has cristae and its own DNA." },
  { id: "ribosome", prompt: "Which organelle translates mRNA into protein?", answer: "Ribosome", hint: "It can float free or sit on rough ER." },
  { id: "nucleus", prompt: "Where is DNA transcribed into RNA?", answer: "Nucleus", hint: "Pores let mRNA leave." },
  { id: "heart", prompt: "Which chamber pumps oxygenated blood into the aorta?", answer: "Left ventricle", hint: "Left heart serves the body." },
  { id: "alveoli", prompt: "Where in the lung does gas exchange happen?", answer: "Alveoli", hint: "Tiny air sacs wrapped in capillaries." },
  { id: "femur", prompt: "What is the longest bone in the body?", answer: "Femur", hint: "It runs from hip to knee." },
];

export function isBodyLayer(value: string): value is BodyLayer {
  return (BODY_LAYERS as readonly string[]).includes(value);
}

export function structuresForLayer(layer: BodyLayer) {
  return BODY_STRUCTURES.filter((item) => item.layer === layer);
}

export function lookupStructure(id: string) {
  return BODY_STRUCTURES.find((item) => item.id === id) ?? null;
}

export function lookupOrganelle(idOrName: string) {
  const needle = idOrName.trim().toLowerCase();
  return ORGANELLES.find((item) => item.id === needle || item.name.toLowerCase() === needle) ?? null;
}

export function diagnosticCaseById(id: string) {
  return DIAGNOSTIC_CASES.find((item) => item.id === id) ?? null;
}

export function scoreDiagnostic(caseId: string, choiceIndex: number, revealedSteps: number) {
  const item = diagnosticCaseById(caseId);
  if (!item) throw new RangeError("Unknown diagnostic case");
  const correct = choiceIndex === item.answer;
  const steps = Math.max(0, Math.min(item.reasoning.length, revealedSteps));
  const extraHints = Math.max(0, steps - 1);
  const hintBonus = Math.max(2, 8 - extraHints * 2);
  return {
    case: item,
    correct,
    points: correct ? 14 + hintBonus : 0,
    reasoning: item.reasoning.slice(0, steps),
    explanation: correct
      ? item.reasoning[item.reasoning.length - 1]
      : "Not yet. Show the next hint and try again, or tap Show answer.",
    fullExplanation: `The stronger match is ${item.choices[item.answer]}. ${item.reasoning[item.reasoning.length - 1]}`,
  };
}

export function emptyLeitner(): LeitnerState {
  const box: Record<string, number> = {};
  const nextReviewAt: Record<string, number> = {};
  for (const card of RECALL_CARDS) {
    box[card.id] = 1;
    nextReviewAt[card.id] = 0;
  }
  return { box, streak: 0, xp: 0, reviewedIds: [], nextReviewAt };
}

export function dueCards(state: LeitnerState, now = Date.now()) {
  const reviewed = new Set(state.reviewedIds ?? []);
  return RECALL_CARDS.filter((card) => {
    if (reviewed.has(card.id)) return false;
    const next = state.nextReviewAt?.[card.id];
    if (typeof next === "number" && next > now) return false;
    return true;
  });
}

export function resetLeitnerSession(state: LeitnerState): LeitnerState {
  const nextReviewAt: Record<string, number> = {};
  for (const card of RECALL_CARDS) nextReviewAt[card.id] = 0;
  return { ...state, reviewedIds: [], nextReviewAt };
}

const RECALL_ALIASES: Record<string, string[]> = {
  mitochondrion: ["mitochondria", "mitochondrion"],
  mitochondria: ["mitochondria", "mitochondrion"],
  alveoli: ["alveoli", "alveolus"],
  alveolus: ["alveoli", "alveolus"],
  nucleus: ["nucleus", "nuclei"],
  nuclei: ["nucleus", "nuclei"],
  ribosome: ["ribosome", "ribosomes"],
  femur: ["femur", "femurs"],
};

export function normalizeRecallAnswer(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/^(a|an|the)\s+/i, "")
    .replace(/\s+/g, " ");
}

function levenshtein(a: string, b: string) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const rows = Array.from({ length: a.length + 1 }, (_, i) => i);
  for (let j = 1; j <= b.length; j++) {
    let prev = rows[0];
    rows[0] = j;
    for (let i = 1; i <= a.length; i++) {
      const temp = rows[i];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i] = Math.min(rows[i] + 1, rows[i - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return rows[a.length];
}

function pluralStem(value: string) {
  if (value.endsWith("ies") && value.length > 4) return `${value.slice(0, -3)}y`;
  if (value.endsWith("ses") && value.length > 4) return value.slice(0, -2);
  if (value.endsWith("s") && !value.endsWith("ss") && value.length > 3) return value.slice(0, -1);
  return value;
}

export function recallAnswersMatch(response: string, answer: string) {
  const given = normalizeRecallAnswer(response);
  const target = normalizeRecallAnswer(answer);
  if (!given) return false;
  if (given === target) return true;
  const givenAliases = new Set([given, pluralStem(given), ...(RECALL_ALIASES[given] ?? [])]);
  const targetAliases = new Set([target, pluralStem(target), ...(RECALL_ALIASES[target] ?? [])]);
  for (const item of givenAliases) {
    if (targetAliases.has(item)) return true;
  }
  if (target.length >= 5 && levenshtein(given, target) <= 1) return true;
  for (const alias of targetAliases) {
    if (alias.length >= 5 && levenshtein(given, alias) <= 1) return true;
  }
  return false;
}

export function gradeRecall(state: LeitnerState, cardId: string, response: string, now = Date.now()) {
  const card = RECALL_CARDS.find((item) => item.id === cardId);
  if (!card) throw new RangeError("Unknown recall card");
  const correct = recallAnswersMatch(response, card.answer);
  const current = state.box[cardId] ?? 1;
  const nextBox = correct ? Math.min(5, current + 1) : 1;
  const streak = correct ? state.streak + 1 : 0;
  const xp = correct ? 8 + Math.min(6, streak) : 0;
  const delayMs = correct ? nextBox * 60_000 : 15_000;
  const reviewedIds = [...new Set([...(state.reviewedIds ?? []), cardId])];
  return {
    card,
    correct,
    explanation: correct
      ? `Yes. ${card.answer} is the target. This card moves to box ${nextBox}.`
      : `Not yet. ${card.hint} The answer is ${card.answer}. The card returns to box 1.`,
    state: {
      box: { ...state.box, [cardId]: nextBox },
      streak,
      xp: state.xp + xp,
      reviewedIds,
      nextReviewAt: { ...(state.nextReviewAt ?? {}), [cardId]: now + delayMs },
    },
    xp,
  };
}

export function bodyHuntPrompt(structureId: string) {
  const structure = lookupStructure(structureId);
  if (!structure) return null;
  return {
    id: structure.id,
    prompt: `Find the ${structure.name}.`,
    hint: structure.function,
  };
}

export function gradeBodyHunt(targetId: string, pickedId: string) {
  const target = lookupStructure(targetId);
  const picked = lookupStructure(pickedId);
  const correct = Boolean(target && picked && target.id === picked.id);
  return {
    correct,
    explanation: correct
      ? `Yes. That is the ${target?.name}.`
      : `Not yet. Look for the ${target?.name ?? "named part"}.`,
  };
}

export function cellMatchPrompt(organelleId: string) {
  const organelle = lookupOrganelle(organelleId);
  if (!organelle) return null;
  return {
    id: organelle.id,
    prompt: `Which part ${organelle.function.charAt(0).toLowerCase()}${organelle.function.slice(1)}`,
    answer: organelle.name,
  };
}

export function gradeCellMatch(targetId: string, pickedId: string) {
  const target = lookupOrganelle(targetId);
  const picked = lookupOrganelle(pickedId);
  const correct = Boolean(target && picked && target.id === picked.id);
  return {
    correct,
    explanation: correct
      ? `Yes. ${target?.name} does that job.`
      : `Not yet. That job belongs to the ${target?.name ?? "named part"}.`,
  };
}

export function biologyCoach(selection: { kind: "structure" | "organelle" | "case"; id: string } | null, lastExplanation?: string) {
  if (lastExplanation) return `Coach: ${lastExplanation} Say the pathway out loud before you tap the next clue.`;
  if (!selection) return "Coach: pick a layer or an organelle, tap one structure, and name its job before you read the clinical note.";
  if (selection.kind === "organelle") {
    const organelle = lookupOrganelle(selection.id);
    if (!organelle) return "Coach: that organelle is not on the cell map.";
    return `Coach: ${organelle.name} — ${organelle.function} Clinical tie-in: ${organelle.clinical}`;
  }
  if (selection.kind === "structure") {
    const structure = lookupStructure(selection.id);
    if (!structure) return "Coach: that structure is not on this layer.";
    return `Coach: ${structure.name} belongs to the ${structure.layer} layer. ${structure.function}`;
  }
  const item = diagnosticCaseById(selection.id);
  if (!item) return "Coach: pick a case from the list.";
  return `Coach: read every clue before you choose. Ask which structure would have to fail to produce: ${item.clues[0]}.`;
}
