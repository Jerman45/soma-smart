import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ArrowDownToLine,
  ArrowRight,
  BookOpen,
  BookOpenCheck,
  BookText,
  Check,
  ChevronDown,
  CircleHelp,
  FileText,
  Flag,
  Filter,
  GraduationCap,
  LoaderCircle,
  Menu,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'

import {
  Link,
  Route,
  Routes,
  useNavigate,
  useSearchParams,
  useParams,
} from 'react-router-dom'
import {
  createReport,
  downloadResourceFile,
  getCategories,
  getResource,
  getResources,
  getSignedCoverUrl,
  getSubjects,
  submitContactMessage,
  type Category,
  type Resource,
  type Subject,
} from './lib/library'
import { contactEmail, supabaseConfigured } from './lib/supabase'
import './App.css'

const currentYear = new Date().getFullYear()

const resourceTypes = [
  { title: 'TIE books', description: 'Official TIE textbooks aligned to the curriculum.', icon: BookOpen, category: 'TIE Books' },
  { title: 'Textbooks', description: 'Core books for every subject and class.', icon: BookOpen, category: 'Textbooks' },
  { title: 'Past papers', description: 'Prepare with previous examination papers.', icon: FileText, category: 'Past Examination Papers' },
  { title: 'Study notes', description: 'Clear notes to make complex topics simpler.', icon: BookText, category: 'Study Notes' },
]

const classLevels = ['Form I', 'Form II', 'Form III', 'Form IV', 'Form V', 'Form VI']
const academicLevels = ['Ordinary Level (O-Level)', 'Advanced Level (A-Level)']

function readableError(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function Header() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [searchText, setSearchText] = useState('')
  const navigate = useNavigate()

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    navigate(`/library${searchText.trim() ? `?q=${encodeURIComponent(searchText.trim())}` : ''}`)
    setMenuOpen(false)
  }

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="brand" to="/" aria-label="Soma Smart home">
          <span className="brand-mark"><BookOpenCheck size={23} strokeWidth={2.2} /></span>
          <span className="brand-copy"><strong>SOMA<span>SMART</span></strong><small>LEARN MORE. ACHIEVE MORE.</small></span>
        </Link>
        <button className="mobile-menu-button" type="button" aria-label={menuOpen ? 'Close menu' : 'Open menu'} onClick={() => setMenuOpen(!menuOpen)}>
          {menuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
        <nav className={`main-nav${menuOpen ? ' is-open' : ''}`} aria-label="Main navigation">
          <Link to="/" onClick={() => setMenuOpen(false)}>Home</Link>
          <Link to="/library" onClick={() => setMenuOpen(false)}>Library</Link>
          <Link to="/library?category=Textbooks" onClick={() => setMenuOpen(false)}>Textbooks</Link>
          <Link to="/library?category=Past%20Examination%20Papers" onClick={() => setMenuOpen(false)}>Past papers</Link>
          <Link to="/about" onClick={() => setMenuOpen(false)}>About</Link>
          <Link to="/contact" onClick={() => setMenuOpen(false)}>Contact</Link>
          <form className="nav-search" onSubmit={submitSearch} role="search">
            <Search size={17} aria-hidden="true" />
            <input aria-label="Search learning materials" placeholder="Search resources" value={searchText} onChange={(event) => setSearchText(event.target.value)} />
            <button type="submit" aria-label="Submit search"><ArrowRight size={16} /></button>
          </form>
        </nav>
      </div>
    </header>
  )
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div className="footer-brand">
          <Link className="brand brand-light" to="/">
            <span className="brand-mark"><BookOpenCheck size={22} /></span>
            <span className="brand-copy"><strong>SOMA<span>SMART</span></strong><small>LEARN MORE. ACHIEVE MORE.</small></span>
          </Link>
          <p>Free learning resources to help every Tanzanian student move forward with confidence.</p>
        </div>
        <div><h3>Explore</h3><Link to="/library">Library</Link><Link to="/library?category=Textbooks">Textbooks</Link><Link to="/library?category=Past%20Examination%20Papers">Past papers</Link></div>
        <div><h3>About Soma Smart</h3><Link to="/about">Our mission</Link><Link to="/contact">Contact us</Link><Link to="/privacy">Privacy policy</Link><Link to="/terms">Terms of use</Link></div>
        <div><h3>Learning for all</h3><p className="footer-note">Every resource is free to access. Browse, learn and share your knowledge.</p><span className="free-badge"><Check size={14} /> Always free</span></div>
      </div>
      <div className="footer-bottom"><span>© {currentYear} SOMA SMART</span><span>Made for learners, everywhere.</span></div>
    </footer>
  )
}

function ConfigNotice() {
  if (supabaseConfigured) return null
  return (
    <div className="config-notice" role="status">
      <CircleHelp size={18} />
      <p><strong>Connect your library database</strong><br />Add the Supabase URL and anon key to <code>.env.local</code>, then apply the included migration to load live resources.</p>
    </div>
  )
}

function hasLibraryBackend() {
  return supabaseConfigured
}

function ResourceCover({ resource, large = false }: { resource: Resource; large?: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [coverUrl, setCoverUrl] = useState('')
  const [failed, setFailed] = useState(false)
  const [nearViewport, setNearViewport] = useState(large)

  useEffect(() => {
    if (large || !containerRef.current || !resource.cover_image_path) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setNearViewport(true)
        observer.disconnect()
      }
    }, { rootMargin: '120px' })
    observer.observe(containerRef.current)
    return () => observer.disconnect()
  }, [large, resource.cover_image_path])

  useEffect(() => {
    let active = true
    if (!resource.cover_image_path || !nearViewport) return
    getSignedCoverUrl(resource.cover_image_path).then((url) => {
      if (active) setCoverUrl(url)
    }).catch((cause: unknown) => {
      console.error('SOMA SMART cover image could not be loaded', cause)
      if (active) setFailed(true)
    })
    return () => { active = false }
  }, [nearViewport, resource.cover_image_path])

  if (large && !resource.cover_image_path) return null
  const className = `resource-placeholder${large ? ' resource-cover-large' : ''}${!large && !nearViewport ? ' resource-cover-pending' : ''}`
  return (
    <div ref={containerRef} className={className}>
      {coverUrl && !failed
        ? <img src={coverUrl} alt={`Cover: ${resource.title}`} loading="lazy" onError={() => setFailed(true)} />
        : <><BookOpen size={31} /><span>{resource.subjects?.name ?? 'Learning resource'}</span></>}
    </div>
  )
}

function ResourceCard({ resource }: { resource: Resource }) {
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState('')
  const [downloadNotice, setDownloadNotice] = useState('')

  async function download() {
    setDownloading(true)
    setDownloadError('')
    setDownloadNotice('')
    try {
      const tracked = await downloadResourceFile(resource)
      if (!tracked) setDownloadNotice('Download started, but its download count could not be updated.')
    } catch (cause) {
      setDownloadError(readableError(cause))
    } finally { setDownloading(false) }
  }

  return (
    <article className="resource-card">
      <Link to={`/resources/${resource.id}`} className="resource-art" aria-label={`Preview ${resource.title}`}>
        <ResourceCover resource={resource} />
        <span className="resource-category">{resource.categories?.name ?? 'Resource'}</span>
      </Link>
      <div className="resource-info">
        <p className="resource-meta">{resource.subjects?.name ?? 'All subjects'} <span>·</span> {resource.class_level ?? resource.academic_level} <span>·</span> {resource.file_format.toUpperCase()}</p>
        <Link className="resource-title" to={`/resources/${resource.id}`}>{resource.title}</Link>
        <div className="resource-card-bottom"><span>{resource.academic_year ?? 'Learning material'}</span></div>
        <div className="resource-card-actions"><Link to={`/resources/${resource.id}`}>Preview <ArrowRight size={14} /></Link><button type="button" onClick={download} disabled={downloading}>{downloading ? 'Preparing…' : 'Download'} <ArrowDownToLine size={14} /></button></div>
        {downloadError && <p className="card-download-error" role="alert">{downloadError}</p>}
        {downloadNotice && <p className="card-download-notice" role="status">{downloadNotice}</p>}
      </div>
    </article>
  )
}

function HomePage() {
  const [categories, setCategories] = useState<Category[]>([])
  const [resources, setResources] = useState<Resource[]>([])
  const [popularResources, setPopularResources] = useState<Resource[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    if (!hasLibraryBackend()) return
    let active = true
    const popularRequest = getResources({ limit: 4, sort: 'popular' }).catch((cause: unknown) => {
      if (active) setError(`Popular resources are unavailable: ${readableError(cause)}`)
      return { items: [], count: 0 }
    })
    Promise.all([getCategories(), getResources({ limit: 4, sort: 'recent' }), popularRequest])
      .then(([nextCategories, nextResources, nextPopular]) => {
        if (active) {
          setCategories(nextCategories)
          setResources(nextResources.items)
          setPopularResources(nextPopular.items)
        }
      })
      .catch((cause: unknown) => { if (active) setError(readableError(cause)) })
    return () => { active = false }
  }, [])

  return (
    <>
      <section className="hero-section">
        <div className="hero-grid">
          <div className="hero-copy">
            <span className="eyebrow"><Sparkles size={15} /> YOUR KNOWLEDGE, ONE PLATFORM</span>
            <h1>Make room for<br /><em>more possibility.</em></h1>
            <p className="hero-description">The learning resources you need, all in one place. Find textbooks, past papers and study materials — free for every student.</p>
            <div className="hero-actions"><Link className="button button-primary" to="/library">Explore the library <ArrowRight size={17} /></Link><Link className="button button-secondary" to="/about">Discover Soma Smart</Link></div>
            <div className="hero-proof"><span className="proof-icon"><ShieldCheck size={18} /></span><span><strong>Open learning for everyone</strong><small>No fees. No barriers. Just knowledge.</small></span></div>
          </div>
          <div className="hero-visual" aria-label="Books and study resources illustration">
            <div className="visual-orbit orbit-one"></div><div className="visual-orbit orbit-two"></div>
            <div className="visual-sun"></div>
            <div className="floating-label label-top"><span className="mini-icon"><FileText size={17} /></span><span><strong>Past papers</strong><small>Practice with purpose</small></span></div>
            <div className="book-stack">
              <div className="book book-green"><span className="book-symbol">∑</span><span className="book-title">MATHEMATICS</span><span className="book-caption">FORM IV</span></div>
              <div className="book book-cream"><span className="book-symbol">Aa</span><span className="book-title">ENGLISH</span><span className="book-caption">STUDY GUIDE</span></div>
              <div className="book book-orange"><span className="book-symbol">◌</span><span className="book-title">SCIENCE</span><span className="book-caption">EXPLORE MORE</span></div>
              <div className="book-shadow"></div>
            </div>
            <div className="floating-label label-bottom"><span className="mini-icon"><GraduationCap size={19} /></span><span><strong>Ready when you are</strong><small>Learn at your own pace</small></span><span className="status-dot"></span></div>
            <div className="visual-doodle doodle-one">✳</div><div className="visual-doodle doodle-two">✦</div>
          </div>
        </div>
        <div className="hero-bottom"><span><span className="hero-dot"></span> A growing library for Tanzanian learners</span><Link to="/library">Find your next resource <ArrowRight size={15} /></Link></div>
      </section>

      <section className="home-search-section">
        <div className="home-search-copy"><span className="eyebrow eyebrow-dark">START HERE</span><h2>What are you<br />learning today?</h2><p>Search across subjects, classes and resource types.</p></div>
        <LibrarySearch />
      </section>

      <section className="section-wrap category-section">
        <div className="section-heading"><div><span className="eyebrow eyebrow-dark">YOUR LEARNING, YOUR WAY</span><h2>Explore the library</h2><p>Everything you need to feel ready for what’s next.</p></div><Link className="text-link" to="/library">View all resources <ArrowRight size={16} /></Link></div>
        <div className="category-grid">
          {resourceTypes.map(({ title, description, icon: Icon, category }, index) => {
            const match = categories.find((entry) => entry.name.toLowerCase() === category.toLowerCase())
            const count = match?.resource_count
            return <Link className={`category-card category-card-${index + 1}`} to={`/library?category=${encodeURIComponent(category)}`} key={title}>
              <span className="category-icon"><Icon size={22} /></span><span className="category-count">{typeof count === 'number' ? `${count} resources` : 'Explore collection'}</span><strong>{title}</strong><p>{description}</p><span className="category-arrow"><ArrowRight size={18} /></span>
            </Link>
          })}
        </div>
        <div className="other-categories">{categories.filter((category) => !resourceTypes.some((type) => type.category.toLowerCase() === category.name.toLowerCase())).map((category) => <Link key={category.id} to={`/library?category=${encodeURIComponent(category.name)}`}>{category.name}<ArrowRight size={14} /></Link>)}</div>
        {error && <p className="inline-error" role="alert">{error}</p>}
      </section>

      <section className="recent-section">
        <div className="section-wrap">
          <div className="section-heading"><div><span className="eyebrow eyebrow-dark">FRESH FROM THE LIBRARY</span><h2>Recently added</h2><p>New learning materials, ready to explore.</p></div><Link className="text-link" to="/library?sort=recent">Explore the library <ArrowRight size={16} /></Link></div>
          {resources.length > 0
            ? <div className="resource-grid">{resources.map((resource) => <ResourceCard key={resource.id} resource={resource} />)}</div>
            : <div className="empty-resources"><span className="empty-icon"><BookOpen size={22} /></span><div><strong>{hasLibraryBackend() ? 'Your next great resource is on its way.' : 'A whole library is waiting to be connected.'}</strong><p>{hasLibraryBackend() ? 'Check back soon for new learning materials.' : 'Connect a library database to publish and discover real learning resources.'}</p></div><Link className="text-link" to="/library">Browse library <ArrowRight size={16} /></Link></div>}
        </div>
      </section>

      {popularResources.length > 0 && <section className="section-wrap category-section popular-section"><div className="section-heading"><div><span className="eyebrow eyebrow-dark">STUDENTS ARE EXPLORING</span><h2>Popular resources</h2><p>Learning materials students are downloading most.</p></div><Link className="text-link" to="/library?sort=popular">See what’s popular <ArrowRight size={16} /></Link></div><div className="resource-grid">{popularResources.map((resource) => <ResourceCard key={resource.id} resource={resource} />)}</div></section>}

      <section className="levels-section">
        <div className="levels-inner">
          <div><span className="eyebrow eyebrow-light">BUILT AROUND YOUR JOURNEY</span><h2>Wherever you are,<br /><em>start learning.</em></h2><p>Find the right resources for your level and move forward with confidence.</p><Link className="button button-light" to="/library">Find your resources <ArrowRight size={16} /></Link></div>
          <div className="level-cards">
            <Link className="level-card level-o" to="/library?level=Ordinary%20Level%20%28O-Level%29"><span className="level-card-icon"><BookOpen size={21} /></span><span className="level-label">ORDINARY LEVEL</span><strong>O-Level</strong><span>Forms I – IV</span><ArrowRight className="level-arrow" size={18} /></Link>
            <Link className="level-card level-a" to="/library?level=Advanced%20Level%20%28A-Level%29"><span className="level-card-icon"><GraduationCap size={23} /></span><span className="level-label">ADVANCED LEVEL</span><strong>A-Level</strong><span>Forms V – VI</span><ArrowRight className="level-arrow" size={18} /></Link>
          </div>
          <div className="levels-decoration">S</div>
        </div>
      </section>
      <ConfigNotice />
    </>
  )
}

function LibrarySearch() {
  const [value, setValue] = useState('')
  const navigate = useNavigate()
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    navigate(`/library${value.trim() ? `?q=${encodeURIComponent(value.trim())}` : ''}`)
  }
  return <form className="hero-search" role="search" onSubmit={submit}><span className="search-icon"><Search size={20} /></span><input aria-label="Search by subject, class, title or keyword" placeholder="Try “Form IV biology past papers”" value={value} onChange={(event) => setValue(event.target.value)} /><button className="button button-primary" type="submit">Search library <ArrowRight size={16} /></button><small>Search by subject, class, title or keyword</small></form>
}

function LibraryPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [items, setItems] = useState<Resource[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(hasLibraryBackend())
  const [error, setError] = useState('')
  const [page, setPage] = useState(0)

  const filters = useMemo(() => ({
    q: searchParams.get('q') ?? '',
    category: searchParams.get('category') ?? '',
    subject: searchParams.get('subject') ?? '',
    level: searchParams.get('level') ?? '',
    classLevel: searchParams.get('class') ?? '',
    year: searchParams.get('year') ?? '',
    sort: searchParams.get('sort') ?? 'recent',
  }), [searchParams])
  const activeCategory = categories.find((category) => category.name === filters.category || category.id === filters.category)

  useEffect(() => {
    if (!hasLibraryBackend()) return
    let active = true
    Promise.allSettled([
      getResources({ ...filters, page, limit: 12 }),
      getCategories(),
      getSubjects(),
    ]).then(([resourcesResult, categoriesResult, subjectsResult]) => {
      if (!active) return
      const failures: string[] = []
      if (resourcesResult.status === 'fulfilled') {
        setItems(resourcesResult.value.items)
        setTotal(resourcesResult.value.count)
      } else {
        setItems([])
        setTotal(0)
        failures.push(`Resources: ${readableError(resourcesResult.reason)}`)
      }
      if (categoriesResult.status === 'fulfilled') setCategories(categoriesResult.value)
      else {
        setCategories([])
        failures.push(`Categories: ${readableError(categoriesResult.reason)}`)
      }
      if (subjectsResult.status === 'fulfilled') setSubjects(subjectsResult.value)
      else {
        setSubjects([])
        failures.push(`Subjects: ${readableError(subjectsResult.reason)}`)
      }
      setError(failures.join(' · '))
    })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [filters, page])

  function changeFilter(key: string, value: string) {
    if ((searchParams.get(key) ?? '') === value) return
    setPage(0)
    setLoading(true)
    setError('')
    const updated = new URLSearchParams(searchParams)
    if (value) updated.set(key, value)
    else updated.delete(key)
    setSearchParams(updated)
  }

  function clearFilters() {
    if (!hasFilters) return
    setPage(0)
    setLoading(true)
    setError('')
    setSearchParams({})
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    changeFilter('q', String(formData.get('q') ?? '').trim())
  }

  const hasFilters = Object.entries(filters).some(([key, value]) => key !== 'sort' && value) || filters.sort !== 'recent'

  return <main className="library-page">
    <div className="page-banner"><div className="section-wrap"><span className="eyebrow eyebrow-dark">{activeCategory ? 'EXPLORE A COLLECTION' : 'THE SOMA SMART LIBRARY'}</span><h1>{activeCategory ? <>{activeCategory.name}<br /><em>for your journey.</em></> : <>Find what moves<br /><em>you forward.</em></>}</h1><p>{activeCategory?.description ?? 'Free textbooks, past papers, notes and more — carefully gathered for your learning journey.'}</p>{activeCategory && typeof activeCategory.resource_count === 'number' && <span className="category-total">{activeCategory.resource_count.toLocaleString()} published {activeCategory.resource_count === 1 ? 'resource' : 'resources'}</span>}</div></div>
    <div className="section-wrap library-content">
      <form className="library-search" key={filters.q} role="search" onSubmit={submitSearch}><Search size={19} /><input name="q" defaultValue={filters.q} placeholder="Search titles, subjects or keywords" aria-label="Search resources" /><button className="button button-primary" type="submit">Search</button></form>
      <div className="library-toolbar"><div className="filter-title"><Filter size={17} /><strong>Refine your search</strong></div><span className="result-count">{loading ? 'Searching…' : `${total} ${total === 1 ? 'resource' : 'resources'} found`}</span></div>
      <div className="filter-row">
        <label><span>Category</span><select value={activeCategory?.id ?? ''} onChange={(event) => changeFilter('category', event.target.value)}><option value="">All categories</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select><ChevronDown size={14} /></label>
        <label><span>Subject</span><select value={filters.subject} onChange={(event) => changeFilter('subject', event.target.value)}><option value="">All subjects</option>{subjects.map((subject) => <option value={subject.id} key={subject.id}>{subject.name}</option>)}</select><ChevronDown size={14} /></label>
        <label><span>Level</span><select value={filters.level} onChange={(event) => changeFilter('level', event.target.value)}><option value="">All levels</option>{academicLevels.map((level) => <option key={level}>{level}</option>)}</select><ChevronDown size={14} /></label>
        <label><span>Class</span><select value={filters.classLevel} onChange={(event) => changeFilter('class', event.target.value)}><option value="">All classes</option>{classLevels.map((level) => <option key={level}>{level}</option>)}</select><ChevronDown size={14} /></label>
        <label><span>Academic year</span><input className="year-filter" type="number" min="1900" max="2200" step="1" value={filters.year} onChange={(event) => changeFilter('year', event.target.value)} placeholder="e.g. 2025" /></label>
        <label><span>Sort by</span><select value={filters.sort} onChange={(event) => changeFilter('sort', event.target.value)}><option value="recent">Recently added</option><option value="popular">Most downloaded</option><option value="alphabetical">Alphabetical</option></select><ChevronDown size={14} /></label>
      </div>
      {hasFilters && <button className="clear-filters" type="button" onClick={clearFilters}>Clear all filters <X size={14} /></button>}
      {hasFilters && <div className="active-filter-list" aria-label="Active filters">{filters.q && <button type="button" onClick={() => changeFilter('q', '')}>“{filters.q}” <X size={12} /></button>}{activeCategory && <button type="button" onClick={() => changeFilter('category', '')}>{activeCategory.name} <X size={12} /></button>}{filters.subject && <button type="button" onClick={() => changeFilter('subject', '')}>{subjects.find((subject) => subject.id === filters.subject)?.name ?? 'Subject'} <X size={12} /></button>}{filters.level && <button type="button" onClick={() => changeFilter('level', '')}>{filters.level} <X size={12} /></button>}{filters.classLevel && <button type="button" onClick={() => changeFilter('class', '')}>{filters.classLevel} <X size={12} /></button>}{filters.year && <button type="button" onClick={() => changeFilter('year', '')}>{filters.year} <X size={12} /></button>}</div>}
      {!hasLibraryBackend() && <ConfigNotice />}
      {error && <div className="error-panel" role="alert">{error}</div>}
      {loading ? <div className="loading-grid" aria-label="Loading resources">{Array.from({ length: 6 }, (_, index) => <div className="skeleton-card" key={index}><div></div><span></span><span></span></div>)}</div>
        : items.length ? <div className="resource-grid library-resource-grid">{items.map((resource) => <ResourceCard key={resource.id} resource={resource} />)}</div>
          : <div className="library-empty"><span className="empty-icon"><Search size={22} /></span><h2>{hasLibraryBackend() ? 'No resources found just yet.' : 'Your library will be right here.'}</h2><p>{hasLibraryBackend() ? 'Try changing your search or clearing one of the filters.' : 'Connect a library database to search and browse published resources.'}</p>{hasFilters && <button className="button button-secondary" type="button" onClick={clearFilters}>Clear filters</button>}</div>}
      {total > 12 && <div className="pagination"><button type="button" disabled={page === 0 || loading} onClick={() => { setLoading(true); setPage((current) => current - 1); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>Previous</button><span>Page {page + 1} of {Math.ceil(total / 12)}</span><button type="button" disabled={(page + 1) * 12 >= total || loading} onClick={() => { setLoading(true); setPage((current) => current + 1); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>Next</button></div>}
    </div>
  </main>
}

function ResourcePage() {
  const { id = '' } = useParams()
  const [resource, setResource] = useState<Resource | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(hasLibraryBackend())
  const [downloading, setDownloading] = useState(false)
  const [downloadNotice, setDownloadNotice] = useState('')
  const [relatedResources, setRelatedResources] = useState<Resource[]>([])
  const [reportOpen, setReportOpen] = useState(false)
  const [reportReason, setReportReason] = useState('Broken or unavailable file')
  const [reportDescription, setReportDescription] = useState('')
  const [reportMessage, setReportMessage] = useState('')
  const [reportBusy, setReportBusy] = useState(false)

  useEffect(() => {
    let active = true
    if (!hasLibraryBackend()) return
    getResource(id).then(async (item) => {
      if (!item) return
      if (active) setResource(item)
      if (active) {
        const [byCategory, bySubject] = await Promise.all([
          getResources({ category: item.category_id, limit: 4, sort: 'popular' }),
          item.subject_id ? getResources({ subject: item.subject_id, limit: 4, sort: 'popular' }) : Promise.resolve({ items: [], count: 0 }),
        ])
        const recommendations = new Map([...byCategory.items, ...bySubject.items].filter((candidate) => candidate.id !== item.id).map((candidate) => [candidate.id, candidate]))
        if (active) setRelatedResources([...recommendations.values()].slice(0, 3))
      }
    }).catch((cause: unknown) => { if (active) setError(readableError(cause)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id])

  async function download() {
    if (!resource) return
    setDownloading(true)
    setError('')
    setDownloadNotice('')
    try {
      const tracked = await downloadResourceFile(resource)
      if (!tracked) setDownloadNotice('Download started. The download count may take time to update.')
    } catch (cause) {
      setError(readableError(cause))
    } finally { setDownloading(false) }
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!resource) return
    setReportBusy(true)
    setReportMessage('')
    try {
      await createReport(resource.id, reportReason, reportDescription)
      setReportMessage('Thank you. Your report has been sent to the library team.')
      setReportDescription('')
      setReportOpen(false)
    } catch (cause) { setReportMessage(readableError(cause)) }
    finally { setReportBusy(false) }
  }

  if (loading) return <main className="center-state"><LoaderCircle className="spinner" size={30} /><p>Opening resource…</p></main>
  if (!resource) return <main className="center-state"><span className="empty-icon"><BookOpen size={22} /></span><h1>{error ? 'This resource is unavailable.' : 'Resource not found.'}</h1><p>{error || 'It may have been removed or is not published yet.'}</p><Link className="button button-primary" to="/library">Back to the library <ArrowRight size={16} /></Link></main>

  return <main className="detail-page section-wrap">
    <Link className="back-link" to="/library">← Back to the library</Link>
    <div className="detail-layout">
      <div className="detail-main">
        <div className="detail-kicker">{resource.categories?.name ?? 'Learning resource'} <span>·</span> {resource.subjects?.name ?? 'All subjects'}</div>
        <h1>{resource.title}</h1>
        <p className="detail-description">{resource.description || 'A learning resource selected to support your studies.'}</p>
        <div className="detail-facts"><span>{resource.academic_level}</span>{resource.class_level && <span>{resource.class_level}</span>}{resource.academic_year && <span>{resource.academic_year}</span>}</div>
        {resource.cover_image_path && <ResourceCover resource={resource} large />}
        <div className="document-frame">
          <div className="download-preview"><span className="empty-icon"><FileText size={25} /></span><strong>{resource.file_format.toUpperCase()} download</strong><p>Download this file to open it in a compatible app on your device.</p><button className="button button-primary" type="button" onClick={download} disabled={downloading}>{downloading ? 'Preparing download…' : 'Download file'} <ArrowDownToLine size={17} /></button></div>
        </div>
        {error && <p className="inline-error" role="alert">{error}</p>}{downloadNotice && <p className="report-message" role="status">{downloadNotice}</p>}
      </div>
      <aside className="detail-sidebar"><span className="eyebrow eyebrow-dark">RESOURCE DETAILS</span><h2>Ready to learn?</h2><p>Save this document for your studies.</p><button className="button button-primary detail-download" type="button" onClick={download} disabled={downloading}>{downloading ? 'Preparing…' : 'Download for free'} <ArrowDownToLine size={17} /></button><div className="detail-stat"><span>Subject</span><strong>{resource.subjects?.name ?? 'Not specified'}</strong></div><div className="detail-stat"><span>Academic level</span><strong>{resource.academic_level}</strong></div>{resource.class_level && <div className="detail-stat"><span>Class</span><strong>{resource.class_level}</strong></div>}<div className="detail-stat"><span>Format · size</span><strong>{resource.file_format.toUpperCase()} · {formatFileSize(resource.file_size)}</strong></div><div className="detail-stat"><span>Downloads</span><strong>{resource.download_count.toLocaleString()}</strong></div><div className="detail-stat"><span>Date uploaded</span><strong>{new Date(resource.created_at).toLocaleDateString()}</strong></div>{resource.author && <div className="detail-stat"><span>Author</span><strong>{resource.author}</strong></div>}{resource.publisher && <div className="detail-stat"><span>Publisher</span><strong>{resource.publisher}</strong></div>}<p className="free-note"><ShieldCheck size={16} /> Free to access. Always.</p><button className="report-button" type="button" onClick={() => setReportOpen((open) => !open)}><Flag size={14} /> Report a problem</button>{reportMessage && <p className="report-message" role="status">{reportMessage}</p>}{reportOpen && <form className="report-form" onSubmit={submitReport}><label>What’s wrong?<select value={reportReason} onChange={(event) => setReportReason(event.target.value)}><option>Broken or unavailable file</option><option>Incorrect resource information</option><option>Copyright or licensing concern</option><option>Other</option></select></label><label>Details<textarea value={reportDescription} onChange={(event) => setReportDescription(event.target.value)} rows={3} maxLength={2000} placeholder="Tell us a little more (optional)" /></label><button className="button button-primary" disabled={reportBusy}>{reportBusy ? 'Sending…' : 'Send report'}</button></form>}</aside>
    </div>
    {relatedResources.length > 0 && <section className="related-resources"><div className="section-heading"><div><span className="eyebrow eyebrow-dark">KEEP EXPLORING</span><h2>Related resources</h2><p>More materials selected for your studies.</p></div><Link className="text-link" to={`/library?category=${encodeURIComponent(resource.category_id)}`}>Browse this category <ArrowRight size={16} /></Link></div><div className="resource-grid">{relatedResources.map((item) => <ResourceCard key={item.id} resource={item} />)}</div></section>}
  </main>
}

function AboutPage() {
  return <main className="info-page section-wrap"><span className="eyebrow eyebrow-dark">OUR PURPOSE</span><h1>Knowledge opens<br /><em>every door.</em></h1><p>SOMA SMART is a free digital library built to make quality learning materials easier to find for secondary school students in Tanzania. We bring textbooks, revision notes and examination practice together in one welcoming place.</p><div className="info-callout"><span className="category-icon"><GraduationCap size={22} /></span><div><strong>Learning belongs to everyone.</strong><p>Our goal is simple: remove barriers between curious students and the resources that help them thrive.</p></div></div><Link className="button button-primary" to="/library">Explore the library <ArrowRight size={17} /></Link></main>
}

function ContactPage() {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [formMessage, setFormMessage] = useState('')
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    setFormMessage('')
    if (!supabaseConfigured) {
      setFormError('Contact form storage is not configured yet. Please try again later.')
      return
    }
    setBusy(true)
    try {
      await submitContactMessage({ fullName, email, subject, message })
      setFormMessage('Your message was received. Our team will review it.')
      setFullName('')
      setEmail('')
      setSubject('')
      setMessage('')
    } catch (cause) {
      setFormError(readableError(cause))
    } finally { setBusy(false) }
  }

  return <main className="info-page section-wrap"><span className="eyebrow eyebrow-dark">WE’RE HERE TO HELP</span><h1>Get in<br /><em>touch.</em></h1><p>Have a question about using SOMA SMART or a resource in our library? Send our team a message.</p>
    <form className="contact-form" onSubmit={submit}><div className="contact-form-row"><label>Full name<input value={fullName} onChange={(event) => setFullName(event.target.value)} required minLength={2} maxLength={120} autoComplete="name" /></label><label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} autoComplete="email" /></label></div><label>Subject<input value={subject} onChange={(event) => setSubject(event.target.value)} required minLength={2} maxLength={160} /></label><label>Message<textarea value={message} onChange={(event) => setMessage(event.target.value)} rows={6} required minLength={5} maxLength={4000} /></label>{formError && <p className="inline-error" role="alert">{formError}</p>}{formMessage && <p className="success-message" role="status"><Check size={16} /> {formMessage}</p>}<button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Sending message…' : 'Send message'} <ArrowRight size={16} /></button><small>Messages are visible only to authorized administrators after submission. Email delivery is not configured by default.</small></form>
    {contactEmail && <a className="contact-card" href={`mailto:${contactEmail}`}><span className="category-icon"><BookOpen size={21} /></span><span><small>EMAIL OUR TEAM</small><strong>{contactEmail}</strong></span><ArrowRight size={18} /></a>}<p className="contact-small">SOMA SMART administrators review learning resources before publication.</p></main>
}

function PrivacyPage() {
  return <main className="info-page section-wrap"><span className="eyebrow eyebrow-dark">YOUR INFORMATION</span><h1>Privacy<br /><em>at SOMA SMART.</em></h1><p>SOMA SMART uses Supabase Authentication for administrator sign-in and stores administrator profile details needed to manage the library. Students can browse published resources without creating an account.</p><div className="info-callout"><span className="category-icon"><ShieldCheck size={21} /></span><div><strong>Resource access and downloads</strong><p>When a published resource download is initiated, the platform records its resource identifier and timestamp to maintain download statistics. The public website does not ask students for names, emails or passwords.</p></div></div><p>Learning files are stored in a private Supabase Storage bucket and made available using short-lived signed links. The hosting and Supabase providers process requests needed to operate the service. The site owner should review and update this notice before public launch to include the final operator contact, retention practices and any applicable local legal requirements.</p></main>
}

function TermsPage() {
  return <main className="info-page section-wrap"><span className="eyebrow eyebrow-dark">USING THE LIBRARY</span><h1>Terms of<br /><em>use.</em></h1><p>SOMA SMART provides free access to published educational materials for learning and revision. Resources are supplied for personal educational use; respect the original authors' and publishers' rights and any notices included with each document.</p><div className="info-callout"><span className="category-icon"><BookOpen size={21} /></span><div><strong>Free access, responsible use</strong><p>Do not misuse the service, attempt to access unpublished files, or upload content unless you are an authorized administrator. The site owner should verify the final terms and any licensing requirements before public launch.</p></div></div></main>
}

export default function App() {
  return <>
    <Header />
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/library" element={<LibraryPage />} />
      <Route path="/resources/:id" element={<ResourcePage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/contact" element={<ContactPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="*" element={<main className="center-state"><h1>Page not found.</h1><Link className="button button-primary" to="/">Return home <ArrowRight size={16} /></Link></main>} />
    </Routes>
    <Footer />
  </>
}
