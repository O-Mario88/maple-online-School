-- Help's answer about reporting a concern opens the form (audit A64: nothing led to it). Only where Maple's stored
-- answer names no page; the words stay as Maple wrote them.

-- +goose Up
UPDATE site_content SET updated_at = now(), body = jsonb_set(body, '{topics}', (
    SELECT jsonb_agg(CASE WHEN jsonb_typeof(t.topic -> 'articles') = 'array' THEN jsonb_set(t.topic, '{articles}', (
        SELECT COALESCE(jsonb_agg(CASE WHEN a.article ->> 'title' = 'Report a concern' AND a.article ->> 'href' IS NULL
            THEN a.article || '{"href": "/report-concern"}' ELSE a.article END ORDER BY a.n), '[]')
        FROM jsonb_array_elements(t.topic -> 'articles') WITH ORDINALITY a(article, n))) ELSE t.topic END ORDER BY t.n)
    FROM jsonb_array_elements(body -> 'topics') WITH ORDINALITY t(topic, n)))
WHERE key = 'help' AND jsonb_path_exists(body, '$.topics[*].articles[*] ? (@.title == "Report a concern")');

-- +goose Down
UPDATE site_content SET body = replace(body::text, '"/report-concern"', 'null')::jsonb WHERE key = 'help';
