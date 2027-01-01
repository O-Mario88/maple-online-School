/**
 * The Skill Tree samples of Daniel's four Senior Three subjects whose NCDC syllabus Maple holds, as the real app draws
 * them (progress/skill-tree-data.ts): the subject's first topic is the root, the next four its branches, and a branch's key
 * skills are the topic's learning outcomes, word for word as the syllabus has them (the seeder refuses any other). The
 * levels are the ones his teacher recorded; seed-design stores them as marked Activities of Integration.
 */
import type { CbcLevel, Leaf, SkillTree } from '@/lib/progress';

/** A learning outcome with the CBC level its teacher recorded, or none yet. */
const o = (id: string, name: string, level?: CbcLevel): Leaf => ({ id, name, percent: null, ...(level ? { level } : {}) });

interface SubjectSample {
  tree: SkillTree;
  /** Every outcome of the subject's year, on the tree or not. */
  total: number;
}

export const mathematics: SubjectSample = {
  total: 71,
  tree: {
    root: { id: 's3-math-01', name: 'Equation of a Straight Line', done: 0, total: 5, percent: null },
    topics: [
      {
        id: 's3-math-02',
        name: 'Trigonometry 1',
        done: 2,
        total: 4,
        percent: null,
        prereq: [],
        leaves: [
          o('s3-math-02-a', 'Derive sine, cosine and tangent functions from the unit circle.'),
          o('s3-math-02-b', 'Read and uses calculators to find values of trigonometric functions.', 'demonstrating'),
          o('s3-math-02-c', 'Use sine, cosine and tangent in calculating lengths of sides and angles of right-angled triangles.', 'demonstrating'),
          o('s3-math-02-d', 'Find angles of elevation and depression.', 'developing'),
        ],
      },
      {
        id: 's3-math-03',
        name: 'Data Collection and Display',
        done: 1,
        total: 8,
        percent: null,
        prereq: [],
        leaves: [
          o('s3-math-03-a', 'Understand mode, mean and median, as measures of location/central tendency and knows how to find them and when to use them.'),
          o('s3-math-03-b', 'Understand range as a measure of dispersion/spread and how to find it.'),
          o('s3-math-03-c', 'Draw and use frequency tables for ungrouped data.'),
          o('s3-math-03-d', 'Draw and use frequency tables for grouped data.'),
          o('s3-math-03-e', 'Estimate measures of location and dispersion for grouped data.', 'demonstrating'),
          o('s3-math-03-f', 'Calculate the mean using an assumed mean.'),
          o('s3-math-03-g', 'Draw a histogram with equal class intervals and uses it to estimate the mode.', 'developing'),
          o('s3-math-03-h', 'Draw a cumulative frequency curve (ogive) and uses it to estimate the median.', 'further_practice'),
        ],
      },
      {
        id: 's3-math-04',
        name: 'Vectors',
        done: 0,
        total: 6,
        percent: null,
        prereq: [],
        leaves: [
          o('s3-math-04-a', 'Describe position vectors geometrically and as column vectors.'),
          o('s3-math-04-b', 'Find the vector of a directed line segment when position vectors of the end points are known.'),
          o('s3-math-04-c', 'Find the position vector of the mid-point of a line segment.', 'developing'),
          o('s3-math-04-d', 'Use vector method to divide a line proportionately internally and externally.', 'further_practice'),
          o('s3-math-04-e', 'Use vectors to show parallelism.', 'developing'),
          o('s3-math-04-f', 'Use vector methods to show co-linearity.', 'further_practice'),
        ],
      },
      {
        id: 's3-math-05',
        name: 'Ratio and Proportion',
        done: 0,
        total: 4,
        percent: null,
        prereq: [],
        leaves: [
          o('s3-math-05-a', 'Understand and apply equivalent ratios.'),
          o('s3-math-05-b', 'Understand and apply direct and inverse proportional reasoning.'),
          o('s3-math-05-c', 'Understand and apply ratio, proportion and scale.'),
          o('s3-math-05-d', 'Draw and interpret the line of best fit when looking for a relationship in bivariate data on a scatter graph.'),
        ],
      },
    ],
  },
};

export const biology: SubjectSample = {
  total: 52,
  tree: {
    root: { id: 's3-bio-01', name: 'Gaseous Exchange', done: 0, total: 6, percent: null },
    topics: [
      {
        id: 's3-bio-02',
        name: 'Aerobic and Anaerobic Respiration',
        done: 0,
        total: 8,
        percent: null,
        prereq: [],
        leaves: [
          o('s3-bio-02-a', 'Appreciate the importance of the process of respiration (both aerobic and anaerobic).'),
          o('s3-bio-02-b', 'Understand and outline the process and site of aerobic respiration.'),
          o('s3-bio-02-c', 'Appreciate the relationship between plants and animals in relation to aerobic respiration and photosynthesis.'),
          o('s3-bio-02-d', 'Understand circumstances in which organisms including humans use anaerobic respiration.'),
          o('s3-bio-02-e', 'Understand and outline the process of anaerobic respiration.'),
          o('s3-bio-02-f', 'Carry out investigations to find the products of anaerobic respiration in plants and animals.'),
          o('s3-bio-02-g', 'Understand some applications of anaerobic respiration in everyday life.'),
          o('s3-bio-02-h', 'Compare aerobic with anaerobic respiration.'),
        ],
      },
      {
        id: 's3-bio-03',
        name: 'Excretion in Animals',
        done: 0,
        total: 6,
        percent: null,
        prereq: [],
        leaves: [
          o('s3-bio-03-a', 'Appreciate the need to remove unwanted substances from the bodies of living organisms.'),
          o('s3-bio-03-b', 'Understand the process of excretion in humans, including the loss of waste products in sweat, urine and through breathing.'),
          o('s3-bio-03-c', 'Understand and explain how and why the human body reacts to raised levels of carbon dioxide.'),
          o('s3-bio-03-d', 'Identify the causes, symptoms and treatment of kidney failure.'),
          o('s3-bio-03-e', 'Understand the need for tests to determine the presence of glucose and protein in urine, and explain the significance of the tests.'),
          o('s3-bio-03-f', 'Recognise the need for proper disposal of human waste; e.g. urine.'),
        ],
      },
      {
        id: 's3-bio-04',
        name: 'Chemical Coordination in Humans',
        done: 0,
        total: 4,
        percent: null,
        prereq: [],
        leaves: [
          o('s3-bio-04-a', 'Differentiate between hormones and enzymes.'),
          o('s3-bio-04-b', 'Know and understand the effects of various hormones in the human body.'),
          o('s3-bio-04-c', 'Know and describe the causes and symptoms of common hormonal disorders/diseases (diabetes, goitre and osteoporosis) in humans.'),
          o('s3-bio-04-d', 'Appreciate the role of diet in managing hormonal disorders/diseases in humans.'),
        ],
      },
      {
        id: 's3-bio-05',
        name: 'Nervous Coordination in Humans',
        done: 0,
        total: 7,
        percent: null,
        prereq: [],
        leaves: [
          o('s3-bio-05-a', 'Understand how the nervous system (brain, spinal cord, and nerves) extends to all parts of the body and has sensory and motor functions.'),
          o('s3-bio-05-b', 'Identify the parts of the brain (cerebrum, cerebellum, medulla oblongata, pituitary gland and hypothalamus) and describe the role of the parts.'),
          o('s3-bio-05-c', 'Understand the concept of reflex action, identify the five components and explain their functions.'),
          o('s3-bio-05-d', 'Differentiate between voluntary and involuntary responses.'),
          o('s3-bio-05-e', 'Distinguish between substance/drug use and abuse.'),
          o('s3-bio-05-f', 'Know the common substances and drugs abused in Uganda and understand the physiological, social and economic effects of substance and drug abuse.'),
          o('s3-bio-05-g', 'Understand how to prevent, control and avoid involvement in substance and drug abuse.'),
        ],
      },
    ],
  },
};

export const chemistry: SubjectSample = {
  total: 32,
  tree: {
    root: { id: 's3-che-01', name: 'Carbon in Life', done: 0, total: 10, percent: null },
    topics: [
      {
        id: 's3-che-02',
        name: 'Structures and Bonds',
        done: 0,
        total: 8,
        percent: null,
        prereq: [],
        leaves: [
          o('s3-che-02-a', 'Understand that atoms are the building blocks from which all matter is made.'),
          o('s3-che-02-b', 'Understand the terms element, atom, molecule and compound, and appreciate how they are related.'),
          o('s3-che-02-c', 'Understand how atoms of different elements differ in their subatomic structure.'),
          o('s3-che-02-d', 'Appreciate that atoms are made up of subatomic particles and know the properties of these particles.'),
          o('s3-che-02-e', 'Understand the terms relative atomic mass, proton number, nucleon number and isotopes.'),
          o('s3-che-02-f', 'Understand and appreciate that the atoms of elements join together to form compounds.'),
          o('s3-che-02-g', 'Understand the processes involved in the formation of ionic, covalent and metallic bonds.'),
          o('s3-che-02-h', 'Recognise the difference in the physical properties of ionic and covalent compounds and relate them to their bonding.'),
        ],
      },
      {
        id: 's3-che-03',
        name: 'Formulae, Stoichiometry and Mole Concept',
        done: 0,
        total: 7,
        percent: null,
        prereq: [],
        leaves: [
          o('s3-che-03-a', 'Understand the concepts of relative atomic mass and relative molecular mass.'),
          o('s3-che-03-b', 'Analyse the relationship between the number of moles and the number of particles.'),
          o('s3-che-03-c', 'Analyse the relationship between the number of moles of a substance and its mass.'),
          o('s3-che-03-d', 'Analyse the relationship between the number of moles of a gas and its volume.'),
          o('s3-che-03-e', 'Synthesise chemical formulae.'),
          o('s3-che-03-f', 'Interpret chemical equations.'),
          o('s3-che-03-g', 'Practise scientific attitudes and values in investigating matter.'),
        ],
      },
      {
        id: 's3-che-04',
        name: 'Properties and Structures of Substances',
        done: 0,
        total: 3,
        percent: null,
        prereq: [],
        leaves: [
          o('s3-che-04-a', 'Understand the atomic, molecular and ionic structures of different materials or substances.'),
          o('s3-che-04-b', 'Understand that the different physical properties of materials, such as density, appearance, hardness and melting point, depend on their atomic, molecular and ionic structures.'),
          o('s3-che-04-c', 'Understand and appreciate how the properties of common materials relate to their uses.'),
        ],
      },
      {
        id: 's3-che-05',
        name: 'Fossil Fuels',
        done: 0,
        total: 1,
        percent: null,
        prereq: [],
        leaves: [
          o('s3-che-05-a', 'Understand the types and origins of fossil fuels and why they can be used as sources of energy and useful materials.'),
        ],
      },
    ],
  },
};

export const physics: SubjectSample = {
  total: 32,
  tree: {
    root: { id: 's3-phy-01', name: 'Linear and Non-linear Motion', done: 0, total: 9, percent: null },
    topics: [
      {
        id: 's3-phy-02',
        name: 'Refraction, Dispersion and Colour',
        done: 0,
        total: 6,
        percent: null,
        prereq: [],
        leaves: [
          o('s3-phy-02-a', 'Understand that light may be refracted as it passes from one medium to another and that this has both consequences and uses.'),
          o('s3-phy-02-b', 'Understand the concept of refractive index.'),
          o('s3-phy-02-c', 'Understand the concept of total internal reflection.'),
          o('s3-phy-02-d', 'Know that white light can be split into coloured light by refraction.'),
          o('s3-phy-02-e', 'Know that white light results from the superimposition of light of all colours of the visible spectrum.'),
          o('s3-phy-02-f', 'Determine the refractive index of glass.'),
        ],
      },
      {
        id: 's3-phy-03',
        name: 'Lenses and Optical Instruments',
        done: 0,
        total: 2,
        percent: null,
        prereq: [],
        leaves: [
          o('s3-phy-03-a', 'Know the properties of converging and diverging lenses, and how they are used in everyday life.'),
          o('s3-phy-03-b', 'Understand how lenses are used in optical systems such as the magnifying glass, correcting sight in the human eye and camera lenses.'),
        ],
      },
      {
        id: 's3-phy-04',
        name: 'General Wave Properties',
        done: 0,
        total: 3,
        percent: null,
        prereq: [],
        leaves: [
          o('s3-phy-04-a', 'Understand that energy is transferred by waves, and these may be transverse or longitudinal.'),
          o('s3-phy-04-b', 'Know and use the relationship between velocity, frequency and wavelength.'),
          o('s3-phy-04-c', 'Understand the propagation, properties and uses of electromagnetic waves, and that white light is a mixture of frequencies but light from a laser is a single frequency.'),
        ],
      },
      {
        id: 's3-phy-05',
        name: 'Sound Waves',
        done: 0,
        total: 1,
        percent: null,
        prereq: [],
        leaves: [
          o('s3-phy-05-a', 'Understand that sound is an example of a wave form that requires a medium through which to travel, and determine its velocity in air by the echo method.'),
        ],
      },
    ],
  },
};
