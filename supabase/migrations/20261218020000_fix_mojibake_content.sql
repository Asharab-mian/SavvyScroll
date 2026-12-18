-- SavvyScroll — repair mojibake in existing post, comment and profile text.
--
-- Some seeded content contains UTF-8 curly apostrophes that were decoded as
-- CP437/Windows-1252 (for example "James ClearΓÇÖs" instead of "James Clear's").
-- The application also repairs these sequences at render time, but this
-- migration fixes the stored rows so search, sharing and exports are clean too.
--
-- Safe to re-run: rows without mojibake markers are untouched.

create or replace function public.repair_mojibake(input text)
returns text
language sql
immutable
set search_path = public
as $$
  select replace(
    replace(
      replace(
        replace(
          replace(
            replace(
              replace(
                replace(
                  replace(
                    replace(
                      replace(
                        replace(coalesce(input, ''), 'ΓÇÖ', ''''),
                        'ΓÇÿ',
                        ''''
                      ),
                      'ΓÇ£',
                      '"'
                    ),
                    'ΓÇ¥',
                    '"'
                  ),
                  'ΓÇô',
                  '–'
                ),
                'ΓÇö',
                '—'
              ),
              'â€™',
              ''''
            ),
            'â€˜',
            ''''
          ),
          'â€œ',
          '"'
        ),
        'â€“',
        '–'
      ),
      'â€”',
      '—'
    )
  );
$$;

update public.posts
set
  title = public.repair_mojibake(title),
  thread_content = public.repair_mojibake(thread_content)
where
  title like '%ΓÇ%'
  or title like '%â€%'
  or thread_content like '%ΓÇ%'
  or thread_content like '%â€%';

update public.comments
set content = public.repair_mojibake(content)
where content like '%ΓÇ%' or content like '%â€%';

update public.profiles
set
  full_name = public.repair_mojibake(full_name),
  display_name = public.repair_mojibake(display_name),
  bio = public.repair_mojibake(bio)
where
  full_name like '%ΓÇ%'
  or full_name like '%â€%'
  or display_name like '%ΓÇ%'
  or display_name like '%â€%'
  or bio like '%ΓÇ%'
  or bio like '%â€%';
