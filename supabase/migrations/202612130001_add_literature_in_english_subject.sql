insert into public.subjects (name, academic_level)
values ('literature in English', 'Advanced Level (A-Level)')
on conflict (name, academic_level) do nothing;

select id, name, academic_level, is_active, created_at
from public.subjects
where name = 'literature in English'
  and academic_level = 'Advanced Level (A-Level)';
