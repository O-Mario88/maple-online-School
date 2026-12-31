-- +goose Up
-- The subject an examination's paper belongs to (acceptance audit A95). Boards name some subjects by level (Uganda's
-- Principal and Subsidiary Mathematics, Kenya's Core and Essential Mathematics); a teacher of one is a teacher of the
-- subject, and was not offered for it because the names were compared word for word.
-- +goose StatementBegin
CREATE FUNCTION subject_family(subject_title text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE bare WHEN 'information and communication technology' THEN 'ict' ELSE bare END
    FROM (SELECT regexp_replace(lower(btrim(subject_title)), '^(core|essential|principal|subsidiary)\s+', '') AS bare) t
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION subject_family(text);
