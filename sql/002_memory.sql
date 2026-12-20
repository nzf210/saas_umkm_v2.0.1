-- Fungsi API: proyek, memori, dokumen, event.
-- Semua fungsi menerima satu argumen jsonb dan mengembalikan jsonb.

create or replace function umkm.ensure_project(p_slug text, p_name text default null)
returns uuid
language plpgsql
as $$
declare
  v_id uuid;
begin
  select id into v_id from umkm.projects where slug = p_slug;

  if v_id is null then
    insert into umkm.projects (slug, name)
    values (
      p_slug,
      coalesce(nullif(p_name, ''), initcap(replace(p_slug, '-', ' ')))
    )
    on conflict (slug) do nothing
    returning id into v_id;

    if v_id is null then
      select id into v_id from umkm.projects where slug = p_slug;
    end if;
  end if;

  return v_id;
end;
$$;

create or replace function umkm.api_health(payload jsonb default '{}'::jsonb)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'ok', true,
    'service', 'umkm-project-memory',
    'now', now()
  );
$$;

create or replace function umkm.api_save_memory(payload jsonb)
returns jsonb
language plpgsql
as $$
declare
  v_pid uuid;
  v_task_id bigint;
  v_memory_id bigint;
  v_tags text[];
begin
  v_pid := umkm.ensure_project(
    coalesce(nullif(payload ->> 'project', ''), 'saas-umkm'),
    payload ->> 'project_name'
  );

  if nullif(payload ->> 'task_key', '') is not null then
    select id into v_task_id
    from umkm.tasks
    where project_id = v_pid and key = payload ->> 'task_key';
  end if;

  if jsonb_typeof(payload -> 'tags') = 'array' then
    select coalesce(array_agg(value), '{}'::text[])
    into v_tags
    from jsonb_array_elements_text(payload -> 'tags') as t(value);
  else
    v_tags := '{}'::text[];
  end if;

  insert into umkm.memories (
    project_id, task_id, kind, title, content, tags, source, metadata
  )
  values (
    v_pid,
    v_task_id,
    coalesce(nullif(payload ->> 'kind', ''), 'note'),
    payload ->> 'title',
    coalesce(payload ->> 'content', ''),
    coalesce(v_tags, '{}'::text[]),
    payload ->> 'source',
    coalesce(payload -> 'metadata', '{}'::jsonb)
  )
  returning id into v_memory_id;

  insert into umkm.events (project_id, type, payload)
  values (
    v_pid,
    'memory.saved',
    jsonb_build_object('memory_id', v_memory_id, 'kind', payload ->> 'kind')
  );

  return jsonb_build_object(
    'ok', true,
    'memory_id', v_memory_id,
    'project_id', v_pid
  );
end;
$$;

create or replace function umkm.api_search_memory(payload jsonb)
returns jsonb
language plpgsql
as $$
declare
  v_pid uuid;
  v_query text;
  v_limit integer;
  v_kinds text[];
  v_tsq tsquery;
  v_items jsonb;
begin
  v_pid := umkm.ensure_project(
    coalesce(nullif(payload ->> 'project', ''), 'saas-umkm'),
    payload ->> 'project_name'
  );

  v_query := trim(coalesce(payload ->> 'query', ''));
  v_limit := least(greatest(coalesce((payload ->> 'limit')::integer, 8), 1), 50);

  if v_query = '' then
    return jsonb_build_object('ok', true, 'items', '[]'::jsonb);
  end if;

  if jsonb_typeof(payload -> 'kinds') = 'array' then
    select coalesce(array_agg(value), '{}'::text[])
    into v_kinds
    from jsonb_array_elements_text(payload -> 'kinds') as t(value);
  end if;

  -- AND query: semua kata cocok (peringkat lebih tinggi).
  v_tsq := websearch_to_tsquery('simple', v_query);

  -- OR fallback untuk pertanyaan bahasa natural: "Baca file X di docs" tetap menemukan X.
  with q as (
    select
      websearch_to_tsquery(
        'simple',
        regexp_replace(regexp_replace(v_query, '[^[:alnum:][:space:]]', ' ', 'g'), '\s+', ' OR ', 'g')
      ) as or_tsq,
      coalesce((
        select array_agg(distinct tok)
        from regexp_split_to_table(lower(v_query), '[^[:alnum:]]+') as tok
        where length(tok) >= 4
      ), '{}'::text[]) as tokens
  ),
  hits as (
    select
      m.id,
      'memory'::text as origin,
      m.kind,
      m.title,
      m.content,
      m.tags,
      m.source,
      m.created_at,
      2 * ts_rank(m.tsv, v_tsq)
        + ts_rank(m.tsv, (select or_tsq from q))
        + case when m.title is not null and exists (
            select 1 from unnest((select tokens from q)) as tok
            where lower(m.title) like '%' || tok || '%'
          ) then 0.5 else 0 end as rank
    from umkm.memories m
    where m.project_id = v_pid
      and (v_kinds is null or m.kind = any (v_kinds))
      and (
        m.tsv @@ v_tsq
        or m.tsv @@ (select or_tsq from q)
        or m.content ilike '%' || v_query || '%'
        or coalesce(m.title, '') ilike '%' || v_query || '%'
      )

    union all

    select
      d.id,
      'document'::text,
      'doc'::text,
      d.title,
      d.content,
      '{}'::text[],
      d.path,
      d.updated_at,
      2 * ts_rank(
        to_tsvector('simple', coalesce(d.title, '') || ' ' || d.content),
        v_tsq
      )
        + ts_rank(
            to_tsvector('simple', coalesce(d.title, '') || ' ' || d.content),
            (select or_tsq from q)
          )
        + coalesce((
            select sum(
              (case when lower(coalesce(d.path, '')) like '%' || tok || '%' then 2 else 0 end
               + case when lower(coalesce(d.title, '')) like '%' || tok || '%' then 1 else 0 end)
              / greatest(1, (
                  select count(*) from umkm.documents d2
                  where d2.project_id = v_pid
                    and (lower(coalesce(d2.path, '')) like '%' || tok || '%'
                         or lower(coalesce(d2.title, '')) like '%' || tok || '%')
                ))
            )
            from unnest((select tokens from q)) as tok
          ), 0)
    from umkm.documents d
    where d.project_id = v_pid
      and (
        to_tsvector('simple', coalesce(d.title, '') || ' ' || d.content) @@ v_tsq
        or to_tsvector('simple', coalesce(d.title, '') || ' ' || d.content)
           @@ (select or_tsq from q)
        or d.content ilike '%' || v_query || '%'
      )
  ),
  top as (
    select *
    from hits
    where rank > 0
    order by rank desc, created_at desc
    limit v_limit
  )
  select coalesce(jsonb_agg(to_jsonb(top) order by top.rank desc, top.created_at desc), '[]'::jsonb)
  into v_items
  from top;

  return jsonb_build_object('ok', true, 'query', v_query, 'items', v_items);
end;
$$;

create or replace function umkm.api_save_document(payload jsonb)
returns jsonb
language plpgsql
as $$
declare
  v_pid uuid;
  v_id bigint;
  v_content text;
  v_path text;
begin
  v_pid := umkm.ensure_project(
    coalesce(nullif(payload ->> 'project', ''), 'saas-umkm'),
    payload ->> 'project_name'
  );

  v_path := coalesce(nullif(payload ->> 'path', ''), 'untitled.md');
  v_content := coalesce(payload ->> 'content', '');

  insert into umkm.documents (project_id, path, title, content, hash, updated_at)
  values (
    v_pid,
    v_path,
    payload ->> 'title',
    v_content,
    md5(v_content),
    now()
  )
  on conflict (project_id, path) do update
  set title = excluded.title,
      content = excluded.content,
      hash = excluded.hash,
      updated_at = now()
  returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'document_id', v_id,
    'path', v_path,
    'chars', length(v_content)
  );
end;
$$;

create or replace function umkm.api_log_event(payload jsonb)
returns jsonb
language plpgsql
as $$
declare
  v_pid uuid;
  v_id bigint;
begin
  v_pid := umkm.ensure_project(
    coalesce(nullif(payload ->> 'project', ''), 'saas-umkm'),
    payload ->> 'project_name'
  );

  insert into umkm.events (project_id, type, payload)
  values (
    v_pid,
    coalesce(nullif(payload ->> 'type', ''), 'event'),
    coalesce(payload -> 'payload', '{}'::jsonb)
  )
  returning id into v_id;

  return jsonb_build_object('ok', true, 'event_id', v_id);
end;
$$;
