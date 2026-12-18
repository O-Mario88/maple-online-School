/**
 * Maple Command › Curriculum review in design builds: Primary's resources as the API answers them
 * (GET /api/v1/curriculum/alignment/levels/{id}/), none reviewed yet, as the seeded library holds them.
 */
import type { AlignmentLevelPage } from '@/lib/curriculum/alignment';

export const alignmentLevel: AlignmentLevelPage = {
  level: {
    id: 1,
    name: 'Primary',
    curriculum: {
      id: 2,
      name: 'Uganda Primary (P4–P7) — Maple Competency-Based Adaptation',
      short_name: 'Maple Primary CBC adaptation'
    }
  },
  counts: {
    aligned: 0,
    archived: 0,
    legacy: 0,
    misclassified: 0,
    partially_aligned: 0,
    supplementary: 0,
    unverified: 14
  },
  total: 14,
  page: 1,
  page_size: 50,
  resources: [
    {
      kind: 'items',
      id: '6ed8057d-d3b7-4382-b540-d4a10681821b',
      title: 'English for Primary 6 (Maple CBC)',
      type: 'textbook',
      class_name: 'P6',
      subject_name: 'English',
      status: 'unverified',
      paper_label: '',
      mappings: 0,
      reviewed_at: null
    },
    {
      kind: 'items',
      id: 'd5f3082e-bc85-4ce8-948d-d632bbc22f1e',
      title: 'Fractions and Decimals',
      type: 'textbook',
      class_name: 'P6',
      subject_name: 'Mathematics',
      status: 'unverified',
      paper_label: '',
      mappings: 0,
      reviewed_at: null
    },
    {
      kind: 'items',
      id: '4210226b-fe74-4391-86c9-80bb05a7b4c9',
      title: 'Integrated Science Learner’s Book 6',
      type: 'textbook',
      class_name: 'P6',
      subject_name: 'Integrated Science',
      status: 'unverified',
      paper_label: '',
      mappings: 0,
      reviewed_at: null
    },
    {
      kind: 'items',
      id: 'a191ff7d-fa3e-49ef-ab93-60487ef679cc',
      title: 'Integrated Science: Matter & Energy (P7)',
      type: 'textbook',
      class_name: 'P7',
      subject_name: 'Integrated Science',
      status: 'unverified',
      paper_label: '',
      mappings: 0,
      reviewed_at: null
    },
    {
      kind: 'items',
      id: '3a347f92-c4f1-4a0c-8a00-5671d763c5be',
      title: 'Key Points',
      type: 'document',
      class_name: 'P7',
      subject_name: 'Mathematics',
      status: 'unverified',
      paper_label: '',
      mappings: 0,
      reviewed_at: null
    },
    {
      kind: 'items',
      id: '992444fd-27a9-4807-95a2-0e26561d7069',
      title: 'Module Notes',
      type: 'notes',
      class_name: 'P7',
      subject_name: 'Mathematics',
      status: 'unverified',
      paper_label: '',
      mappings: 0,
      reviewed_at: null
    },
    {
      kind: 'items',
      id: '2625d1d0-8c8a-46eb-b8d1-44c1949cc367',
      title: 'Practice Questions',
      type: 'worksheet',
      class_name: 'P7',
      subject_name: 'Mathematics',
      status: 'unverified',
      paper_label: '',
      mappings: 0,
      reviewed_at: null
    },
    {
      kind: 'items',
      id: 'b6f8e020-27cc-436c-8f3f-b35b0809fa9d',
      title: 'Primary Mathematics Learner’s Book 6',
      type: 'textbook',
      class_name: 'P6',
      subject_name: 'Mathematics',
      status: 'unverified',
      paper_label: '',
      mappings: 0,
      reviewed_at: null
    },
    {
      kind: 'items',
      id: '75fa72dc-635b-4063-b001-3dd2a6fccde3',
      title: 'Religious Education: Faith & Community (P4)',
      type: 'other',
      class_name: 'P4',
      subject_name: 'Religious Education',
      status: 'unverified',
      paper_label: '',
      mappings: 0,
      reviewed_at: null
    },
    {
      kind: 'items',
      id: '02f5c5fe-5063-4279-8caf-026a0820af15',
      title: 'Social Studies: Our Uganda (P6)',
      type: 'textbook',
      class_name: 'P6',
      subject_name: 'Social Studies',
      status: 'unverified',
      paper_label: '',
      mappings: 0,
      reviewed_at: null
    },
    {
      kind: 'items',
      id: 'a2988133-795c-4946-b966-a50b7bb9ba2e',
      title: 'Social Studies: Peoples of Uganda (P5)',
      type: 'textbook',
      class_name: 'P5',
      subject_name: 'Social Studies',
      status: 'unverified',
      paper_label: '',
      mappings: 0,
      reviewed_at: null
    },
    {
      kind: 'papers',
      id: '2',
      title: 'UNEB PLE Mathematics 2025',
      type: 'past_paper',
      class_name: '',
      subject_name: 'Mathematics',
      status: 'unverified',
      paper_label: 'unclassified',
      mappings: 0,
      reviewed_at: null
    },
    {
      kind: 'items',
      id: '68acb876-fb79-4717-b749-68f915e13906',
      title: 'UNEB PLE Mathematics Practice Pack (P7)',
      type: 'mock_exam',
      class_name: 'P7',
      subject_name: 'Mathematics',
      status: 'unverified',
      paper_label: '',
      mappings: 0,
      reviewed_at: null
    },
    {
      kind: 'items',
      id: 'f98306c0-7870-4d46-8d7d-d97cb2e42b02',
      title: 'Workbook',
      type: 'textbook',
      class_name: 'P7',
      subject_name: 'Mathematics',
      status: 'unverified',
      paper_label: '',
      mappings: 0,
      reviewed_at: null
    }
  ]
};
