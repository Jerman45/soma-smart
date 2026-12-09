import type {
  Category,
  Resource,
  Subject,
  AdminProfile,
} from './library'

/**
 * Appwrite schema field mappings.
 * These use the EXACT attribute names from your Appwrite Console collections.
 * Do not rename database fields — update this mapping if your schema changes.
 *
 * Verified against your confirmed schema:
 * - profiles: user_id, full_name, email, role
 * - categories: name, description, slug, is_active
 * - Subjects: name, description, slug, academic_level, is_active
 * - resources: title, description, slug, category, subject, academic_level,
 *   class-level, Academic_year, file_id, cover_file_id, file_format, file_size,
 *   status, download_count, uploaded_by, is_featured, published_at
 */

export const APPWRITE_SCHEMA = {
  collections: {
    profiles: '6b00517c0025fad8f7df',
    categories: '6b01de16000dbd7db702',
    subjects: '6b02aa10003bf6e84ca2',
    resources: '6b05469300290a4d3d6f',
  },
  fields: {
    profiles: {
      id: '$id',
      userId: 'user_id',
      fullName: 'full_name',
      email: 'email',
      role: 'role',
      createdAt: '$createdAt',
      updatedAt: '$updatedAt',
    },
    categories: {
      id: '$id',
      name: 'name',
      description: 'description',
      slug: 'slug',
      isActive: 'is_active',
      createdAt: '$createdAt',
    },
    subjects: {
      id: '$id',
      name: 'name',
      description: 'description',
      slug: 'slug',
      academicLevel: 'academic_level',
      isActive: 'is_active',
      createdAt: '$createdAt',
    },
    resources: {
      id: '$id',
      title: 'title',
      description: 'description',
      slug: 'slug',
      categoryId: 'category',
      subjectId: 'subject',
      academicLevel: 'academic_level',
      classLevel: 'class-level',
      academicYear: 'Academic_year',
      author: 'author',
      publisher: 'publisher',
      fileId: 'file_id',
      coverFileId: 'cover_file_id',
      fileFormat: 'file_format',
      fileSize: 'file_size',
      status: 'status',
      downloadCount: 'download_count',
      uploadedBy: 'uploaded_by',
      isFeatured: 'is_featured',
      publishedAt: 'published_at',
      keywords: 'keywords',
      createdAt: '$createdAt',
      updatedAt: '$updatedAt',
    },
  },
} as const

type AppwriteDocument = Record<string, unknown>

function safeString(doc: AppwriteDocument, key: string): string | null {
  const val = doc[key]
  return val === null || val === undefined || val === '' ? null : String(val)
}

function safeNumber(doc: AppwriteDocument, key: string): number | null {
  const val = doc[key]
  return val === null || val === undefined || val === '' ? null : Number(val)
}

function safeStringArray(doc: AppwriteDocument, key: string): string[] {
  const val = doc[key]
  if (!val || !Array.isArray(val)) return []
  return val.map((v) => String(v))
}

export function mapResource(
  doc: AppwriteDocument,
  categoryName: string | null = null,
  subjectName: string | null = null,
): Resource {
  const f = APPWRITE_SCHEMA.fields.resources
  const status = safeString(doc, f.status) ?? 'draft'
  return {
    id: safeString(doc, f.id) ?? '',
    title: safeString(doc, f.title) ?? '',
    description: safeString(doc, f.description),
    keywords: safeStringArray(doc, f.keywords),
    category_id: safeString(doc, f.categoryId) ?? '',
    subject_id: safeString(doc, f.subjectId) ?? null,
    academic_level: safeString(doc, f.academicLevel) ?? '',
    class_level: safeString(doc, f.classLevel) ?? null,
    academic_year: safeNumber(doc, f.academicYear),
    author: safeString(doc, f.author),
    publisher: safeString(doc, f.publisher),
    cover_image_path: safeString(doc, f.coverFileId),
    file_path: safeString(doc, f.fileId) ?? '',
    file_format: safeString(doc, f.fileFormat) ?? 'pdf',
    file_size: safeNumber(doc, f.fileSize) ?? 0,
    status: status as 'draft' | 'published' | 'archived',
    download_count: safeNumber(doc, f.downloadCount) ?? 0,
    uploaded_by: safeString(doc, f.uploadedBy) ?? '',
    modified_by: null,
    created_at: safeString(doc, f.createdAt) ?? '',
    updated_at: safeString(doc, f.updatedAt) ?? '',
    categories: categoryName ? { name: categoryName } : null,
    subjects: subjectName ? { name: subjectName } : null,
  }
}

export function mapCategory(doc: AppwriteDocument): Category {
  const f = APPWRITE_SCHEMA.fields.categories
  const rawActive = doc[f.isActive]
  return {
    id: safeString(doc, f.id) ?? '',
    name: safeString(doc, f.name) ?? '',
    description: safeString(doc, f.description),
    icon: null,
    is_active: typeof rawActive === 'boolean' ? rawActive : true,
    created_at: safeString(doc, f.createdAt) ?? '',
    resource_count: null,
  }
}

export function mapSubject(doc: AppwriteDocument): Subject {
  const f = APPWRITE_SCHEMA.fields.subjects
  const rawActive = doc[f.isActive]
  const rawLevel = safeString(doc, f.academicLevel) ?? ''
  return {
    id: safeString(doc, f.id) ?? '',
    name: safeString(doc, f.name) ?? '',
    academic_level: rawLevel === 'O-Level'
      ? 'Ordinary Level (O-Level)'
      : rawLevel === 'A-Level'
        ? 'Advanced Level (A-Level)'
        : rawLevel,
    is_active: typeof rawActive === 'boolean' ? rawActive : true,
  }
}

export function mapProfile(doc: AppwriteDocument): AdminProfile {
  const f = APPWRITE_SCHEMA.fields.profiles
  return {
    id: safeString(doc, f.userId) ?? safeString(doc, f.id) ?? '',
    full_name: safeString(doc, f.fullName),
    role: (safeString(doc, f.role) ?? 'student') as 'admin' | 'student',
    created_at: safeString(doc, f.createdAt) ?? '',
  }
}

export type { AppwriteDocument }
