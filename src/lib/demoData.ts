import type { AdminDashboardStats, AdminProfile, Category, ContactMessage, Resource, ResourceReport, Subject } from './library'

export const DEMO_ADMIN_ID = 'demo-admin-local'
export const DEMO_ADMIN_NAME = 'Demo Administrator'

function nowIso(offsetMs = 0) {
  return new Date(Date.now() - offsetMs).toISOString()
}

// Minimal valid one-page PDF with embedded title text for previews/downloads.
export function createSamplePdfBlob(title: string): Blob {
  const safeTitle = title.replace(/[^\x20-\x7e]/g, ' ').replace(/[()\\]/g, ' ').slice(0, 80)
  const content = `BT /F1 20 Tf 50 780 Td (${safeTitle}) Tj ET`
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
    `4 0 obj << /Length ${content.length} >> stream\n${content}\nendstream\nendobj\n`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets: number[] = [0]
  for (const object of objects) {
    offsets.push(pdf.length)
    pdf += object
  }
  const xrefStart = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n`
  pdf += '0000000000 65535 f \n'
  for (let i = 1; i < offsets.length; i += 1) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`
  return new Blob([pdf], { type: 'application/pdf' })
}

export function createDemoCategories(): Category[] {
  return [
    { id: 'demo-cat-tie', name: 'TIE Books', description: 'Official Tanzania Institute of Education (TIE) textbooks and curriculum books.', icon: 'book-open', is_active: true, created_at: nowIso(86400000 * 20), resource_count: 1 },
    { id: 'demo-cat-text', name: 'Textbooks', description: 'Core textbooks organized by subject and class.', icon: 'book-open', is_active: true, created_at: nowIso(86400000 * 19), resource_count: 1 },
    { id: 'demo-cat-past', name: 'Past Examination Papers', description: 'Previous examination papers for practice and revision.', icon: 'file-text', is_active: true, created_at: nowIso(86400000 * 18), resource_count: 1 },
    { id: 'demo-cat-notes', name: 'Study Notes', description: 'Clear notes to support everyday learning.', icon: 'notebook-text', is_active: true, created_at: nowIso(86400000 * 17), resource_count: 1 },
    { id: 'demo-cat-other', name: 'Other Learning Resources', description: 'Additional important resources for learners.', icon: 'layers', is_active: true, created_at: nowIso(86400000 * 16), resource_count: 0 },
  ]
}

export function createDemoSubjects(): Subject[] {
  return [
    { id: 'demo-sub-math-o', name: 'Basic Mathematics', academic_level: 'Ordinary Level (O-Level)', is_active: true },
    { id: 'demo-sub-eng-o', name: 'English Language', academic_level: 'Ordinary Level (O-Level)', is_active: true },
    { id: 'demo-sub-bio-o', name: 'Biology', academic_level: 'Ordinary Level (O-Level)', is_active: true },
    { id: 'demo-sub-phy-a', name: 'Physics', academic_level: 'Advanced Level (A-Level)', is_active: true },
  ]
}

export function createDemoResources(categories: Category[], subjects: Subject[]): Resource[] {
  const tie = categories.find((c) => c.name === 'TIE Books') ?? categories[0]
  const textbook = categories.find((c) => c.name === 'Textbooks') ?? categories[1] ?? categories[0]
  const past = categories.find((c) => c.name === 'Past Examination Papers') ?? categories[2] ?? categories[0]
  const notes = categories.find((c) => c.name === 'Study Notes') ?? categories[3] ?? categories[0]
  const math = subjects.find((s) => s.name === 'Basic Mathematics') ?? subjects[0]
  const bio = subjects.find((s) => s.name === 'Biology') ?? subjects[0]
  const eng = subjects.find((s) => s.name === 'English Language') ?? subjects[0]
  const base = {
    keywords: [] as string[],
    academic_year: 2024,
    author: null as string | null,
    publisher: null as string | null,
    cover_image_path: null as string | null,
    uploaded_by: DEMO_ADMIN_ID,
    modified_by: null as string | null,
    updated_at: nowIso(86400000),
  }
  return [
    {
      ...base,
      id: 'demo-res-tie',
      title: 'Physics for Secondary Schools — Form V (TIE) [Demo]',
      description: 'Sample TIE curriculum textbook entry for local demo testing. Includes official textbook metadata and a previewable sample document.',
      keywords: ['TIE', 'textbook', 'curriculum', 'physics'],
      category_id: tie.id,
      subject_id: subjects.find((s) => s.name === 'Physics')?.id ?? math.id,
      academic_level: 'Advanced Level (A-Level)',
      class_level: 'Form V',
      academic_year: 2023,
      author: 'TIE',
      publisher: 'Tanzania Institute of Education (TIE)',
      file_path: 'demo/tie-physics-form-ii.pdf',
      file_format: 'pdf',
      file_size: 24576,
      status: 'published',
      download_count: 42,
      created_at: nowIso(86400000 * 5),
      categories: { name: tie.name },
      subjects: { name: subjects.find((s) => s.name === 'Physics')?.name ?? math.name },
    },
    {
      ...base,
      id: 'demo-res-textbook',
      title: 'Basic Mathematics Student Book — Form I [Demo]',
      description: 'Sample textbook resource for testing upload, listing, and draft/published states.',
      keywords: ['textbook', 'mathematics', 'form I'],
      category_id: textbook.id,
      subject_id: math.id,
      academic_level: 'Ordinary Level (O-Level)',
      class_level: 'Form I',
      publisher: 'Demo Publisher',
      file_path: 'demo/basic-mathematics-form-i.pdf',
      file_format: 'pdf',
      file_size: 18432,
      status: 'published',
      download_count: 18,
      created_at: nowIso(86400000 * 4),
      categories: { name: textbook.name },
      subjects: { name: math.name },
    },
    {
      ...base,
      id: 'demo-res-past',
      title: 'CSEE Biology 2024 — Paper 1 [Demo]',
      description: 'Sample past examination paper for testing search/filtering and exam metadata.',
      keywords: ['past paper', 'CSEE', 'biology', 'NECTA'],
      category_id: past.id,
      subject_id: bio.id,
      academic_level: 'Ordinary Level (O-Level)',
      class_level: 'Form IV',
      academic_year: 2024,
      file_path: 'demo/csee-biology-2024-paper1.pdf',
      file_format: 'pdf',
      file_size: 16384,
      status: 'draft',
      download_count: 7,
      created_at: nowIso(86400000 * 3),
      categories: { name: past.name },
      subjects: { name: bio.name },
    },
    {
      ...base,
      id: 'demo-res-notes',
      title: 'English Language Revision Notes — Form III [Demo]',
      description: 'Sample study notes resource for local demo management testing.',
      keywords: ['study notes', 'revision', 'english'],
      category_id: notes.id,
      subject_id: eng.id,
      academic_level: 'Ordinary Level (O-Level)',
      class_level: 'Form III',
      academic_year: 2025,
      file_path: 'demo/english-revision-notes-form-iii.pdf',
      file_format: 'pdf',
      file_size: 12288,
      status: 'published',
      download_count: 11,
      created_at: nowIso(86400000 * 2),
      categories: { name: notes.name },
      subjects: { name: eng.name },
    },
  ]
}

export function createDemoReports(): ResourceReport[] {
  return [
    { id: 'demo-report-1', resource_id: 'demo-res-past', reason: 'Incorrect resource information', description: 'Sample report: year label needs review (demo data).', status: 'open', created_at: nowIso(86400000), resources: { title: 'CSEE Biology 2024 — Paper 1 [Demo]' } },
  ]
}

export function createDemoContactMessages(): ContactMessage[] {
  return [
    { id: 'demo-msg-1', full_name: 'Asha Demo', email: 'asha.demo@example.org', subject: 'Request for more TIE books', message: 'This is a sample contact message for local demo testing.', status: 'new', created_at: nowIso(43200000) },
  ]
}

export function createDemoProfiles(): AdminProfile[] {
  return [
    { id: DEMO_ADMIN_ID, full_name: DEMO_ADMIN_NAME, role: 'admin', created_at: nowIso(86400000 * 30) },
    { id: 'demo-student-1', full_name: 'Sample Student Account', role: 'student', created_at: nowIso(86400000 * 10) },
  ]
}

export function computeDemoStats(resources: Resource[]): AdminDashboardStats {
  const byName = (name: string) => resources.filter((r) => r.categories?.name === name).length
  return {
    total_resources: resources.length,
    published_resources: resources.filter((r) => r.status === 'published').length,
    draft_resources: resources.filter((r) => r.status !== 'published').length,
    total_downloads: resources.reduce((sum, r) => sum + (r.download_count || 0), 0),
    textbook_resources: byName('Textbooks'),
    past_papers: byName('Past Examination Papers'),
    study_notes: byName('Study Notes'),
  }
}

export function syncDemoCategoryCounts(categories: Category[], resources: Resource[]): Category[] {
  const counts = new Map<string, number>()
  for (const resource of resources) counts.set(resource.category_id, (counts.get(resource.category_id) ?? 0) + 1)
  return categories.map((category) => ({ ...category, resource_count: counts.get(category.id) ?? 0 }))
}
