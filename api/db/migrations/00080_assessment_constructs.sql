-- +goose Up
-- N5b (docs/curriculum-ncdc.md section 11): the assessment constructs of each Advanced Secondary subject whose 2026
-- assessment guideline is held, stored with Curriculum 2025: the number, the name and description from the
-- guideline's linkage table (section 1.2), the assessment objective it is drawn from (section 1.1) and the pages.
-- A construct the guideline names another way elsewhere keeps that name as a note (NR12). Where a guideline prints
-- another number of constructs than the Assessment Framework's Table 1 counts, the guideline's are stored (NR14):
-- Agriculture prints four (Table 1 counts three) and Food and Nutrition three (Table 1 counts four), its third
-- drawn from two objectives. Economics' third objective is taken from its linkage table, since section 1.1 drops a
-- word ("that support economic, with"). Topics are linked to their constructs by the syllabus import.
CREATE TABLE curriculum_assessment_constructs (
    id                 bigserial PRIMARY KEY,
    version_id         bigint   NOT NULL REFERENCES curriculum_curriculumversion(id) ON DELETE CASCADE,
    subject_id         bigint   NOT NULL REFERENCES curriculum_subject(id) ON DELETE CASCADE,
    number             smallint NOT NULL CHECK (number BETWEEN 1 AND 12),
    name               text     NOT NULL CHECK (length(name) BETWEEN 1 AND 300),
    other_name         text     NOT NULL DEFAULT '' CHECK (length(other_name) <= 300),
    description        text     NOT NULL CHECK (length(description) BETWEEN 1 AND 1000),
    objective          text     NOT NULL CHECK (length(objective) BETWEEN 1 AND 1500),
    source_document_id bigint   REFERENCES curriculum_source_documents(id) ON DELETE SET NULL,
    pages              text     NOT NULL CHECK (length(pages) BETWEEN 1 AND 40),
    UNIQUE (version_id, subject_id, number)
);

CREATE TABLE curriculum_topic_constructs (
    topic_id     bigint NOT NULL REFERENCES curriculum_topic(id) ON DELETE CASCADE,
    construct_id bigint NOT NULL REFERENCES curriculum_assessment_constructs(id) ON DELETE CASCADE,
    PRIMARY KEY (topic_id, construct_id)
);
CREATE INDEX curriculum_topic_constructs_construct ON curriculum_topic_constructs (construct_id);

CREATE TEMP TABLE seed_constructs (subject text, guideline text, number smallint, name text, other_name text,
    description text, objective text, pages text) ON COMMIT DROP;
INSERT INTO seed_constructs VALUES
  -- Agriculture Assessment Guidelines, pp. 1–3
  ('AGR', 'ncdc-asc-agriculture-guidelines-2026', 1, 'Animal production', '',
   'Produce farm animals scientifically, sustainably and profitably for the market.',
   'AO1: Design and implement a scientifically sound and sustainable farm animal production system that meets market requirements in order to earn profit.', '1–3'),
  ('AGR', 'ncdc-asc-agriculture-guidelines-2026', 2, 'Crop production', '',
   'Produce crops scientifically, sustainably and profitably for the market.',
   'AO2: Design and implement a scientific crop production system to earn profit.', '1–3'),
  ('AGR', 'ncdc-asc-agriculture-guidelines-2026', 3, 'Value addition for the market', '',
   'Transform animal and animal products scientifically and sustainably for the market.',
   'AO3: Develop and implement value-addition to animal and animal products to earn profit.', '1–3'),
  ('AGR', 'ncdc-asc-agriculture-guidelines-2026', 4, 'Agricultural biology of crops and animals', '',
   'Apply biological principles to crop and animal production to manage agricultural resources sustainably.',
   'AO4: Implement biological principles to crops and animals for productivity.', '1–3'),
  -- Biology Assessment Guidelines, pp. 1–4
  ('BIO', 'ncdc-asc-biology-guidelines-2026', 1, 'Cellular Organisation, Respiration, and Molecular Analysis', '',
   'Investigating the structure of cells, tissues, and levels of organisation, the roles of biomolecules (water, lipids, proteins, and nucleic acids), and processes of ATP production, cell division, protein synthesis, and genetic manipulation, by analysing how they interact to sustain life, and then ethically applying biological principles in genetic technologies and health improvement.',
   'AO1: Evaluate the significance of the interactions that sustain life and energy production by analysing the structure of cells and tissues, the roles of biomolecules (water, lipids, proteins, and nucleic acids), and the processes of ATP production, cell division, and protein synthesis, to apply these biological principles to challenges in genetic technologies and health improvement.', '1–4'),
  ('BIO', 'ncdc-asc-biology-guidelines-2026', 2, 'Plant physiology and adaptation', '',
   'Evaluating plant structure and physiology by analysing structural adaptations and photosynthetic pathway differences in C₃ and C₄, plant adaptations (to water availability), environmental influence on photosynthesis, growth, photoperiodism, and the hormonal control of growth, to promote sustainable agricultural practices that improve crop yield and food security.',
   'AO2: Evaluate plant structure and physiology by analysing structural adaptations and photosynthetic pathways in C₃ and C₄, environmental influences on photosynthesis, plant adaptations (to water availability), growth, photoperiodism, and the hormonal control of growth, to promote sustainable agricultural practices that improve crop yield and food security.', '1–4'),
  ('BIO', 'ncdc-asc-biology-guidelines-2026', 3, 'Analysis of animal systems and behaviours in adapting to environmental changes for health, survival, and welfare', 'Organismal systems and homeostasis',
   'Evaluating the structure and physiology of animal sensory organs and systems (circulatory, nervous, immune, and homeostatic) by analysing blood circulation, gas transport, immunity (vaccination and allergies), neural transmission, sensory perception, homeostatic control, and how adaptive behaviours support survival to make informed health decisions and promote animal welfare.',
   'AO3: Evaluate the structure and physiology of animal sensory organs and systems (circulatory, nervous, immune, and homeostatic) by analysing blood circulation, gas transport, immunity (vaccination and allergies), neural transmission, sensory perception, homeostatic control, and the role of adaptive behaviours in survival, to make informed health decisions and promote animal welfare.', '1–4'),
  ('BIO', 'ncdc-asc-biology-guidelines-2026', 4, 'Genetic, evolutionary, and ecological dynamics', '',
   'Evaluating inheritance patterns, evolutionary mechanisms, and ecological interactions by analysing Mendelian and non-Mendelian genetics, species evolution, speciation, resistance, extinction, population dynamics, ecosystem balance, and carbon emissions, to inform sustainable strategies for managing invasive species, promoting food security, and mitigating climate change.',
   'AO4: Evaluate the principles of genetics, evolutionary mechanisms, and ecological interactions by analysing Mendelian and non-Mendelian genetics, species evolution, speciation, resistance, extinction, population dynamics, ecosystem balance, and carbon emissions, to create sustainable strategies for managing invasive species, enhancing food security, and mitigating climate change.', '1–4'),
  -- Chemistry Assessment Guidelines, pp. 1–3
  ('CHE', 'ncdc-asc-chemistry-guidelines-2026', 1, 'Foundations of atomic structure, bonding and periodicity of elements', '',
   'Applying knowledge of atomic and molecular structures to interpret periodic trends and chemical reactivity.',
   'AO1: Demonstrate understanding of atomic and molecular structures, periodic trends and patterns of chemical reactivity across the Periodic Table.', '1–3'),
  ('CHE', 'ncdc-asc-chemistry-guidelines-2026', 2, 'Structure, reactivity and applications of organic molecules', '',
   'Explore, predict, and apply the structure, reactivity, and transformation pathways of organic compounds to explain natural processes and support innovation in real-world chemical contexts.',
   'AO2: Analyse the structure, reactivity, and transformation pathways of organic compounds to predict chemical behaviour, explain natural processes, and propose solutions in real-world and innovative chemical contexts.', '1–3'),
  ('CHE', 'ncdc-asc-chemistry-guidelines-2026', 3, 'Thermochemistry, Electrochemistry and Reaction Kinetics', '',
   'Apply the principles of thermochemistry, electrochemistry, and reaction kinetics to explain, predict, and control chemical processes by relating energy changes, electron transfer, and the rate of reaction in real-life and industrial contexts.',
   'AO3: Apply the principles of thermochemistry, electrochemistry, and reaction kinetics to explain, predict, and control chemical processes by relating energy changes, electron transfer, and the rate of reaction in real-life and industrial contexts.', '1–3'),
  ('CHE', 'ncdc-asc-chemistry-guidelines-2026', 4, 'Stoichiometry, Chemical Equilibria Systems', '',
   'Apply quantitative chemical principles to analyse, model and predict the amounts of substances, principles of chemical and physical equilibria to interpret, predict and evaluate the behaviour of chemical systems in industrial and real-world contexts.',
   'AO4: Apply quantitative chemical principles to analyse, model and predict the amounts of substances, principles of chemical and physical equilibria to interpret, predict and evaluate the behaviour of chemical systems in industrial and real-world contexts.', '1–3'),
  -- Christian Religious Education Assessment Guidelines, pp. 1–3
  ('CRE', 'ncdc-asc-cre-guidelines-2026', 1, 'Man’s covenant relationship with God and honest faith and worship across all situations, drawn from the Pentateuch, Psalms, and Job, for living according to God’s purpose', '',
   'Analysing covenant-minded living by exploring honest faith and worship across life’s situations and values grounded in the Pentateuch, Psalms, and Job, for shaping a purpose-driven journey with God.',
   'AO1: Interpret covenantal themes and faith practices from the Pentateuch, Psalms, and Job, and demonstrate how these texts inform a resilient, worship-centred lifestyle in pursuit of God’s purpose.', '1–3'),
  ('CRE', 'ncdc-asc-cre-guidelines-2026', 2, 'God’s character through the priestly, prophetic, and kingly offices in ancient Israel for servant leadership marked by wise governance', '',
   'Applying the expression of God’s character through the priestly, prophetic, and kingly roles in ancient Israel, for servant leadership in present-day life.',
   'AO2: Assess the learner’s understanding of the functions and qualities of priestly, prophetic, and kingly figures in ancient Israel and their ability to apply these insights to demonstrate servant leadership rooted in faith, justice, and humility.', '1–3'),
  ('CRE', 'ncdc-asc-cre-guidelines-2026', 3, 'The identity of Jesus according to the Gospels of Mark and John, the letters of Paul, James, and Peter, and the Early Church, for active and quiet witness in everyday life', '',
   'Analysing the unique identity of Jesus as represented in the Gospels of Mark and John, the Early Church, and the Epistles of Paul, James, and Peter, for a lifestyle of quiet and active Gospel witness.',
   'AO3: Interpret the scriptural texts of Jesus in Mark and John, the Early Church, and letters of Paul, James, and Peter, and ways in which they inform Gospel witness in daily life.', '1–3'),
  ('CRE', 'ncdc-asc-cre-guidelines-2026', 4, 'The African Traditional, Contemporary, and biblical perspectives on social relationships and stewardship of the earth for a lifestyle rooted in cultural and biblical discernment', '',
   'Assessing insights from African Traditional, Contemporary, and biblical worldviews to wisely address real-world challenges in relationships and stewardship of creation.',
   'AO4: Interpret and synthesise teachings from African Traditional, Contemporary, and biblical worldviews in making ethical decisions, fostering healthy social relations, and stewarding the world.', '1–3'),
  ('CRE', 'ncdc-asc-cre-guidelines-2026', 5, 'The Traditional African, contemporary, and biblical principles to nurture civic responsibility for peace and harmony at personal, national, and international levels', '',
   'Evaluating civic responsibility from the Traditional African, contemporary, and biblical perspectives, for commitment to peace-building on personal, national, and international levels.',
   'AO5: Interpret and apply ethical principles from Traditional African, contemporary, and biblical teachings in addressing issues of justice, civic engagement, and global peace building, demonstrating a commitment to responsible living in diverse contexts.', '1–3'),
  -- Clothing and Textile Assessment Guidelines, pp. 1–3
  ('CT', 'ncdc-asc-clothing-textile-guidelines-2026', 1, 'Development of Textiles Industry, Quality Assurance and Marketing', '',
   'Understanding the evolution, structure, sustainability practices, and marketing dynamics of the textile, clothing, and fashion industry to support production of competitive, high-quality products.',
   'AO1: Analyse the structure and development of the textile, clothing, and fashion industry, apply quality assurance principles, and develop marketing strategies to produce competitive and sustainable textile products.', '1–3'),
  ('CT', 'ncdc-asc-clothing-textile-guidelines-2026', 2, 'Appreciate textile science and design foundations', '',
   'Application and integration of textile science, fabric formation processes, and design principles in the production of sustainable, culturally responsive textile products that reflect contemporary fashion trends, heritage, and diversity.',
   'AO2: Apply knowledge of textile materials, fabric formation processes, and design principles to analyse, evaluate, and develop sustainable and culturally responsive textile products.', '1–3'),
  ('CT', 'ncdc-asc-clothing-textile-guidelines-2026', 3, 'Construction of garments and soft furnishings', '',
   'Apply pattern making and sewing techniques in the construction of garments and soft furnishings that meet functional and aesthetic requirements.',
   'AO3: Apply pattern-making and sewing techniques to construct garments and soft furnishings that meet specified functional, aesthetic, and quality requirements.', '1–3'),
  -- Economics Assessment Guidelines, pp. 1–3
  ('ECO', 'ncdc-asc-economics-guidelines-2026', 1, 'Resource Allocation', '',
   'Application of key economic concepts and analysis of data on market behaviour, household consumption, and fundamental economic problems to support informed decision-making and efficient resource allocation for personal and community development.',
   'AO1: Apply key economic concepts and analyse data on market behaviour, household consumption, and fundamental economic problems to make informed decisions and promote efficient resource allocation for personal and community development.', '1–3'),
  ('ECO', 'ncdc-asc-economics-guidelines-2026', 2, 'Economic Strategy', '',
   'Analysis and application of sustainable economic strategies related to economic growth, development theories, development strategies, and international trade.',
   'AO2: Analyse and apply sustainable economic strategies related to economic growth, including interpretation of development theories and strategies, and the promotion of international trade.', '1–3'),
  ('ECO', 'ncdc-asc-economics-guidelines-2026', 3, 'Economic Planning and Policy', '',
   'Analysis and interpretation of economic policies and trends that support economic stability in national income, money and banking, inflation, public finance and fiscal policy, and economic development planning.',
   'AO3: Analyse and interpret economic policies and trends that promote economic stability in money and banking, inflation, public finance and fiscal policy, national income, and development planning.', '1–3'),
  ('ECO', 'ncdc-asc-economics-guidelines-2026', 4, 'Population and Labour Dynamics for Production', '',
   'Examination of population growth, age structure, and labour force trends in relation to production capacity, and employment opportunities in Uganda.',
   'AO4: Examine population growth, age structure, and labour force trends in relation to production capacity and employment opportunities in Uganda.', '1–3'),
  -- Food and Nutrition Assessment Guidelines, pp. 1–3
  ('FN', 'ncdc-asc-food-nutrition-guidelines-2026', 1, 'Application of scientific principles in the food processing unit', 'Application of principles of science in the home',
   'Integration of scientific principles in the use of kitchen equipment, kitchen planning, refuse disposal, and sustainable use of energy.',
   'AO1: Apply scientific principles to ensure food safety, efficient use of equipment, and sustainable kitchen planning, waste management, and energy conservation in the food processing unit.', '1–3'),
  ('FN', 'ncdc-asc-food-nutrition-guidelines-2026', 2, 'Food value addition', '',
   'Application of the principles and methods of food processing and preservation to increase food safety, quality, shelf life, and economic value of food (fruits, vegetables, pulses, nuts, herbs, spices, meat, fish, poultry and milk).',
   'AO2: Evaluate the principles and methods of food processing and preservation in relation to food safety, quality, and shelf life.', '1–3'),
  ('FN', 'ncdc-asc-food-nutrition-guidelines-2026', 3, 'Nutrition and Meal Management', '',
   'Apply principles of nutrition to plan and prepare balanced meals that promote optimal health, prevent and manage nutritional imbalances, and support recovery and well-being among people with diverse nutritional needs while ensuring efficient use of resources.',
   'AO3: Apply nutrition knowledge to prevent and manage nutritional imbalances in order to promote health in the community. AO4: Apply principles of nutrition and meal management to assess nutritional needs and plan and prepare balanced meals that promote optimal health and well-being among diverse population groups while ensuring safe food practices and efficient use of resources.', '1–3'),
  -- Subsidiary ICT Assessment Guidelines, pp. 1–3
  ('SICT', 'ncdc-asc-ict-guidelines-2026', 1, 'Digital Content Creation', '',
   'Create professional digital content by critically analysing real-world problems, utilising digital productivity tools to enhance efficiency, and addressing societal needs.',
   'AO1: Create and deliver professional electronic documents with visual formats to effectively convey ideas and information.', '1–3'),
  ('SICT', 'ncdc-asc-ict-guidelines-2026', 2, 'ICT Systems Operation and Maintenance', '',
   'Operates a variety of ICTs, installs and maintains both hardware and software in compliance with acceptable standards to ensure the computer’s optimal functionality and performance.',
   'AO2: Use, maintain and troubleshoot ICT hardware and software systems to support personal and professional tasks.', '1–3'),
  ('SICT', 'ncdc-asc-ict-guidelines-2026', 3, 'Data and Information Management', '',
   'Critically collect, organise, analyse, present, and manage data for effective decision-making while adhering to ethical standards to solve real-world problems.',
   'AO3: Collect, organise, analyse, present, and manage data for effective decision-making while adhering to ethical standards to solve real-world problems.', '1–3'),
  ('SICT', 'ncdc-asc-ict-guidelines-2026', 4, 'Digital communication and emerging technologies', '',
   'Critically evaluate and ethically integrate emerging digital technologies, like AI, to solve contextualised problems, enhance collaboration, and secure information exchange within dynamic digital environments.',
   'AO4: Evaluate and ethically integrate emerging digital technologies like AI to solve contextualised problems, enhance collaboration, and secure information exchange within dynamic digital environments.', '1–3'),
  -- Literature Assessment Guidelines, pp. 1–2
  ('LIT', 'ncdc-asc-literature-guidelines-2026', 1, 'Appreciation of literary works', '',
   'Critiquing prose pieces, poems, drama texts, and novels to enhance language proficiency and for ethical edification and self-sustenance.',
   'AO1: Critique literary works, sample and prescribed texts, to evaluate how craft and context shape meaning.', '1–2'),
  ('LIT', 'ncdc-asc-literature-guidelines-2026', 2, 'Creation and production of original literary works', '',
   'Writing and producing prose pieces, a one-act drama text, and a short story to entertain, inform, and for ethical edification, self-sustenance, and national development.',
   'AO2: Create original compositions of literary works that apply these elements (craft and context) to develop a unique authorial voice.', '1–2'),
  -- Principal Mathematics Assessment Guidelines, pp. 1–3
  ('PMATH', 'ncdc-asc-principal-mathematics-guidelines-2026', 1, 'Algebra', '',
   'Applying algebraic principles to model and solve real-life problems and lead to informed decision making.',
   'AO1: Manipulate a wide range of algebraic expressions and equations, evaluate logical proofs and apply these skills to strategically solve real-world problems.', '1–3'),
  ('PMATH', 'ncdc-asc-principal-mathematics-guidelines-2026', 2, 'Geometry', '',
   'Applying geometric concepts and spatial reasoning to interpret relationships in mathematical and real-life contexts for informed problem solving.',
   'AO2: Perform transformations, reason logically, visualise spatial relationships in solving geometrical related challenges in real world.', '1–3'),
  ('PMATH', 'ncdc-asc-principal-mathematics-guidelines-2026', 3, 'Calculus', '',
   'Analysing and modelling of real-life situations involving rates of change, accumulation, and optimisation of resources.',
   'AO3: Apply analytical and numerical skills in mathematical modelling to solve real-life challenges involving rates of change, accumulation and optimisation for decision making.', '1–3'),
  ('PMATH', 'ncdc-asc-principal-mathematics-guidelines-2026', 4, 'Data analysis and probability', '',
   'Analysing data and applying probability models to make informed decisions and predictions in personal, academic, and societal contexts.',
   'AO4: Predict future trends by analysing and interpreting statistical data using principles of statistics and probability to make reasonable conclusions.', '1–3'),
  ('PMATH', 'ncdc-asc-principal-mathematics-guidelines-2026', 5, 'Mechanics', '',
   'Analysing the effect of forces on bodies in motion or at rest, interpreting motion patterns and predict object behaviour and use it to solve real-world kinematic problems.',
   'AO5: Apply principles of statics and dynamics to analyse and solve real-world problems involving state of motion of bodies, and to predict their behaviours.', '1–3');

INSERT INTO curriculum_assessment_constructs (version_id, subject_id, number, name, other_name, description, objective,
    source_document_id, pages)
SELECT v.id, subj.id, s.number, s.name, s.other_name, s.description, s.objective, d.id, s.pages
FROM seed_constructs s
JOIN curriculum_subject subj ON subj.code = s.subject
JOIN curriculum_source_documents d ON d.code = s.guideline
JOIN curriculum_curriculumversion v ON v.version_label = 'Curriculum 2025'
JOIN curriculum_educationlevel el ON el.id = v.education_level_id AND el.name = 'Advanced Secondary'
JOIN curriculum_curriculumtrack t ON t.id = el.track_id AND t.name = 'NCDC'
JOIN curriculum_country c ON c.id = t.country_id AND c.code = 'UG'
ON CONFLICT (version_id, subject_id, number) DO NOTHING;

-- +goose Down
DROP TABLE curriculum_topic_constructs;
DROP TABLE curriculum_assessment_constructs;
